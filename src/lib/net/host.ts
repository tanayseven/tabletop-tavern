import type { Rng } from '../../games/shared/difficulty'
import type { Channel } from './channel'
import {
  cleanName,
  defaultOptions,
  encode,
  HOST_ID,
  MAX_MEMBERS,
  parseGuestMessage,
  PROTOCOL_VERSION,
  type Command,
  type NetGame,
  type OptionValues,
  type PlayerView,
  type RefusedReason,
  type RoomView,
  type Seat,
} from './protocol'

/**
 * The room as the host runs it: who is here, who sits where, and the game in
 * progress. It owns the only copy of the game's state; everyone else, the
 * host's own screen included, sees a RoomView derived from it.
 *
 * Nothing in here touches the network or the DOM. Guests arrive as Channels,
 * so tests drive it with in-memory ones.
 */

interface Member {
  id: string
  name: string
  token: string
  channel: Channel | null
}

interface Playing {
  gameId: string
  game: NetGame
  /** Who holds each player number, fixed when the game starts. */
  players: Seat[]
  state: unknown
  /** Bumped on every change, so a delayed computer move can tell it's stale. */
  rev: number
}

export interface HostOptions {
  code: string
  name: string
  /** Loads a game's online rules. Rejects or returns null if it has none. */
  loadGame: (id: string) => Promise<NetGame | null>
  rng?: Rng
  /** How long the computer "thinks" before each move. */
  computerDelayMs?: number
  onChange: (view: RoomView) => void
  newToken?: () => string
}

export class HostRoom {
  readonly code: string
  private readonly members = new Map<string, Member>()
  private readonly options: HostOptions
  private readonly rng: Rng
  private gameId: string | null = null
  private game: NetGame | null = null
  private gameOptions: OptionValues = {}
  private seats: Seat[] = []
  private playing: Playing | null = null
  private nextGuest = 1
  private computerTimer: ReturnType<typeof setTimeout> | null = null
  private closed = false

  constructor(options: HostOptions) {
    this.options = options
    this.code = options.code
    this.rng = options.rng ?? Math.random
    this.members.set(HOST_ID, {
      id: HOST_ID,
      name: cleanName(options.name, 'Host'),
      token: '',
      channel: null,
    })
  }

  /** A guest's channel has opened. It must say hello before anything else. */
  attach(channel: Channel) {
    let member: Member | null = null

    channel.onmessage = (text) => {
      if (this.closed) return
      const message = parseGuestMessage(text)
      if (!message) return

      if (message.t === 'hello') {
        if (member) return
        if (message.v !== PROTOCOL_VERSION) {
          this.refuse(channel, 'version')
          return
        }
        member = this.welcome(channel, message.name, message.token)
        if (!member) {
          this.refuse(channel, 'full')
          return
        }
        channel.send(
          encode({ t: 'welcome', you: member.id, token: member.token }),
        )
        this.changed()
        return
      }

      if (member && member.channel === channel) {
        void this.command(member.id, message.cmd)
      }
    }

    channel.onclose = () => {
      if (!member || member.channel !== channel) return
      member.channel = null
      // Mid-game, a player's seat is held so they can come back to it. Anyone
      // else who drops simply leaves, and gives up any seat in the lobby.
      if (!this.inGame(member.id)) {
        this.unseat(member.id)
        this.members.delete(member.id)
      }
      this.changed()
    }
  }

  /**
   * Tell a guest why, then hang up. The guest closes its end on reading this;
   * the delay only covers one that doesn't, without cutting the message off.
   */
  private refuse(channel: Channel, reason: RefusedReason) {
    channel.send(encode({ t: 'refused', reason }))
    setTimeout(() => channel.close(), 1000)
  }

  /** A command from the host's own screen. */
  do(cmd: Command): Promise<void> {
    return this.command(HOST_ID, cmd)
  }

  /** Close the room, telling every guest so they don't try to come back. */
  close() {
    this.closed = true
    if (this.computerTimer) clearTimeout(this.computerTimer)
    for (const member of this.members.values()) {
      member.channel?.send(encode({ t: 'closed' }))
      member.channel?.close()
    }
  }

  /** The room as `memberId` sees it. */
  viewFor(memberId: string): RoomView {
    const members = [...this.members.values()].map((m) => ({
      id: m.id,
      name: m.name,
      connected: m.id === HOST_ID || m.channel !== null,
    }))
    let playing: RoomView['playing'] = null
    if (this.playing) {
      const { game, players, state } = this.playing
      const index = players.findIndex(
        (seat) => seat.kind === 'member' && seat.id === memberId,
      )
      const you = index === -1 ? null : index
      playing = {
        players: players.map((seat) => this.playerView(seat)),
        you,
        view: game.view(state, you),
        toAct: game.toAct(state),
      }
    }
    return {
      code: this.code,
      you: memberId,
      members,
      gameId: this.gameId,
      options: { ...this.gameOptions },
      seats: this.seats.map((seat) => ({ ...seat })),
      playing,
    }
  }

  private playerView(seat: Seat): PlayerView {
    if (seat.kind === 'computer') {
      return { name: 'Computer', kind: 'computer', connected: true }
    }
    if (seat.kind === 'member') {
      const member = this.members.get(seat.id)
      return {
        name: member?.name ?? 'Player',
        kind: 'member',
        connected: seat.id === HOST_ID || !!member?.channel,
      }
    }
    return { name: 'Empty', kind: 'member', connected: false }
  }

