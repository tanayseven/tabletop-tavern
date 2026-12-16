/**
 * The rules and movement of Carrom, as specified in docs/carrom.html.
 *
 * Distances are millimetres of a real board (740 across the playing surface),
 * with the origin at the top-left corner and y growing downwards, so the
 * bottom seat (Player 1) strikes upwards. Time is counted in fixed frames of
 * 1/120 s, whatever the screen's refresh rate, so a stroke from a given
 * position always ends the same way.
 *
 * A game is immutable: every function that changes it returns a new one, and
 * returns the *same* reference when the action is illegal -- the contract the
 * other games' rule modules follow. Movement works on a private mutable copy of
 * the pieces, because a computer opponent plays out a hundred strokes in its
 * head and allocating every frame of every one would be wasteful.
 */

export type Seat = 0 | 1
export type Colour = 'W' | 'B'
/** White, Black, the queen and the striker. */
export type Kind = Colour | 'Q' | 'S'

export interface Piece {
  readonly id: number
  readonly kind: Kind
  readonly x: number
  readonly y: number
  readonly vx: number
  readonly vy: number
}

export const SIZE = 740
export const CENTRE = SIZE / 2
export const COIN_RADIUS = 15.9
export const STRIKER_RADIUS = 20.6
export const POCKET_RADIUS = 22.25
const MASS: Record<Kind, number> = { W: 5.5, B: 5.5, Q: 5.5, S: 15 }

export function radiusOf(kind: Kind): number {
  return kind === 'S' ? STRIKER_RADIUS : COIN_RADIUS
}

export const POCKETS: readonly (readonly [number, number])[] = [
  [POCKET_RADIUS, POCKET_RADIUS],
  [SIZE - POCKET_RADIUS, POCKET_RADIUS],
  [POCKET_RADIUS, SIZE - POCKET_RADIUS],
  [SIZE - POCKET_RADIUS, SIZE - POCKET_RADIUS],
]

/** The centre line of each seat's baseline: bottom for seat 0, top for 1. */
export const BASE_Y: readonly [number, number] = [622, 118]
/** Half the gap between a baseline's two lines: one coin's radius. */
export const BASE_HALF = COIN_RADIUS
/** The centres of the two end circles: the striker's allowed range. */
export const X_MIN = 151
export const X_MAX = 589
/** Aim, in degrees either side of straight ahead. */
export const MAX_AIM = 85
export const MIN_POWER = 1
export const MAX_POWER = 100

/** One fixed frame, and the sub-steps it is split into for collisions. */
export const FRAME = 1 / 120
const SUB_STEPS = 4
/** Sliding friction, mm/s². */
export const DECELERATION = 900
/** Speed kept straight into a cushion, and along the line of a collision. */
const CUSHION_RESTITUTION = 0.7
const COIN_RESTITUTION = 0.9
/** Below this speed (mm/s) a piece stops. */
const REST_SPEED = 3
/** Striker speed at power 0 and 100. */
export const MIN_SPEED = 300
export const MAX_SPEED = 4000
/** A stroke that somehow never settles is stopped after 25 seconds. */
export const MAX_FRAMES = 3000

export const COINS_PER_SIDE = 9
export const BREAK_ATTEMPTS = 3
export const QUEEN_POINTS = 3
/** The queen's points count only while the winner's score is below this. */
export const QUEEN_CAP = 22
export const MATCH_POINTS = 25
export const MATCH_BOARDS = 8

export function other(seat: Seat): Seat {
  return seat === 0 ? 1 : 0
}

export interface Shot {
  /** The striker's position along its baseline. */
  x: number
  /** Degrees, negative to the left and positive to the right on screen. */
  angle: number
  power: number
}

export type QueenState =
  | { state: 'board' }
  /** Pocketed, and `by` must cover it with their next stroke. */
  | { state: 'pending'; by: Seat }
  | { state: 'covered'; by: Seat }

/** What happened in a stroke beyond the plain count of what was pocketed. */
export type StrokeEvent =
  | { kind: 'break-miss'; next: number }
  | { kind: 'break-passed'; to: Seat; after: 'misses' | 'foul' }
  | { kind: 'striker-foul' }
  | { kind: 'own-returned'; count: number }
  | { kind: 'queen-returned'; why: 'early' | 'uncovered' | 'foul' }
  | { kind: 'queen-pending' }
  | { kind: 'queen-covered'; atOnce: boolean }
  | { kind: 'penalty-paid' }
  | { kind: 'penalty-owed' }
  | { kind: 'debt-paid'; count: number }
  | { kind: 'last-coin-foul' }
  | { kind: 'opponent-last-coin' }
  | { kind: 'board-won'; winner: Seat; points: number }
  | { kind: 'deciding-board' }

