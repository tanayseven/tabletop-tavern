import { describe, expect, it } from 'vitest'
import {
  decodeInvite,
  decodeReply,
  encodeInvite,
  encodeReply,
  inviteFromLink,
} from './invite'
import { PROTOCOL_VERSION } from './protocol'

// A real-looking description: invites carry every candidate, so they are the
// size the codes have to cope with.
const SDP = [
  'v=0',
  'o=- 4611731400430051336 2 IN IP4 127.0.0.1',
  's=-',
  't=0 0',
  'a=group:BUNDLE 0',
  'a=extmap-allow-mixed',
  'a=msid-semantic: WMS',
  'm=application 54321 UDP/DTLS/SCTP webrtc-datachannel',
  'c=IN IP4 203.0.113.7',
  'a=candidate:1 1 udp 2122260223 192.168.1.20 54321 typ host generation 0',
  'a=candidate:2 1 udp 1686052607 203.0.113.7 54321 typ srflx raddr 192.168.1.20 rport 54321 generation 0',
  'a=ice-ufrag:Zq3k',
  'a=ice-pwd:5n0iV0sB3oJt0XqJ8mJ9y4Ra',
  'a=ice-options:trickle',
  'a=fingerprint:sha-256 6B:8B:5D:EA:59:04:20:23:29:C8:87:1C:CB:5C:6C:4F:E3:52:3A:12:FD:2D:2A:35:7E:4C:96:49:3D:76:41:6F',
  'a=setup:actpass',
  'a=mid:0',
  'a=sctp-port:5000',
  'a=max-message-size:262144',
  '',
].join('\r\n')

describe('invites and replies', () => {
  it('round-trip, and stay short enough to paste', async () => {
    const invite = await encodeInvite({
      room: 'ABCDEF',
      id: 'x1y2z3',
      sdp: SDP,
    })
    expect(invite).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(invite.length).toBeLessThan(SDP.length)
    expect(await decodeInvite(invite)).toEqual({
      v: PROTOCOL_VERSION,
      room: 'ABCDEF',
      id: 'x1y2z3',
      sdp: SDP,
    })

    const reply = await encodeReply({ id: 'x1y2z3', sdp: SDP })
    expect(await decodeReply(reply)).toEqual({
      v: PROTOCOL_VERSION,
      id: 'x1y2z3',
      sdp: SDP,
    })
  })

  it('survive the line breaks and spaces chat apps add', async () => {
    const reply = await encodeReply({ id: 'abc', sdp: SDP })
    const mangled = ` ${reply.slice(0, 40)}\n${reply.slice(40, 90)} \r\n${reply.slice(90)}\n`
    expect((await decodeReply(mangled))?.sdp).toBe(SDP)
  })

  it('reject anything that is not one', async () => {
    const reply = await encodeReply({ id: 'abc', sdp: SDP })
    expect(await decodeReply('')).toBeNull()
    expect(await decodeReply('hello there')).toBeNull()
    expect(await decodeReply('!!!')).toBeNull()
    // Cut short in copying.
    expect(await decodeReply(reply.slice(0, reply.length / 2))).toBeNull()
    // A reply isn't an invite: it has no room.
    expect(await decodeInvite(reply)).toBeNull()
    expect(
      await decodeInvite(
        await encodeInvite({ room: 'abcdef', id: 'abc', sdp: SDP }),
      ),
    ).toBeNull()
    expect(
      await decodeReply(await encodeReply({ id: 'NOT OK', sdp: SDP })),
    ).toBeNull()
  })

  it('keep the version they were made with, so old links can be explained', async () => {
    const invite = await encodeInvite({ room: 'ABCDEF', id: 'abc', sdp: SDP })
    expect((await decodeInvite(invite))?.v).toBe(PROTOCOL_VERSION)
  })
})

describe('inviteFromLink', () => {
  it('finds the invite in a pasted link', () => {
    expect(
      inviteFromLink(
        'https://tabletoptavern.tanay.tech/play/#/online/abcdef/aB-9_x',
      ),
    ).toEqual({ room: 'ABCDEF', invite: 'aB-9_x' })
    expect(
      inviteFromLink('Join me! https://x.test/#/online/ABCDEF/abc\ndef '),
    ).toEqual({ room: 'ABCDEF', invite: 'abcdef' })
  })

  it('ignores links without an invite', () => {
    expect(inviteFromLink('https://x.test/#/online/ABCDEF')).toBeNull()
    expect(inviteFromLink('ABCDEF')).toBeNull()
    expect(inviteFromLink('')).toBeNull()
  })
})
