import type { Rng } from '../shared/difficulty'
import {
  BALL_DIAMETER,
  BALL_RADIUS,
  FOOT_SPOT,
  HEAD_SPOT,
  HEAD_STRING,
  LENGTH,
  POCKETS,
  rackBalls,
  restingBalls,
  WIDTH,
  type Ball,
  type Shot,
} from './table'

/**
 * The rules of one rack of eight-ball, as docs/8-ball-pool.html describes
 * them. Every function here is pure: a {@link Game} is never changed, only
 * replaced. Movement lives in `table.ts`; this module only ever sees the table
 * before a shot and the record of what happened during it.
 */

/** Seat 0 is Player 1 (the person, against the computer); seat 1 the other. */
export type Seat = 0 | 1
export type Group = 'solids' | 'stripes'

/**
 * Where the cue ball may be put by hand, if anywhere: `kitchen` is behind the
 * head string only (the break, and after a scratch on it).
 */
export type InHand = 'kitchen' | 'anywhere' | null

export type Foul =
  | 'scratch'
  | 'no-hit'
  | 'eight-first-on-open-table'
  | 'eight-not-first'
  | 'wrong-group-first'
  | 'behind-head-string'
  | 'no-cushion'

export type EndReason =
  | 'called-pocket'
  | 'foul'
  | 'wrong-pocket'
  | 'no-call'
  | 'before-group-cleared'
  | 'open-table'

export interface Outcome {
  readonly winner: Seat
  readonly reason: EndReason
  /** The foul the 8 dropped on, when that is why the rack ended. */
  readonly foul: Foul | null
  readonly pocket: number
  readonly called: number | null
}

/** What the last shot did, for the status line. */
export interface Report {
  readonly kind: 'break' | 'shot' | 'illegal-break' | 'stalemate'
  readonly shooter: Seat
  /** Every ball that dropped, cue ball included, in the order they dropped. */
  readonly potted: readonly number[]
  readonly foul: Foul | null
  /** The shooter keeps the table. */
  readonly kept: boolean
  /** The group the shooter took, on the shot that decided the groups. */
  readonly took: Group | null
  readonly eightRespotted: boolean
  /** Object balls that reached a cushion: what decides a break with no drop. */
  readonly cushioned: number
}

export interface Game {
  readonly balls: readonly Ball[]
  readonly turn: Seat
  /** Who broke this rack. */
  readonly breaker: Seat
  /** The next shot is the break. */
  readonly isBreak: boolean
  /** Each seat's group, by seat; `null` while the table is open. */
  readonly groups: readonly [Group, Group] | null
  readonly inHand: InHand
  /** After a scratch on the break: the first ball hit must lie past the head
   *  string, unless the cue ball crosses it first. */
  readonly kitchenRule: boolean
  /** The pocket called for the 8, by index into POCKETS. */
  readonly called: number | null
  /** Shots in a row without an object ball dropping. */
  readonly dry: number
  readonly over: Outcome | null
  readonly report: Report | null
}

/** Shots in a row without a drop before the rack is called a stalemate. */
export const STALEMATE_SHOTS = 60

export const other = (seat: Seat): Seat => (seat === 0 ? 1 : 0)
export const otherGroup = (g: Group): Group =>
  g === 'solids' ? 'stripes' : 'solids'

export function groupOf(id: number): Group | 'cue' | 'eight' {
  if (id === 0) return 'cue'
  if (id === 8) return 'eight'
  return id < 8 ? 'solids' : 'stripes'
}

/** A fresh rack, with `breaker` to break and the cue ball in the kitchen. */
export function newRack(breaker: Seat, rng: Rng = Math.random): Game {
  return {
    balls: rackBalls(rng),
    turn: breaker,
    breaker,
    isBreak: true,
    groups: null,
    inHand: 'kitchen',
    kitchenRule: false,
    called: null,
    dry: 0,
    over: null,
    report: null,
  }
}