/** The outcome of the last completed stroke, for the status line. */
export interface Report {
  seat: Seat
  own: number
  opponent: number
  queen: boolean
  striker: boolean
  events: StrokeEvent[]
}

/** A stroke in progress. */
export interface Stroke {
  readonly seat: Seat
  readonly pocketed: readonly Kind[]
  /** Whether the striker has touched any coin: what ends the break. */
  readonly touched: boolean
  readonly frames: number
}

export interface Game {
  /** Coins and the queen; the striker too while a stroke is moving. */
  readonly pieces: readonly Piece[]
  readonly colour: readonly [Colour, Colour]
  readonly turn: Seat
  readonly queen: QueenState
  /** Penalty coins each seat owes and has not yet paid. */
  readonly due: readonly [number, number]
  readonly breakDone: boolean
  /** Missed break attempts so far by the player breaking now. */
  readonly breakAttempts: number
  readonly stroke: Stroke | null
  readonly last: Report | null
  readonly boardNo: number
  readonly scores: readonly [number, number]
  /** Who broke the first board. */
  readonly firstBreaker: Seat
  readonly boardOver: { winner: Seat; points: number } | null
  readonly matchOver: { winner: Seat; afterEight: boolean } | null
  /** Completed strokes this match: a cheap way to tell two states apart. */
  readonly strokes: number
  readonly nextId: number
}

/**
 * The opening pack: the queen on the centre spot, six coins round it
 * alternating white and black, and twelve outside those -- a tight hexagon
 * whose nine whites form a Y with one arm pointing straight down at Player 1.
 */
export function formation(): Piece[] {
  const d = 2 * COIN_RADIUS + 0.4
  const out: Piece[] = [piece(1, 'Q', CENTRE, CENTRE)]
  const at = (deg: number, dist: number, kind: Kind) => {
    const a = (deg * Math.PI) / 180
    out.push(
      piece(
        out.length + 1,
        kind,
        CENTRE + dist * Math.cos(a),
        CENTRE + dist * Math.sin(a),
      ),
    )
  }
  for (let k = 0; k < 6; k++) {
    const kind: Colour = k % 2 === 0 ? 'W' : 'B'
    at(90 + 60 * k, d, kind)
    at(90 + 60 * k, 2 * d, kind)
    at(120 + 60 * k, d * Math.sqrt(3), k % 2 === 0 ? 'B' : 'W')
  }
  return out
}

function piece(
  id: number,
  kind: Kind,
  x: number,
  y: number,
  vx = 0,
  vy = 0,
): Piece {
  return { id, kind, x, y, vx, vy }
}

function breakerOf(boardNo: number, firstBreaker: Seat): Seat {
  return boardNo % 2 === 1 ? firstBreaker : other(firstBreaker)
}

function freshBoard(
  boardNo: number,
  firstBreaker: Seat,
  scores: readonly [number, number],
  strokes: number,
): Game {
  const breaker = breakerOf(boardNo, firstBreaker)
  const pieces = formation()
  return {
    pieces,
    colour: breaker === 0 ? ['W', 'B'] : ['B', 'W'],
    turn: breaker,
    queen: { state: 'board' },
    due: [0, 0],
    breakDone: false,
    breakAttempts: 0,
    stroke: null,
    last: null,
    boardNo,
    scores,
    firstBreaker,
    boardOver: null,
    matchOver: null,
    strokes,
    nextId: pieces.length + 1,
  }
}

/** A new match. `firstBreaker` plays White and breaks the first board. */
export function newMatch(firstBreaker: Seat = 0): Game {
  return freshBoard(1, firstBreaker, [0, 0], 0)
}

/**
 * The next board of the match: a new pack, the break to the other player as
 * White, and the scores kept. Only once a board is over and the match isn't.
 */
export function nextBoard(game: Game): Game {
  if (!game.boardOver || game.matchOver) return game
  return freshBoard(
    game.boardNo + 1,
    game.firstBreaker,
    game.scores,
    game.strokes,
  )
}

