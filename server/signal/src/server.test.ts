import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { startSignalServer, type SignalServer } from './server.ts'

/** A test client that queues every message so a test can wait for the next. */
async function client(port: number) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}`)
  const inbox: Record<string, unknown>[] = []
  const waiting: ((m: Record<string, unknown>) => void)[] = []
  socket.onmessage = (event) => {
    const message = JSON.parse(String(event.data)) as Record<string, unknown>
    const next = waiting.shift()
    if (next) next(message)
    else inbox.push(message)
  }
  const closed = new Promise<void>(
    (resolve) => (socket.onclose = () => resolve()),
  )
  await new Promise<void>((resolve) => (socket.onopen = () => resolve()))
  return {
    send: (message: unknown) =>
      socket.send(
        typeof message === 'string' ? message : JSON.stringify(message),
      ),
    next: () =>
      new Promise<Record<string, unknown>>((resolve) => {
        const queued = inbox.shift()
        if (queued) resolve(queued)
        else waiting.push(resolve)
      }),
    close: () => socket.close(),
    closed,
  }
}

describe('signal server', () => {
  let server: SignalServer
  const ice = [{ urls: 'stun:stun.example.test:3478' }]

  beforeEach(async () => {
    server = await startSignalServer({
      port: 0,
      host: '127.0.0.1',
      ice,
      rateLimit: 20,
    })
  })

  afterEach(async () => {
    await server.close()
  })

  it('introduces a guest to the host and relays between them', async () => {
    const host = await client(server.port)
    host.send({ t: 'create' })
    const created = await host.next()
    expect(created).toMatchObject({ t: 'created', ice })
    const code = created.room as string

    const guest = await client(server.port)
    guest.send({ t: 'join', room: code.toLowerCase() })
    const joined = await guest.next()
    expect(joined).toMatchObject({ t: 'joined', room: code, ice })
    expect(await host.next()).toEqual({ t: 'peer-joined', id: joined.id })

    host.send({ t: 'signal', to: joined.id, data: { sdp: 'offer' } })
    expect(await guest.next()).toEqual({
      t: 'signal',
      from: 'host',
      data: { sdp: 'offer' },
    })
    guest.send({ t: 'signal', to: 'host', data: { sdp: 'answer' } })
    expect(await host.next()).toEqual({
      t: 'signal',
      from: joined.id,
      data: { sdp: 'answer' },
    })

    guest.close()
    expect(await host.next()).toEqual({ t: 'peer-left', id: joined.id })
    host.close()
  })

  it('tells guests when the host leaves, and forgets the room', async () => {
    const host = await client(server.port)
    host.send({ t: 'create' })
    const code = (await host.next()).room as string
    const guest = await client(server.port)
    guest.send({ t: 'join', room: code })
    await guest.next()
    host.close()
    expect(await guest.next()).toEqual({ t: 'closed' })

    const late = await client(server.port)
    late.send({ t: 'join', room: code })
    expect(await late.next()).toEqual({ t: 'error', code: 'no-room' })
  })

  it('refuses malformed messages and signals to anyone outside the room', async () => {
    const stranger = await client(server.port)
    stranger.send('not json')
    expect(await stranger.next()).toEqual({ t: 'error', code: 'bad-request' })
    stranger.send({ t: 'signal', to: 'host', data: {} })
    expect(await stranger.next()).toEqual({ t: 'error', code: 'bad-request' })
    stranger.send({ t: 'nonsense' })
    expect(await stranger.next()).toEqual({ t: 'error', code: 'bad-request' })
  })

  it('cuts off a socket that floods it', async () => {
    const flooder = await client(server.port)
    for (let i = 0; i < 100; i++) flooder.send({ t: 'nonsense' })
    await flooder.closed
  })
})