/** Builds a position directly -- for tests, and for nothing else. */
export function gameOf(
  fields: Partial<Game> & { balls: readonly Ball[] },
): Game {
  return { ...newRack(0, () => 0), isBreak: false, inHand: null, ...fields }
}

export function remaining(game: Game, group: Group): number {
  return game.balls.filter((b) => !b.down && groupOf(b.id) === group).length
}

/** The seat's group is all down, so they must play the 8. */
export function onEight(game: Game, seat: Seat): boolean {
  return game.groups !== null && remaining(game, game.groups[seat]) === 0
}

/** The balls the shooter is allowed to hit first. */
export function legalTargets(game: Game): Ball[] {
  const live = game.balls.filter((b) => !b.down && b.id !== 0)
  if (!game.groups) return live.filter((b) => b.id !== 8)
  if (onEight(game, game.turn)) return live.filter((b) => b.id === 8)
  const mine = game.groups[game.turn]
  return live.filter((b) => groupOf(b.id) === mine)
}

/** Whether the shooter must call a pocket before Shoot is available. */
export function mustCall(game: Game): boolean {
  return !game.over && !game.isBreak && onEight(game, game.turn)
}

export function canShoot(game: Game): boolean {
  if (game.over || game.balls[0].down) return false
  return !mustCall(game) || game.called !== null
}

export type PlaceProblem = 'kitchen' | 'pocket' | 'ball' | 'table'

/** Why the cue ball can't go at (x, y) with ball in hand, or `null` if it can. */
export function placeProblem(
  game: Game,
  x: number,
  y: number,
): PlaceProblem | null {
  if (
    x < BALL_RADIUS ||
    x > WIDTH - BALL_RADIUS ||
    y < BALL_RADIUS ||
    y > LENGTH - BALL_RADIUS
  ) {
    return 'table'
  }
  if (game.inHand === 'kitchen' && y < HEAD_STRING) return 'kitchen'
  for (const p of POCKETS) {
    if ((x - p.x) ** 2 + (y - p.y) ** 2 < (p.r + 0.5) ** 2) return 'pocket'
  }
  for (const b of game.balls) {
    if (b.id === 0 || b.down) continue
    if ((x - b.x) ** 2 + (y - b.y) ** 2 < BALL_DIAMETER * BALL_DIAMETER) {
      return 'ball'
    }
  }
  return null
}

export function canPlace(game: Game, x: number, y: number): boolean {
  return game.inHand !== null && placeProblem(game, x, y) === null
}

/** Puts the cue ball at (x, y), if the shooter has ball in hand and it fits. */
export function placeCue(game: Game, x: number, y: number): Game {
  if (game.over || !canPlace(game, x, y)) return game
  return withCue(game, x, y)
}

function withCue(game: Game, x: number, y: number): Game {
  const balls = game.balls.map((b) =>
    b.id === 0 ? { id: 0, x, y, down: false } : b,
  )
  return { ...game, balls }
}

/** The free spot nearest the head spot, searching outwards in rings. */
export function freeSpot(game: Game): { x: number; y: number } {
  const probe = { ...game, inHand: game.inHand ?? 'anywhere' }
  for (let ring = 0; ring < 60; ring++) {
    for (let k = -ring; k <= ring; k++) {
      const offsets = [
        [k, -ring],
        [k, ring],
        [-ring, k],
        [ring, k],
      ]
      for (const [dx, dy] of offsets) {
        const x = HEAD_SPOT.x + dx * 0.75
        const y = HEAD_SPOT.y + dy * 0.75
        if (placeProblem(probe, x, y) === null) return { x, y }
      }
    }
  }
  return { ...HEAD_SPOT }
}

/** Calls a pocket for the 8. Only the shooter on the 8 may. */
export function callPocket(game: Game, pocket: number): Game {
  if (!mustCall(game) || pocket < 0 || pocket >= POCKETS.length) return game
  return { ...game, called: pocket }
}

