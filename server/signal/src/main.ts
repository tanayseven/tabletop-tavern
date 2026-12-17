import { startSignalServer, type RTCIceServerLike } from './server.ts'

/**
 * Configuration comes from the environment:
 *
 *   PORT         where to listen (default 8787)
 *   HOST         interface to bind (default all)
 *   ICE_SERVERS  JSON array of RTCIceServer objects handed to every browser.
 *                Defaults to a public STUN server, which is enough for most
 *                home networks; add a TURN relay here for the rest.
 */

const DEFAULT_ICE: RTCIceServerLike[] = [
  { urls: 'stun:stun.l.google.com:19302' },
]

function iceFromEnv(): RTCIceServerLike[] {
  const raw = process.env.ICE_SERVERS
  if (!raw) return DEFAULT_ICE
  const parsed: unknown = JSON.parse(raw)
  if (!Array.isArray(parsed))
    throw new Error('ICE_SERVERS must be a JSON array')
  return parsed as RTCIceServerLike[]
}

const server = await startSignalServer({
  port: Number(process.env.PORT ?? 8787),
  host: process.env.HOST,
  ice: iceFromEnv(),
  log: (line) => console.log(line),
})

console.log(`signal server listening on ${server.port}`)

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    void server.close().then(() => process.exit(0))
  })
}
