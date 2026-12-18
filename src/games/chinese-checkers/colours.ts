import type { Player } from '../shared/grid3'

/**
 * The shared setup flow speaks in X and O. Here Ruby stands in for X and Jade
 * for O -- the same palette colours -- and nowhere else, so the toss and the
 * colour choice run through the shared code unchanged.
 */
export type Colour = Player

export const COLOUR_NAME: Record<Colour, string> = { X: 'Ruby', O: 'Jade' }
export const SHAPE: Record<Colour, string> = { X: 'solid', O: 'ring' }