/**
 * Puts the 8 back on the foot spot or, if that is covered, on the centre line
 * as close to it as possible -- towards the foot cushion first.
 */
function respotEight(balls: readonly Ball[]): Ball[] {
  const free = (y: number) =>
    balls.every(
      (b) =>
        b.id === 8 ||
        b.down ||
        (b.x - FOOT_SPOT.x) ** 2 + (b.y - y) ** 2 >= BALL_DIAMETER ** 2,
    )
  let y = FOOT_SPOT.y
  for (let k = 0; k < 400; k++) {
    const candidate =
      k < 100 ? FOOT_SPOT.y - k * 0.2 : FOOT_SPOT.y + (k - 100) * 0.2
    if (candidate < BALL_RADIUS) continue
    if (free(candidate)) {
      y = candidate
      break
    }
  }
  return balls.map((b) =>
    b.id === 8 ? { id: 8, x: FOOT_SPOT.x, y, down: false } : b,
  )
}

/**
 * Applies the outcome of a finished shot. `game` is the table as it stood
 * before the shot; `shot` holds where everything came to rest and what
 * happened on the way. `rng` racks again after an illegal break or a
 * stalemate.
 */
export function resolve(game: Game, shot: Shot, rng: Rng = Math.random): Game {
  const me = game.turn
  const opp = other(me)
  const potted = shot.drops.map((d) => d.id)
  const cueDown = potted.includes(0)
  const eight = shot.drops.find((d) => d.id === 8)
  const objects = potted.filter((id) => id !== 0 && id !== 8)
  const dry = objects.length ? 0 : game.dry + 1
  const base: Game = {
    ...game,
    balls: restingBalls(shot),
    called: null,
    kitchenRule: false,
    dry,
  }
  const report = {
    kind: 'shot' as Report['kind'],
    shooter: me,
    potted,
    foul: null as Foul | null,
    kept: false,
    took: null as Group | null,
    eightRespotted: false,
    cushioned: shot.cushioned.length,
  }

  if (game.isBreak) return resolveBreak(base, report, cueDown, !!eight, rng)

  const wasOnEight = onEight(game, me)
  const mine = game.groups ? game.groups[me] : null
  const first = shot.firstHit
  let foul: Foul | null = null
  if (cueDown) foul = 'scratch'
  else if (first === null) foul = 'no-hit'
  else if (!mine && first === 8) foul = 'eight-first-on-open-table'
  else if (mine && wasOnEight && first !== 8) foul = 'eight-not-first'
  else if (mine && !wasOnEight && groupOf(first) !== mine) {
    foul = 'wrong-group-first'
  } else if (game.kitchenRule && shot.firstHitWasBehind && !shot.cueCrossed) {
    foul = 'behind-head-string'
  } else if (!potted.length && !shot.cushionAfterHit) foul = 'no-cushion'
  report.foul = foul

  if (eight) {
    let over: Outcome
    const lost = (reason: EndReason): Outcome => ({
      winner: opp,
      reason,
      foul,
      pocket: eight.pocket,
      called: game.called,
    })
    if (foul) over = lost('foul')
    else if (!mine) over = lost('open-table')
    else if (!wasOnEight) over = lost('before-group-cleared')
    else if (game.called === null) over = lost('no-call')
    else if (eight.pocket !== game.called) over = lost('wrong-pocket')
    else {
      over = {
        winner: me,
        reason: 'called-pocket',
        foul: null,
        pocket: eight.pocket,
        called: game.called,
      }
    }
    return { ...base, inHand: null, over, report }
  }

  let next: Game
  if (foul) {
    next = { ...base, turn: opp, inHand: 'anywhere' }
    if (cueDown) {
      const spot = freeSpot(next)
      next = withCue(next, spot.x, spot.y)
    }
  } else if (!mine && objects.length) {
    // The first ball to drop decides the groups, not the first ball hit.
    const took = groupOf(objects[0]) as Group
    report.took = took
    report.kept = true
    const groups: [Group, Group] =
      me === 0 ? [took, otherGroup(took)] : [otherGroup(took), took]
    next = { ...base, inHand: null, groups }
  } else if (mine && objects.some((id) => groupOf(id) === mine)) {
    report.kept = true
    next = { ...base, inHand: null }
  } else {
    next = { ...base, inHand: null, turn: opp }
  }

  if (dry >= STALEMATE_SHOTS) {
    return {
      ...newRack(game.breaker, rng),
      report: { ...report, kind: 'stalemate' },
    }
  }
  return { ...next, report }
}

