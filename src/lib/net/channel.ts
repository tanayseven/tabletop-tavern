/**
 * A message pipe between the host and one guest.
 *
 * In the app this is a WebRTC data channel; in tests it is a pair of
 * in-memory ends, so the room logic can be exercised without a network.
 */
export interface Channel {
  send(text: string): void
  close(): void
  /** Called for every message from the other end. */
  onmessage: ((text: string) => void) | null
  /** Called once when the pipe goes down, whichever end closed it. */
  onclose: (() => void) | null
}

/**
 * Two connected ends. Delivery is asynchronous, like the real thing, so a test
 * can't accidentally depend on a reply arriving inside the call that caused it.
 */
export function memoryPair(): [Channel, Channel] {
  let open = true
  const make = (): Channel => ({
    send: () => {},
    close: () => {},
    onmessage: null,
    onclose: null,
  })
  const a = make()
  const b = make()

  const wire = (from: Channel, to: Channel) => {
    from.send = (text) => {
      if (!open) return
      queueMicrotask(() => {
        if (open) to.onmessage?.(text)
      })
    }
    from.close = () => {
      // Like a data channel, messages already sent still arrive: the close is
      // queued behind them.
      queueMicrotask(() => {
        if (!open) return
        open = false
        a.onclose?.()
        b.onclose?.()
      })
    }
  }
  wire(a, b)
  wire(b, a)
  return [a, b]
}

/** Wrap an RTCDataChannel that is already open. */
export function dataChannel(dc: RTCDataChannel): Channel {
  let closed = false
  const channel: Channel = {
    send: (text) => {
      if (dc.readyState === 'open') dc.send(text)
    },
    close: () => dc.close(),
    onmessage: null,
    onclose: null,
  }
  dc.onmessage = (event) => {
    if (typeof event.data === 'string') channel.onmessage?.(event.data)
  }
  const done = () => {
    if (closed) return
    closed = true
    channel.onclose?.()
  }
  dc.onclose = done
  dc.onerror = done
  return channel
}
