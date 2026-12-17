import type { Channel } from './channel'
import {
  encode,
  parseHostMessage,
  PROTOCOL_VERSION,
  type Command,
  type RefusedReason,
  type RoomView,
} from './protocol'

export interface GuestHandlers {
  /** The host accepted us; keep `token` to reclaim our seat after a drop. */
  onWelcome: (token: string) => void
  onView: (view: RoomView) => void
  onRefused: (reason: RefusedReason) => void
  /** The host closed the room. */
  onRoomClosed: () => void
  onClose: () => void
}

/**
 * A guest's end of the room. It holds no game state of its own: it asks the
 * host to do things and shows whatever RoomView comes back.
 */
export class GuestRoom {
  private readonly channel: Channel

  constructor(
    channel: Channel,
    hello: { name: string; token?: string },
    handlers: GuestHandlers,
  ) {
    this.channel = channel
    channel.onmessage = (text) => {
      const message = parseHostMessage(text)
      if (!message) return
      if (message.t === 'welcome') handlers.onWelcome(message.token)
      else if (message.t === 'room') handlers.onView(message.room)
      else if (message.t === 'closed') handlers.onRoomClosed()
      else handlers.onRefused(message.reason)
    }
    channel.onclose = handlers.onClose
    channel.send(
      encode({
        t: 'hello',
        v: PROTOCOL_VERSION,
        name: hello.name,
        token: hello.token,
      }),
    )
  }

  do(cmd: Command) {
    this.channel.send(encode({ t: 'do', cmd }))
  }

  close() {
    this.channel.onclose = null
    this.channel.close()
  }
}