function resolveBreak(
  base: Game,
  report: Report,
  cueDown: boolean,
  eightDown: boolean,
  rng: Rng,
): Game {
  const me = base.turn
  const opp = other(me)
  const objectDropped = report.potted.some((id) => id !== 0)
  const legal = objectDropped || report.cushioned >= 4
  if (!legal) {
    return {
      ...newRack(opp, rng),
      report: { ...report, kind: 'illegal-break' },
    }
  }

  let next: Game = { ...base, isBreak: false, dry: objectDropped ? 0 : 1 }
  let eightRespotted = false
  if (eightDown) {
    next = { ...next, balls: respotEight(next.balls) }
    eightRespotted = true
  }
  if (cueDown) {
    next = { ...next, turn: opp, inHand: 'kitchen', kitchenRule: true }
    const spot = freeSpot(next)
    next = withCue(next, spot.x, spot.y)
    return {
      ...next,
      report: { ...report, kind: 'break', foul: 'scratch', eightRespotted },
    }
  }
  if (objectDropped) {
    return {
      ...next,
      inHand: null,
      report: { ...report, kind: 'break', kept: true, eightRespotted },
    }
  }
  return {
    ...next,
    inHand: null,
    turn: opp,
    report: { ...report, kind: 'break', eightRespotted },
  }
}

// --- Words ---------------------------------------------------------------

const FOUL_TEXT: Record<Foul, string> = {
  scratch: 'the cue ball dropped (scratch)',
  'no-hit': 'the cue ball hit nothing',
  'eight-first-on-open-table': 'the 8 was hit first on an open table',
  'eight-not-first': 'the 8 had to be hit first',
  'wrong-group-first': 'a ball of the other group was hit first',
  'behind-head-string': 'the first ball hit started behind the head string',
  'no-cushion': 'nothing reached a cushion after the hit',
}

export function foulText(foul: Foul): string {
  return FOUL_TEXT[foul]
}

export function pocketName(pocket: number): string {
  return POCKETS[pocket].name
}

function balls(ids: readonly number[]): string {
  return ids.map((id) => `the ${id}`).join(' and ')
}

/** How the rack ended, naming the winner and the reason. */
export function outcomeText(
  outcome: Outcome,
  names: readonly [string, string],
): string {
  const winner = names[outcome.winner]
  const loser = names[other(outcome.winner)]
  const where = pocketName(outcome.pocket)
  switch (outcome.reason) {
    case 'called-pocket':
      return `${winner} wins: the 8 dropped in the called ${where} pocket.`
    case 'foul':
      return `${winner} wins: ${loser} dropped the 8 on a foul (${foulText(outcome.foul ?? 'scratch')}).`
    case 'wrong-pocket':
      return `${winner} wins: the 8 dropped in the ${where} pocket, not the called ${pocketName(outcome.called ?? 0)}.`
    case 'no-call':
      return `${winner} wins: the 8 dropped with no pocket called.`
    case 'before-group-cleared':
      return `${winner} wins: ${loser} dropped the 8 before clearing their group.`
    case 'open-table':
      return `${winner} wins: ${loser} dropped the 8 while the table was open.`
  }
}

/**
 * What the last shot did and who shoots next, in a sentence or two. Empty
 * before the first shot of a rack.
 */
