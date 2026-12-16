import { ALL_PINS, spot, type PinId } from './lane'

/**
 * Frames, scoring and splits: everything about a game of bowling that isn't
 * the ball and pins moving. A delivery arrives here only as its leave -- the
 * pins still standing once everything has stopped -- so these rules can be
 * tested on fixed counts without any physics at all.
 */

export const FRAMES = 10
export const MAX_BOWLERS = 4

export interface Bowler {
  readonly name: string
  /** Pins knocked down by each ball, in order. */
  readonly rolls: readonly number[]
  /** Per ball: was its leave a split. Kept even once the spare is made. */
  readonly splits: readonly boolean[]
}

export interface Game {
  readonly bowlers: readonly Bowler[]
  /** Whose frame it is, by seat. */
  readonly current: number
  /** 0-based: 9 is the tenth. */
  readonly frame: number
  /** 0-based ball within the frame. */
  readonly ball: number
  /** The pins up for the next ball. */
  readonly standing: readonly PinId[]
  readonly over: boolean
}

/** What one delivery did, for the status line and the sheet. */
export interface Delivery {
  readonly bowler: number
  readonly count: number
  readonly strike: boolean
  readonly spare: boolean
  readonly split: boolean
  readonly leave: readonly PinId[]
  /** The bowler's frame is over, and the turn has passed. */
  readonly frameDone: boolean
}

export function newGame(names: readonly string[]): Game {
  return {
    bowlers: names.map((name) => ({ name, rolls: [], splits: [] })),
    current: 0,
    frame: 0,
    ball: 0,
    standing: [...ALL_PINS],
    over: false,
  }
}

/**
 * Two standing pins with no gap between them: neighbours in the triangle, or
 * one directly behind the other (the 2 and 8, the 1 and 5).
 */
function linked(a: PinId, b: PinId): boolean {
  const p = spot(a)
  const q = spot(b)
  const d = Math.hypot(p.x - q.x, p.y - q.y)
  return d < 12.5 || (p.x === q.x && Math.abs(p.row - q.row) === 2)
}

/**
 * A split: the head pin is down, at least two pins stand, and either the
 * standing pins fall into separate groups with a gap between them (the 7-10,
 * the 3-10), or two side-by-side pins stand with the pin just ahead of and
 * between them down (the 5-6 with the 3 gone). Only meaningful as the leave of
 * a first ball at a full rack -- `bowl` checks that.
 */
export function isSplit(leave: readonly PinId[]): boolean {
  if (leave.includes(1) || leave.length < 2) return false
  const seen = new Set<PinId>([leave[0]])
  const queue: PinId[] = [leave[0]]
  while (queue.length) {
    const a = queue.shift()!
    for (const b of leave) {
      if (!seen.has(b) && linked(a, b)) {
        seen.add(b)
        queue.push(b)
      }
    }
  }
  if (seen.size < leave.length) return true
  for (const a of leave) {
    for (const b of leave) {
      const p = spot(a)
      const q = spot(b)
      if (p.row !== q.row || q.x - p.x !== 12) continue
      const ahead = ALL_PINS.find((id) => {
        const s = spot(id)
        return s.row === p.row - 1 && s.x === p.x + 6
      })
      if (ahead !== undefined && !leave.includes(ahead)) return true
    }
  }
  return false
}

/** Index of the first ball of frame `f` (0-based) in a bowler's rolls. */
export function frameStart(rolls: readonly number[], f: number): number {
  let i = 0
  for (let k = 0; k < f; k++) {
    if (i >= rolls.length) return rolls.length
    i += rolls[i] === 10 ? 1 : 2
  }
  return i
}

/** The turn passes to the next bowler; after the last, the next frame. */
function passTurn(game: Game, bowlers: readonly Bowler[]): Game {
  const last = game.current + 1 >= bowlers.length
  const frame = last ? game.frame + 1 : game.frame
  return {
    bowlers,
    current: last ? 0 : game.current + 1,
    frame,
    ball: 0,
    standing: [...ALL_PINS],
    over: frame >= FRAMES,
  }
}

/**
 * The game after the current bowler's ball leaves `leave` standing.
 *
 * Frames 1 to 9 are up to two balls, a strike ending the frame at once. The
 * tenth gives two extra balls for a strike and one for a spare, re-racking a
 * full ten whenever the rack has been cleared.
 */