/** Builds a position directly, for tests and the computer's fixtures. */
export function gameOf(
  partial: Omit<Partial<Game>, 'pieces'> & {
    pieces?: readonly (readonly [Kind, number, number, number?, number?])[]
  },
): Game {
  const base = newMatch(partial.firstBreaker ?? 0)
  const pieces = partial.pieces
    ? partial.pieces.map(([k, x, y, vx, vy], i) =>
        piece(i + 1, k, x, y, vx ?? 0, vy ?? 0),
      )
    : base.pieces
  return {
    ...base,
    breakDone: partial.pieces ? true : base.breakDone,
    ...partial,
    pieces,
    nextId: pieces.length + 1,
  }
}

export function onBoard(game: Pick<Game, 'pieces'>, kind: Kind): number {
  let n = 0
  for (const p of game.pieces) if (p.kind === kind) n++
  return n
}

export function pocketedOf(game: Game, colour: Colour): number {
  return COINS_PER_SIDE - onBoard(game, colour)
}

export function seatOf(game: Game, colour: Colour): Seat {
  return game.colour[0] === colour ? 0 : 1
}

/** True when nothing is moving and the board is still being played. */
export function isIdle(game: Game): boolean {
  return game.stroke === null && game.boardOver === null
}

// --- Placing and aiming ---

function fits(
  pieces: readonly Piece[],
  x: number,
  y: number,
  r: number,
): boolean {
  if (x < r || y < r || x > SIZE - r || y > SIZE - r) return false
  for (const p of pieces) {
    const min = radiusOf(p.kind) + r
    const dx = p.x - x
    const dy = p.y - y
    if (dx * dx + dy * dy < min * min) return false
  }
  for (const [px, py] of POCKETS) {
    if (Math.hypot(px - x, py - y) < POCKET_RADIUS + r) return false
  }
  return true
}

/** Whether the striker fits at `x` on `seat`'s baseline without a coin. */
export function strikerFits(game: Game, seat: Seat, x: number): boolean {
  return (
    x >= X_MIN &&
    x <= X_MAX &&
    fits(game.pieces, x, BASE_Y[seat], STRIKER_RADIUS)
  )
}

/**
 * The free spot on the baseline nearest the centre, or `null` if coins cover
 * the whole of it -- which needs six of them lying along it, but can happen.
 */
export function firstFree(game: Game, seat: Seat): number | null {
  for (let k = 0; k <= CENTRE - X_MIN; k++) {
    for (const x of [CENTRE - k, CENTRE + k]) {
      if (strikerFits(game, seat, x)) return x
    }
  }
  return null
}

/**
 * Whether the player to strike may place the striker at `x`. Anywhere along
 * the baseline clear of coins; if no spot is clear at all the rule cannot be
 * kept, and any spot on the baseline is allowed rather than freezing the game.
 */
export function canPlace(game: Game, x: number): boolean {
  if (x < X_MIN || x > X_MAX) return false
  return strikerFits(game, game.turn, x) || firstFree(game, game.turn) === null
}

export function clampAim(angle: number): number {
  return Math.max(-MAX_AIM, Math.min(MAX_AIM, angle))
}

/** Unit vector for `angle` from `seat`'s baseline: always away from it. */
export function aimDirection(seat: Seat, angle: number): [number, number] {
  const a = (angle * Math.PI) / 180
  return [Math.sin(a), seat === 0 ? -Math.cos(a) : Math.cos(a)]
}

/** The angle from the striker at `x` towards a point, unclamped. */
export function angleTo(seat: Seat, x: number, tx: number, ty: number) {
  const dx = tx - x
  const dy = ty - BASE_Y[seat]
  return (Math.atan2(dx, seat === 0 ? -dy : dy) * 180) / Math.PI
}

export function speedFor(power: number): number {
  return MIN_SPEED + ((MAX_SPEED - MIN_SPEED) * power) / 100
}

export function canStrike(game: Game, shot: Shot): boolean {
  return (
    isIdle(game) &&
    canPlace(game, shot.x) &&
    Math.abs(shot.angle) <= MAX_AIM &&
    shot.power >= MIN_POWER &&
    shot.power <= MAX_POWER
  )
}

/** Sets the striker moving. Returns `game` unchanged if the shot is illegal. */
export function strike(game: Game, shot: Shot): Game {
  if (!canStrike(game, shot)) return game
  const [dx, dy] = aimDirection(game.turn, shot.angle)
  const v = speedFor(shot.power)
  const striker = piece(0, 'S', shot.x, BASE_Y[game.turn], dx * v, dy * v)
  return {
    ...game,
    pieces: [...game.pieces, striker],
    stroke: { seat: game.turn, pocketed: [], touched: false, frames: 0 },
  }
}

