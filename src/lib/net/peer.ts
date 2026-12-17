import { dataChannel, type Channel } from './channel'

/**
 * WebRTC plumbing: turns an exchanged offer and answer into an open data
 * channel.
 *
 * There is no signalling server, so nothing can trickle: each side waits for
 * its ICE candidates to be gathered and puts them all in the one description
 * it hands over (inside an invite or a reply code). The host always makes the
 * offer, one connection per guest. Everything a guest does is ordered and must
 * arrive, so there is one reliable, ordered channel per guest.
 */

export interface IceServer {
  urls: string | string[]
  username?: string
  credential?: string
}

/** Long enough for a STUN answer on a slow network, short enough to wait on. */
const GATHER_MS = 3_000
/** Past this, go with nothing rather than leave the player waiting forever. */
const GATHER_MAX_MS = 15_000

/** Whether this browser or webview can do WebRTC at all. */
export function webrtcAvailable(): boolean {
  return typeof RTCPeerConnection !== 'undefined'
}

/**
 * Resolves once the connection has gathered its candidates. After GATHER_MS
 * it settles for what it has, so an unanswered STUN server doesn't hold up an
 * invite that would work on the local network, but it waits on for at least
 * one: a description with no address in it can't connect at all, and a busy
 * device can take a while to produce the first.
 */
function gathered(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve()
  return new Promise((resolve) => {
    let patient = true
    const hasCandidate = () =>
      /^a=candidate:/m.test(pc.localDescription?.sdp ?? '')
    const soft = setTimeout(() => {
      patient = false
      check()
    }, GATHER_MS)
    const hard = setTimeout(done, GATHER_MAX_MS)
    function done() {
      clearTimeout(soft)
      clearTimeout(hard)
      pc.removeEventListener('icegatheringstatechange', check)
      pc.removeEventListener('icecandidate', check)
      resolve()
    }
    function check() {
      if (pc.iceGatheringState === 'complete') done()
      else if (!patient && hasCandidate()) done()
    }
    pc.addEventListener('icegatheringstatechange', check)
    pc.addEventListener('icecandidate', check)
  })
}

/** Settles `channel` from the data channel's life: open, or failure. */
function openChannel(
  pc: RTCPeerConnection,
  dc: RTCDataChannel,
): Promise<Channel> {
  return new Promise((resolve, reject) => {
    const ready = () => {
      const channel = dataChannel(dc)
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed')
          dc.close()
      }
      resolve(channel)
    }
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') reject(new Error('failed'))
    }
    if (dc.readyState === 'open') ready()
    else dc.onopen = ready
  })
}

export interface HostInvite {
  /** The offer, with every candidate, to put in the invite. */
  offer: string
  /** Hand over the guest's answer from their reply code. */
  accept(answer: string): Promise<void>
  /** The open channel to the guest; rejects if the connection fails. */
  channel: Promise<Channel>
  close(): void
}

/** The host's side of one invite: a connection waiting for its guest. */
export async function createInvite(ice: IceServer[]): Promise<HostInvite> {
  const pc = new RTCPeerConnection({ iceServers: ice })
  const dc = pc.createDataChannel('control', { ordered: true })
  let cancel: (error: Error) => void = () => {}
  const channel = Promise.race([
    openChannel(pc, dc),
    new Promise<never>((_, reject) => (cancel = reject)),
  ])
  // Nobody may ever wait on an invite that is cancelled before it is used.
  channel.catch(() => {})
  try {
    await pc.setLocalDescription(await pc.createOffer())
    await gathered(pc)
  } catch (error) {
    pc.close()
    throw error
  }
  return {
    offer: pc.localDescription!.sdp,
    accept: (answer) =>
      pc.setRemoteDescription({ type: 'answer', sdp: answer }),
    channel,
    close: () => {
      cancel(new Error('closed'))
      pc.close()
    },
  }
}

export interface GuestAnswer {
  /** The answer, with every candidate, to put in the reply code. */
  answer: string
  /** The open channel to the host; rejects if the connection fails. */
  channel: Promise<Channel>
  close(): void
}

/** The guest's side: answer the offer in an invite. */
export async function answerInvite(
  ice: IceServer[],
  offer: string,
): Promise<GuestAnswer> {
  const pc = new RTCPeerConnection({ iceServers: ice })
  let cancel: (error: Error) => void = () => {}
  const channel = Promise.race([
    new Promise<Channel>((resolve, reject) => {
      pc.ondatachannel = (event) =>
        openChannel(pc, event.channel).then(resolve, reject)
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') reject(new Error('failed'))
      }
    }),
    new Promise<never>((_, reject) => (cancel = reject)),
  ])
  channel.catch(() => {})
  try {
    await pc.setRemoteDescription({ type: 'offer', sdp: offer })
    await pc.setLocalDescription(await pc.createAnswer())
    await gathered(pc)
  } catch (error) {
    pc.close()
    throw error
  }
  return {
    answer: pc.localDescription!.sdp,
    channel,
    close: () => {
      cancel(new Error('closed'))
      pc.close()
    },
  }
}