export function bowl(
  game: Game,
  leave: readonly PinId[],
): { game: Game; delivery: Delivery } {
  if (game.over) throw new Error('The game is over')
  const fresh = game.standing.length === 10
  const count = game.standing.length - leave.length
  const split = fresh && isSplit(leave)
  const me = game.bowlers[game.current]
  const bowler: Bowler = {
    ...me,
    rolls: [...me.rolls, count],
    splits: [...me.splits, split],
  }
  const bowlers = game.bowlers.map((b, i) => (i === game.current ? bowler : b))
  const base = {
    bowler: game.current,
    count,
    strike: fresh && count === 10,
    split,
    leave: [...leave],
  }
  const cleared = leave.length === 0

  const done = (spare: boolean) => ({
    game: passTurn(game, bowlers),
    delivery: { ...base, spare, frameDone: true },
  })
  const another = (spare: boolean, standing: readonly PinId[]) => ({
    game: { ...game, bowlers, ball: game.ball + 1, standing: [...standing] },
    delivery: { ...base, spare, frameDone: false },
  })

  if (game.frame < FRAMES - 1) {
    if (game.ball === 0 && count === 10) return done(false)
    if (game.ball === 0) return another(false, leave)
    return done(cleared)
  }

  // The tenth frame.
  const tenth = bowler.rolls.slice(frameStart(bowler.rolls, FRAMES - 1))
  if (game.ball === 0) return another(false, cleared ? ALL_PINS : leave)
  if (game.ball === 1) {
    const firstStrike = tenth[0] === 10
    const spare = !firstStrike && cleared
    if (firstStrike || spare) {
      return another(spare, cleared ? ALL_PINS : leave)
    }
    return done(false)
  }
  // The third ball is a spare only after a strike and a second ball that
  // didn't clear the fresh rack.
  return done(tenth[0] === 10 && tenth[1] !== 10 && cleared)
}

/** One mark in a frame box; `split` draws the ring round it. */
export interface Mark {
  readonly text: string
  readonly split: boolean
}

export interface FrameScore {
  readonly marks: readonly Mark[]
  /** The running total, or `null` while bonus balls are still to come. */
  readonly total: number | null
}

const plain = (n: number) => (n === 0 ? '-' : String(n))

/**
 * The tenth frame's marks. A ball at a fresh rack shows X for ten; a ball
 * that clears what the previous one left shows /.
 */
function tenthMarks(t: readonly number[]): string[] {
  return t.map((n, k) => {
    const fresh =
      k === 0 ||
      (k === 1 && t[0] === 10) ||
      (k === 2 && (t[0] === 10 ? t[1] === 10 : t[0] + t[1] === 10))
    if (fresh) return n === 10 ? 'X' : plain(n)
    return t[k - 1] + n === 10 ? '/' : plain(n)
  })
}

/**
 * The score sheet for one bowler: every frame's marks, and running totals as
 * far as they can be worked out. A strike waits for two more balls, a spare
 * for one, and a frame's total is blank until every frame before it has one.
 */
export function scoreSheet(bowler: Bowler): FrameScore[] {
  const { rolls, splits } = bowler
  const frames: FrameScore[] = []
  let i = 0
  let total = 0
  let known = true
  for (let f = 0; f < FRAMES; f++) {
    const r = rolls.slice(i)
    let texts: string[]
    let used: number
    let value: number | null = null
    if (f < FRAMES - 1) {
      if (r[0] === 10) {
        texts = ['X']
        used = 1
        if (r.length >= 3) value = 10 + r[1] + r[2]
      } else {
        texts = []
        if (r.length >= 1) texts.push(plain(r[0]))
        if (r.length >= 2) texts.push(r[0] + r[1] === 10 ? '/' : plain(r[1]))
        used = Math.min(2, r.length)
        if (r.length >= 2 && r[0] + r[1] < 10) value = r[0] + r[1]
        else if (r.length >= 3) value = 10 + r[2]
      }
    } else {
      const t = r.slice(0, 3)
      texts = tenthMarks(t)
      used = t.length
      const needs = t[0] === 10 || t[0] + t[1] === 10 ? 3 : 2
      if (t.length >= needs) value = t.reduce((s, n) => s + n, 0)
    }
    const marks = texts.map((text, k) => ({
      text,
      split: splits[i + k] ?? false,
    }))
    if (known && value !== null) {
      total += value
      frames.push({ marks, total })
    } else {
      known = false
      frames.push({ marks, total: null })
    }
    i += used
  }
  return frames
}

/** The latest running total that is known; 0 before any frame is. */
export function totalOf(bowler: Bowler): number {
  const known = scoreSheet(bowler).filter((f) => f.total !== null)
  return known.length ? known[known.length - 1].total! : 0
}

export type Outcome =
  | { kind: 'solo'; total: number }
  | { kind: 'won'; winner: number; total: number }
  | { kind: 'tie'; winners: readonly number[]; total: number }

/** Who won, once the game is over: the highest total, shared on a tie. */
export function outcome(game: Game): Outcome {
  const totals = game.bowlers.map(totalOf)
  if (totals.length === 1) return { kind: 'solo', total: totals[0] }
  const best = Math.max(...totals)
  const top = totals.flatMap((t, i) => (t === best ? [i] : []))
  return top.length > 1
    ? { kind: 'tie', winners: top, total: best }
    : { kind: 'won', winner: top[0], total: best }
}