// --- Movement ---

interface Body {
  id: number
  kind: Kind
  x: number
  y: number
  vx: number
  vy: number
  r: number
  m: number
}

interface Live {
  bodies: Body[]
  pocketed: Kind[]
  touched: boolean
}

const moving = (b: Body) => b.vx !== 0 || b.vy !== 0

function toBody(p: Piece): Body {
  return { ...p, r: radiusOf(p.kind), m: MASS[p.kind] }
}

function toPiece(b: Body): Piece {
  return { id: b.id, kind: b.kind, x: b.x, y: b.y, vx: b.vx, vy: b.vy }
}

/**
 * Keeps a piece inside the cushions. A bounce keeps only part of the speed
 * straight into the cushion and all of it along, so a piece leaves a little
 * closer to the cushion than the mirror of the angle it arrived at.
 */
function cushion(b: Body) {
  if (b.x < b.r) {
    b.x = b.r
    if (b.vx < 0) b.vx = -b.vx * CUSHION_RESTITUTION
  } else if (b.x > SIZE - b.r) {
    b.x = SIZE - b.r
    if (b.vx > 0) b.vx = -b.vx * CUSHION_RESTITUTION
  }
  if (b.y < b.r) {
    b.y = b.r
    if (b.vy < 0) b.vy = -b.vy * CUSHION_RESTITUTION
  } else if (b.y > SIZE - b.r) {
    b.y = SIZE - b.r
    if (b.vy > 0) b.vy = -b.vy * CUSHION_RESTITUTION
  }
}

function subStep(live: Live, h: number) {
  const bs = live.bodies
  for (const b of bs) {
    if (!moving(b)) continue
    b.x += b.vx * h
    b.y += b.vy * h
    cushion(b)
  }
  for (let i = 0; i < bs.length; i++) {
    const a = bs[i]
    for (let j = i + 1; j < bs.length; j++) {
      const b = bs[j]
      if (!moving(a) && !moving(b)) continue
      const dx = b.x - a.x
      const dy = b.y - a.y
      const min = a.r + b.r
      const d2 = dx * dx + dy * dy
      if (d2 >= min * min) continue
      const d = Math.sqrt(d2) || 1e-6
      const nx = dx / d
      const ny = dy / d
      const ia = 1 / a.m
      const ib = 1 / b.m
      // Separate the overlap in inverse proportion to mass...
      const push = (min - d) / (ia + ib)
      a.x -= nx * push * ia
      a.y -= ny * push * ia
      b.x += nx * push * ib
      b.y += ny * push * ib
      // ...and exchange momentum along the line of centres if approaching.
      const vrel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny
      if (vrel < 0) {
        const impulse = (-(1 + COIN_RESTITUTION) * vrel) / (ia + ib)
        a.vx -= impulse * ia * nx
        a.vy -= impulse * ia * ny
        b.vx += impulse * ib * nx
        b.vy += impulse * ib * ny
      }
      if ((a.kind === 'S') !== (b.kind === 'S')) live.touched = true
    }
  }
  for (const b of bs) cushion(b)
  // A piece whose centre is over a pocket leaves the board at once.
  for (let i = 0; i < bs.length; i++) {
    const b = bs[i]
    for (const [px, py] of POCKETS) {
      const dx = b.x - px
      const dy = b.y - py
      if (dx * dx + dy * dy < POCKET_RADIUS * POCKET_RADIUS) {
        bs.splice(i, 1)
        i--
        live.pocketed.push(b.kind)
        break
      }
    }
  }
  for (const b of bs) {
    if (!moving(b)) continue
    const s = Math.hypot(b.vx, b.vy)
    const ns = s - DECELERATION * h
    if (ns < REST_SPEED) {
      b.vx = 0
      b.vy = 0
    } else {
      b.vx *= ns / s
      b.vy *= ns / s
    }
  }
}

/** One fixed frame on the live bodies. Returns the frame count after it. */
function frame(live: Live, frames: number): number {
  for (let k = 0; k < SUB_STEPS; k++) subStep(live, FRAME / SUB_STEPS)
  const next = frames + 1
  if (next >= MAX_FRAMES) {
    for (const b of live.bodies) {
      b.vx = 0
      b.vy = 0
    }
  }
  return next
}

