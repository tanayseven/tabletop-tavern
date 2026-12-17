import { dataChannel, type Channel } from './channel'
import type { IceServer, SignalSession } from './signal'

/**
 * WebRTC plumbing: turns signalling messages into open data channels.
 *
 * The host always makes the offer, one connection per guest, so there is never
 * a race over who offers first. Everything a guest does is ordered and must
 * arrive, so there is one reliable, ordered channel per guest.
 */

type SignalData =
  { sdp: RTCSessionDescriptionInit } | { candidate: RTCIceCandidateInit | null }

/** Whether this browser or webview can do WebRTC at all. */
export function webrtcAvailable(): boolean {
  return typeof RTCPeerConnection !== 'undefined'
}

function isSignalData(data: unknown): data is SignalData {
  return (
    !!data && typeof data === 'object' && ('sdp' in data || 'candidate' in data)
  )
}

/**
 * Applies remote ICE candidates, holding any that arrive before the remote
 * description they belong to.
 */
class Negotiation {
  readonly pc: RTCPeerConnection
  private pending: RTCIceCandidateInit[] = []

  constructor(ice: IceServer[], send: (data: SignalData) => void) {
    this.pc = new RTCPeerConnection({ iceServers: ice })
    this.pc.onicecandidate = (event) => {
      send({ candidate: event.candidate ? event.candidate.toJSON() : null })
    }
  }

  async remoteDescription(sdp: RTCSessionDescriptionInit) {
    await this.pc.setRemoteDescription(sdp)
    for (const candidate of this.pending.splice(0)) {
      await this.pc.addIceCandidate(candidate).catch(() => {})
    }
  }

  async candidate(candidate: RTCIceCandidateInit | null) {
    if (!candidate) return
    if (!this.pc.remoteDescription) {
      this.pending.push(candidate)
      return
    }
    await this.pc.addIceCandidate(candidate).catch(() => {})
  }

  close() {
    this.pc.close()
  }
}

/** Calls `onClose` when the connection under a channel fails for good. */
function watch(pc: RTCPeerConnection, onClose: () => void) {
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
      onClose()
    }
  }
}

export interface HostPeers {
  peerJoined(id: string): void
  peerLeft(id: string): void
  signal(from: string, data: unknown): void
  close(): void
}

/** The host's side: one connection per guest, each delivered as a Channel. */
export function hostPeers(
  session: SignalSession,
  onChannel: (peer: string, channel: Channel) => void,
): HostPeers {
  const peers = new Map<string, Negotiation>()

  const drop = (id: string) => {
    peers.get(id)?.close()
    peers.delete(id)
  }

  return {
    peerJoined(id) {
      drop(id)
      const negotiation = new Negotiation(session.ice, (data) =>
        session.send(id, data),
      )
      peers.set(id, negotiation)
      const dc = negotiation.pc.createDataChannel('control', { ordered: true })
      dc.onopen = () => {
        const channel = dataChannel(dc)
        watch(negotiation.pc, () => dc.close())
        onChannel(id, channel)
      }
      void (async () => {
        const offer = await negotiation.pc.createOffer()
        await negotiation.pc.setLocalDescription(offer)
        session.send(id, { sdp: negotiation.pc.localDescription!.toJSON() })
      })().catch(() => drop(id))
    },
    peerLeft(id) {
      // The guest's signalling socket closing doesn't end an open data channel,
      // so only connections that never got going are dropped here.
      const negotiation = peers.get(id)
      if (negotiation && negotiation.pc.connectionState !== 'connected')
        drop(id)
    },
    signal(from, data) {
      const negotiation = peers.get(from)
      if (!negotiation || !isSignalData(data)) return
      if ('sdp' in data)
        void negotiation.remoteDescription(data.sdp).catch(() => {})
      else void negotiation.candidate(data.candidate)
    },
    close() {
      for (const id of [...peers.keys()]) drop(id)
    },
  }
}

export interface GuestPeer {
  signal(from: string, data: unknown): void
  /** Resolves with the open channel to the host. */
  channel: Promise<Channel>
  close(): void
}

/** The guest's side: answers the host's offer and waits for its channel. */
export function guestPeer(
  session: SignalSession,
  timeoutMs = 20_000,
): GuestPeer {
  const negotiation = new Negotiation(session.ice, (data) =>
    session.send('host', data),
  )

  const channel = new Promise<Channel>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), timeoutMs)
    negotiation.pc.ondatachannel = (event) => {
      const dc = event.channel
      const ready = () => {
        clearTimeout(timer)
        const wrapped = dataChannel(dc)
        watch(negotiation.pc, () => dc.close())
        resolve(wrapped)
      }
      if (dc.readyState === 'open') ready()
      else dc.onopen = ready
    }
  })

  return {
    channel,
    signal(from, data) {
      if (from !== 'host' || !isSignalData(data)) return
      if ('sdp' in data) {
        void (async () => {
          await negotiation.remoteDescription(data.sdp)
          const answer = await negotiation.pc.createAnswer()
          await negotiation.pc.setLocalDescription(answer)
          session.send('host', {
            sdp: negotiation.pc.localDescription!.toJSON(),
          })
        })().catch(() => {})
      } else {
        void negotiation.candidate(data.candidate)
      }
    },
    close: () => negotiation.close(),
  }
}
