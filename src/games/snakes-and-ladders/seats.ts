import { DEFAULT_LEVEL, type Level } from './ai'
import { MAX_SEATS, MIN_SEATS, type Overshoot, type Rules } from './game'
import { isValidSeed, layoutFor, type LayoutId } from './layouts'

/**
 * The pre-game flow: number of players, who each seat is, then the board and
 * rules.
 *
 * This game deliberately doesn't use `../shared/setup`. That flow is built
 * around two sides, a coin toss and a choice of mark; here there are two to
 * four seats, turn order is fixed by seat, and nobody picks a mark. Mapping
 * one onto the other would mean a toss nobody needs and seats it can't name.
 */

export type SeatKind = 'person' | 'computer'

export type Step = 'players' | 'seats' | 'rules' | 'play'

export interface Options {
  readonly layout: LayoutId
  /** Only used by the Random layout, but kept while another is selected. */
  readonly seed: number
  readonly overshoot: Overshoot
  readonly sixAgain: boolean
  readonly sendBack: boolean
  readonly playOn: boolean
  readonly chooseDie: boolean
  /** One level for every computer seat; only matters under `chooseDie`. */
  readonly level: Level
}

export interface Setup {
  /** `null` until the number of players is chosen -- the first screen. */
  readonly count: number | null
  /** One entry per seat. Seat 0 is always a person. */
  readonly kinds: readonly SeatKind[]
  /** Set once the seats screen is confirmed. */
  readonly seatsChosen: boolean
  /** Set by Start on the board-and-rules screen. */
  readonly started: boolean
  readonly options: Options
}

/** The plain game: everything a group that just presses Start expects. */
export function plainOptions(seed: number): Options {
  return {
    layout: 'classic',
    seed,
    overshoot: 'bounce',
    sixAgain: false,
    sendBack: false,
    playOn: false,
    chooseDie: false,
    level: DEFAULT_LEVEL,
  }
}

export function emptySetup(seed = 1): Setup {
  return {
    count: null,
    kinds: [],
    seatsChosen: false,
    started: false,
    options: plainOptions(seed),
  }
}

export const PLAYER_COUNTS: readonly number[] = Array.from(
  { length: MAX_SEATS - MIN_SEATS + 1 },
  (_, k) => MIN_SEATS + k,
)

export function stepFor(setup: Setup): Step {
  if (setup.count === null) return 'players'
  if (!setup.seatsChosen) return 'seats'
  if (!setup.started) return 'rules'
  return 'play'
}

/**
 * Sets the number of players. Seats after the first start as the computer, so
 * one person can play straight away; a group flips the ones they need.
 */
export function chooseCount(setup: Setup, count: number): Setup {
  if (count < MIN_SEATS || count > MAX_SEATS) return setup
  const kinds: SeatKind[] = Array.from({ length: count }, (_, seat) =>
    seat === 0 ? 'person' : (setup.kinds[seat] ?? 'computer'),
  )
  return { ...setup, count, kinds }
}

/** Flips a seat between person and computer. Player 1 can't be flipped. */
export function toggleSeat(setup: Setup, seat: number): Setup {
  if (seat <= 0 || seat >= setup.kinds.length) return setup
  const kinds = [...setup.kinds]
  kinds[seat] = kinds[seat] === 'person' ? 'computer' : 'person'
  return { ...setup, kinds }
}

export function confirmSeats(setup: Setup): Setup {
  return setup.count === null ? setup : { ...setup, seatsChosen: true }
}

/** Updates options, refusing a seed outside 1 to 999,999. */
export function setOptions(setup: Setup, changes: Partial<Options>): Setup {
  if (changes.seed !== undefined && !isValidSeed(changes.seed)) return setup
  return { ...setup, options: { ...setup.options, ...changes } }
}

export function start(setup: Setup): Setup {
  return stepFor(setup) === 'rules' ? { ...setup, started: true } : setup
}

/** The setup a Back button returns to, or `null` to leave for the menu. */
export function back(setup: Setup): Setup | null {
  switch (stepFor(setup)) {
    case 'players':
      return null
    case 'seats':
      return { ...setup, count: null }
    case 'rules':
      return { ...setup, seatsChosen: false }
    case 'play':
      return { ...setup, started: false }
  }
}

export function hasComputer(setup: Setup): boolean {
  return setup.kinds.includes('computer')
}

/**
 * Why the difficulty control is unavailable, or `null` when it applies. In
 * the plain game every move is the die's, so a level would promise nothing.
 */
export function difficultyNote(setup: Setup): string | null {
  if (!setup.options.chooseDie) {
    return 'Difficulty only applies when players choose their die — otherwise the computer has no decisions to make.'
  }
  if (!hasComputer(setup)) return 'No seat is the computer.'
  return null
}

export function rulesFor(options: Options): Rules {
  return {
    layout: layoutFor(options.layout, options.seed),
    overshoot: options.overshoot,
    sixAgain: options.sixAgain,
    sendBack: options.sendBack,
    playOn: options.playOn,
    chooseDie: options.chooseDie,
  }
}