function liveOf(game: Game, stroke: Stroke): Live {
  return {
    bodies: game.pieces.map(toBody),
    pocketed: [...stroke.pocketed],
    touched: stroke.touched,
  }
}

/**
 * Advances a moving stroke by one fixed frame. Once everything is at rest the
 * rules are applied and the returned game is ready for the next stroke.
 */
export function advance(game: Game): Game {
  const stroke = game.stroke
  if (!stroke) return game
  const live = liveOf(game, stroke)
  const frames = frame(live, stroke.frames)
  const next: Stroke = {
    seat: stroke.seat,
    pocketed: live.pocketed,
    touched: live.touched,
    frames,
  }
  const pieces = live.bodies.map(toPiece)
  if (live.bodies.some(moving)) return { ...game, pieces, stroke: next }
  return resolve({ ...game, pieces, stroke: null }, next)
}

/** Plays a stroke out to the end at once: "Instant result". */
export function runToRest(game: Game): Game {
  const stroke = game.stroke
  if (!stroke) return game
  const live = liveOf(game, stroke)
  let frames = stroke.frames
  do frames = frame(live, frames)
  while (live.bodies.some(moving))
  const done: Stroke = {
    seat: stroke.seat,
    pocketed: live.pocketed,
    touched: live.touched,
    frames,
  }
  return resolve(
    { ...game, pieces: live.bodies.map(toPiece), stroke: null },
    done,
  )
}

// --- Rules, applied once everything is at rest ---

/** Mutable working copy of the parts of a game the rules change. */
interface Draft {
  pieces: Piece[]
  nextId: number
}

/**
 * Puts a coin or the queen back on the centre spot, or as close to it as it
 * fits: outwards in rings, each searched starting from the top of the board.
 */
function placeNear(draft: Draft, kind: Kind) {
  const r = radiusOf(kind)
  const put = (x: number, y: number) =>
    draft.pieces.push(piece(draft.nextId++, kind, x, y))
  if (fits(draft.pieces, CENTRE, CENTRE, r)) return put(CENTRE, CENTRE)
  for (let ring = 1; ring < 200; ring++) {
    const rad = ring * 2
    const n = Math.max(8, Math.round(Math.PI * rad))
    for (let k = 0; k < n; k++) {
      const a = (k / n) * 2 * Math.PI - Math.PI / 2
      const x = CENTRE + rad * Math.cos(a)
      const y = CENTRE + rad * Math.sin(a)
      if (fits(draft.pieces, x, y, r)) return put(x, y)
    }
  }
}

function queenBonus(scores: readonly [number, number], seat: Seat): number {
  return scores[seat] < QUEEN_CAP ? QUEEN_POINTS : 0
}

/** What a stroke pocketed, from the point of view of whoever played it. */
function tally(game: Game, stroke: Stroke) {
  const mine = game.colour[stroke.seat]
  const theirs = game.colour[other(stroke.seat)]
  let own = 0
  let opponent = 0
  let queen = false
  let striker = false
  for (const k of stroke.pocketed) {
    if (k === mine) own++
    else if (k === theirs) opponent++
    else if (k === 'Q') queen = true
    else striker = true
  }
  return { own, opponent, queen, striker }
}

