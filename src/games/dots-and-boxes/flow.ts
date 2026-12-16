import { back, stepFor, type Setup, type Step } from '../shared/setup'
import type { BoardSize } from './game'

/**
 * The shared setup flow plus this game's one extra screen: the board size,
 * between difficulty (or mode, in hot-seat play) and the coin toss. It is kept
 * here rather than in the shared module because no other game has it.
 */
export type Stage = Step | 'size'

export interface SizeOption {
  size: BoardSize
  label: string
  blurb: string
}

export const BOARD_SIZES: readonly SizeOption[] = [
  { size: 3, label: '3×3 boxes', blurb: 'A few minutes.' },
  { size: 4, label: '4×4 boxes', blurb: 'About five minutes.' },
  { size: 5, label: '5×5 boxes', blurb: 'Ten minutes or more.' },
]

/** Preselected on the size screen: long enough for chains to matter. */
export const DEFAULT_SIZE: BoardSize = 4

export interface Flow {
  setup: Setup
  /** `null` until the size screen has been passed. */
  size: BoardSize | null
}

/** The screen to show, given how far setup has been filled in. */
export function stageFor({ setup, size }: Flow): Stage {
  const step = stepFor(setup)
  if (step === 'mode' || step === 'difficulty') return step
  if (size === null) return 'size'
  return step
}

/**
 * Where Back goes from each screen, or `null` to leave for the menu. The size
 * screen returns to whichever screen came before it; the toss returns to the
 * size screen; every other screen behaves exactly as the shared flow does,
 * including the mark choice un-doing the toss.
 */
export function backFrom(flow: Flow): Flow | null {
  switch (stageFor(flow)) {
    case 'size':
      // The shared flow sees this as its toss step, whose Back is the screen
      // before the size screen. It never answers null from there.
      return { setup: back(flow.setup) ?? flow.setup, size: null }
    case 'toss':
      return { ...flow, size: null }
    default: {
      const previous = back(flow.setup)
      return previous === null ? null : { ...flow, setup: previous }
    }
  }
}