export function reportText(
  game: Game,
  names: readonly [string, string],
): string {
  const r = game.report
  if (!r) return ''
  if (game.over) return outcomeText(game.over, names)
  const me = names[r.shooter]
  const opp = names[other(r.shooter)]
  const objects = r.potted.filter((id) => id !== 0)
  switch (r.kind) {
    case 'illegal-break':
      return (
        `Not a legal break: nothing dropped and only ${r.cushioned} ` +
        `ball${r.cushioned === 1 ? '' : 's'} reached a cushion. ` +
        `Racked again; ${opp} breaks.`
      )
    case 'stalemate':
      return (
        `Stalemate: ${STALEMATE_SHOTS} shots without a ball dropping. ` +
        `Racked again; ${names[game.breaker]} breaks again.`
      )
    case 'break': {
      const eight = r.eightRespotted ? 'The 8 dropped and is re-spotted. ' : ''
      if (r.foul) {
        return (
          `${eight}Scratch on the break: foul. ${opp} has the cue ball ` +
          `behind the head string and must play out past it.`
        )
      }
      if (r.kept) {
        const dropped = objects.filter((id) => id !== 8)
        return dropped.length
          ? `${eight}${me} dropped ${balls(dropped)} on the break and shoots again.`
          : `${eight}${me} shoots again.`
      }
      return `Legal break, nothing dropped. ${opp} to shoot.`
    }
    case 'shot': {
      if (r.foul) {
        const down = objects.length
          ? ` ${objects.length > 1 ? 'The balls stay' : 'The ball stays'} down.`
          : ''
        return `Foul: ${foulText(r.foul)}.${down} ${opp} has ball in hand.`
      }
      if (r.took) {
        return `${me} dropped the ${objects[0]} first, takes ${r.took} and shoots again.`
      }
      if (r.kept) return `${me} dropped ${balls(objects)} and shoots again.`
      if (objects.length) {
        return `${me} dropped only ${balls(objects)}, from the other group. ${opp} to shoot.`
      }
      return `Nothing dropped. ${opp} to shoot.`
    }
  }
}

/** Who is to play and what they may do: the opening line of a rack. */
export function turnText(game: Game, names: readonly [string, string]): string {
  if (game.over) return 'Play Again or Back to Menu.'
  const who = names[game.turn]
  let text = `${who} to ${game.isBreak ? 'break' : 'shoot'}.`
  if (game.inHand === 'kitchen') {
    text += ' Place the cue ball behind the head string.'
  } else if (game.inHand === 'anywhere') {
    text += ' Ball in hand: put the cue ball anywhere free.'
  }
  return text
}

/** The called-pocket part of the status line, for a shooter on the 8. */
export function callText(game: Game, names: readonly [string, string]): string {
  if (!mustCall(game)) return ''
  return game.called === null
    ? `${names[game.turn]} is on the 8: call a pocket.`
    : `The 8 is called for the ${pocketName(game.called)} pocket.`
}

/**
 * The whole status line: what the last shot did and who is next (or, at the
 * start of a rack, who breaks), then the call for the 8 when one is needed.
 */
export function statusText(
  game: Game,
  names: readonly [string, string],
): string {
  const lead = reportText(game, names) || turnText(game, names)
  const call = callText(game, names)
  return call ? `${lead} ${call}` : lead
}

/** The groups line: each side's group and how many it has left. */
export function groupsText(
  game: Game,
  names: readonly [string, string],
  short = false,
): string {
  if (!game.groups) return short ? 'Table open' : 'Table open — no groups yet.'
  const g = game.groups
  return ([0, 1] as const)
    .map((seat) => {
      const left = remaining(game, g[seat])
      return short
        ? `P${seat + 1} ${g[seat]} ${left}`
        : `${names[seat]}: ${g[seat] === 'solids' ? 'solids (1–7)' : 'stripes (9–15)'}, ${left} left`
    })
    .join(' · ')
}