function resolve(game: Game, stroke: Stroke): Game {
  const seat = stroke.seat
  const opp = other(seat)
  const mine = game.colour[seat]
  const theirs = game.colour[opp]
  const { own, opponent, queen, striker } = tally(game, stroke)
  const events: StrokeEvent[] = []
  const report: Report = { seat, own, opponent, queen, striker, events }
  const draft: Draft = {
    pieces: game.pieces.filter((p) => p.kind !== 'S'),
    nextId: game.nextId,
  }
  let queenState = game.queen
  const due: [number, number] = [game.due[0], game.due[1]]
  const base = { ...game, strokes: game.strokes + 1, last: report }
  const done = (changes: Partial<Game>): Game => ({
    ...base,
    pieces: draft.pieces,
    nextId: draft.nextId,
    queen: queenState,
    due,
    ...changes,
  })

  const payPenalty = () => {
    if (COINS_PER_SIDE - onBoard(draft, mine) > 0) {
      placeNear(draft, mine)
      events.push({ kind: 'penalty-paid' })
    } else {
      due[seat]++
      events.push({ kind: 'penalty-owed' })
    }
  }

  // The break: up to three attempts to touch the pack.
  if (!game.breakDone && !stroke.touched) {
    if (striker) {
      events.push({ kind: 'striker-foul' })
      payPenalty()
      events.push({ kind: 'break-passed', to: opp, after: 'foul' })
      return done({ turn: opp, breakAttempts: 0 })
    }
    const attempts = game.breakAttempts + 1
    if (attempts < BREAK_ATTEMPTS) {
      events.push({ kind: 'break-miss', next: attempts + 1 })
      return done({ breakAttempts: attempts })
    }
    events.push({ kind: 'break-passed', to: opp, after: 'misses' })
    return done({ turn: opp, breakAttempts: 0 })
  }
  const after = { breakDone: true, breakAttempts: 0 }

  // Pocketing the opponent's last coin loses the board, whatever else.
  if (opponent > 0 && onBoard(draft, theirs) === 0) {
    events.push({ kind: 'opponent-last-coin' })
    const coveredByMe = queenState.state === 'covered' && queenState.by === seat
    const points =
      onBoard(draft, mine) + (coveredByMe ? 0 : queenBonus(game.scores, opp))
    return finishBoard(done(after), opp, points, events)
  }

  if (striker) {
    events.push({ kind: 'striker-foul' })
    for (let i = 0; i < own; i++) placeNear(draft, mine)
    if (own) events.push({ kind: 'own-returned', count: own })
    if (queen || (queenState.state === 'pending' && queenState.by === seat)) {
      placeNear(draft, 'Q')
      queenState = { state: 'board' }
      events.push({ kind: 'queen-returned', why: 'foul' })
    }
    payPenalty()
    return done({ ...after, turn: opp })
  }

  let again = own > 0
  const pocketedBefore = pocketedOf(game, mine) - own
  if (queen) {
    if (own > 0) {
      queenState = { state: 'covered', by: seat }
      events.push({ kind: 'queen-covered', atOnce: true })
    } else if (pocketedBefore > 0) {
      queenState = { state: 'pending', by: seat }
      again = true
      events.push({ kind: 'queen-pending' })
    } else {
      placeNear(draft, 'Q')
      queenState = { state: 'board' }
      events.push({ kind: 'queen-returned', why: 'early' })
    }
  } else if (queenState.state === 'pending' && queenState.by === seat) {
    if (own > 0) {
      queenState = { state: 'covered', by: seat }
      events.push({ kind: 'queen-covered', atOnce: false })
    } else {
      placeNear(draft, 'Q')
      queenState = { state: 'board' }
      events.push({ kind: 'queen-returned', why: 'uncovered' })
    }
  }

  // An owed penalty takes the coins pocketed now, which still earn a stroke.
  if (due[seat] > 0 && own > 0) {
    const k = Math.min(due[seat], own)
    for (let i = 0; i < k; i++) placeNear(draft, mine)
    due[seat] -= k
    events.push({ kind: 'debt-paid', count: k })
  }

  if (onBoard(draft, mine) === 0) {
    if (queenState.state !== 'covered') {
      // That coin and one penalty coin come back, and the turn passes.
      placeNear(draft, mine)
      placeNear(draft, mine)
      events.push({ kind: 'last-coin-foul' })
      return done({ ...after, turn: opp })
    }
    const points =
      onBoard(draft, theirs) +
      (queenState.by === seat ? queenBonus(game.scores, seat) : 0)
    return finishBoard(done(after), seat, points, events)
  }

  return done({ ...after, turn: again ? seat : opp })
}

function finishBoard(
  game: Game,
  winner: Seat,
  points: number,
  events: StrokeEvent[],
): Game {
  const scores: [number, number] = [game.scores[0], game.scores[1]]
  scores[winner] += points
  events.push({ kind: 'board-won', winner, points })
  let matchOver: Game['matchOver'] = null
  if (scores[winner] >= MATCH_POINTS || game.boardNo > MATCH_BOARDS) {
    matchOver = { winner, afterEight: false }
  } else if (game.boardNo === MATCH_BOARDS) {
    if (scores[0] !== scores[1]) {
      matchOver = { winner: scores[0] > scores[1] ? 0 : 1, afterEight: true }
    } else {
      events.push({ kind: 'deciding-board' })
    }
  }
  return { ...game, scores, boardOver: { winner, points }, matchOver }
}