  private welcome(
    channel: Channel,
    name: string,
    token?: string,
  ): Member | null {
    if (token) {
      const returning = [...this.members.values()].find(
        (m) => m.token === token && m.id !== HOST_ID,
      )
      if (returning) {
        returning.channel?.close()
        returning.channel = channel
        return returning
      }
    }
    const connected = [...this.members.values()].filter(
      (m) => m.id === HOST_ID || m.channel,
    ).length
    if (connected >= MAX_MEMBERS) return null

    const id = `m${this.nextGuest++}`
    const member: Member = {
      id,
      name: cleanName(name, `Player ${this.nextGuest}`),
      token: (this.options.newToken ?? randomToken)(),
      channel,
    }
    this.members.set(id, member)
    return member
  }

  private inGame(id: string): boolean {
    return !!this.playing?.players.some(
      (seat) => seat.kind === 'member' && seat.id === id,
    )
  }

  private unseat(id: string) {
    this.seats = this.seats.map((seat) =>
      seat.kind === 'member' && seat.id === id ? { kind: 'empty' } : seat,
    )
  }

  private async command(from: string, cmd: Command): Promise<void> {
    const isHost = from === HOST_ID
    switch (cmd.k) {
      case 'sit':
        if (this.playing) return
        this.sit(from, cmd.seat)
        break
      case 'pick': {
        if (!isHost || this.playing) return
        const game = await this.options.loadGame(cmd.gameId).catch(() => null)
        if (!game || this.playing || this.closed) return
        this.pick(cmd.gameId, game)
        break
      }
      case 'option': {
        if (!isHost || this.playing || !this.game) return
        const option = this.game.options?.find((o) => o.id === cmd.id)
        if (!option?.choices.some((choice) => choice.id === cmd.value)) return
        this.gameOptions = { ...this.gameOptions, [cmd.id]: cmd.value }
        break
      }
      case 'computer': {
        if (!isHost || this.playing || !this.game?.computer) return
        const seat = this.seats[cmd.seat]
        if (!seat || seat.kind === 'member') return
        this.seats[cmd.seat] = cmd.difficulty
          ? { kind: 'computer', difficulty: cmd.difficulty }
          : { kind: 'empty' }
        break
      }
      case 'start':
        if (!isHost || !this.canStart()) return
        this.start()
        break
      case 'end':
        if (!isHost || !this.playing) return
        this.playing = null
        // Anyone who dropped mid-game no longer has a seat worth holding.
        for (const member of [...this.members.values()]) {
          if (member.id !== HOST_ID && !member.channel) {
            this.unseat(member.id)
            this.members.delete(member.id)
          }
        }
        break
      case 'act':
        if (!this.act(from, cmd.action)) return
        break
    }
    this.changed()
  }

  private sit(id: string, seat: number | null) {
    if (seat !== null && this.seats[seat]?.kind !== 'empty') return
    this.unseat(id)
    if (seat !== null) this.seats[seat] = { kind: 'member', id }
  }

  private pick(gameId: string, game: NetGame) {
    // Keep whoever was already sitting, in order, as far as the new game has room.
    const kept = this.seats.filter(
      (seat) =>
        seat.kind === 'member' || (seat.kind === 'computer' && game.computer),
    )
    this.gameId = gameId
    this.game = game
    this.gameOptions = defaultOptions(game.options)
    this.seats = Array.from(
      { length: game.seats.max },
      (_, i): Seat => kept[i] ?? { kind: 'empty' },
    )
  }

  /** Enough players, and every human among them is connected. */
  canStart(): boolean {
    if (!this.game || this.playing) return false
    const filled = this.seats.filter((seat) => seat.kind !== 'empty')
    return (
      filled.length >= this.game.seats.min &&
      filled.some((seat) => seat.kind === 'member') &&
      filled.every(
        (seat) =>
          seat.kind !== 'member' ||
          seat.id === HOST_ID ||
          !!this.members.get(seat.id)?.channel,
      )
    )
  }

  private start() {
    const game = this.game!
    const players = this.seats.filter((seat) => seat.kind !== 'empty')
    this.playing = {
      gameId: this.gameId!,
      game,
      players,
      state: game.init(players.length, this.rng, { ...this.gameOptions }),
      rev: 0,
    }
  }

  private act(from: string, action: unknown): boolean {
    const playing = this.playing
    if (!playing) return false
    const player = playing.players.findIndex(
      (seat) => seat.kind === 'member' && seat.id === from,
    )
    if (player === -1) return false
    return this.apply(player, action)
  }

  private apply(player: number, action: unknown): boolean {
    const playing = this.playing!
    if (!playing.game.toAct(playing.state).includes(player)) return false
    let next: unknown
    try {
      next = playing.game.apply(playing.state, player, action, this.rng)
    } catch {
      return false
    }
    if (next === null || next === undefined) return false
    playing.state = next
    playing.rev += 1
    return true
  }

  private changed() {
    if (this.closed) return
    for (const member of this.members.values()) {
      member.channel?.send(encode({ t: 'room', room: this.viewFor(member.id) }))
    }
    this.options.onChange(this.viewFor(HOST_ID))
    this.scheduleComputer()
  }

  /** If a computer player is due to move, move it after a short pause. */
  private scheduleComputer() {
    if (this.computerTimer) return
    const playing = this.playing
    const brain = playing?.game.computer
    if (!playing || !brain) return
    const due = playing.game
      .toAct(playing.state)
      .find((player) => playing.players[player]?.kind === 'computer')
    if (due === undefined) return

    const rev = playing.rev
    this.computerTimer = setTimeout(() => {
      this.computerTimer = null
      if (this.closed || this.playing !== playing || playing.rev !== rev) {
        this.scheduleComputer()
        return
      }
      const seat = playing.players[due]
      if (seat.kind !== 'computer') return
      const action = brain.choose(playing.state, due, seat.difficulty, this.rng)
      if (this.apply(due, action)) this.changed()
    }, this.options.computerDelayMs ?? 450)
  }
}

function randomToken(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}
