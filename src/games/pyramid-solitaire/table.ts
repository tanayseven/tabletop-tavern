import { RANK_LABELS, shortName, KING } from './cards'
import {
  canRemove,
  cardAt,
  isAvailable,
  outcome,
  passLimit,
  pyramidLeft,
  remove,
  stockTurn,
  turnStock,
  TARGET,
  type Game,
  type Ref,
} from './game'

/**
 * The game as the player handles it: the rules from `game.ts` plus what is
 * selected, what the status line last said, and the undo history. Still pure
 * and immutable, so every click can be tested without rendering anything.
 *
 * Selecting and clearing a selection are not actions: they are not recorded
 * for undo. Removals and turns of the stock are.
 */
export interface Table {
  readonly game: Game
  /** The deal as it was laid out, for "Replay This Deal". */
  readonly initial: Game
  /** Earlier positions, oldest first; Undo pops the last. */
  readonly history: readonly Game[]
  readonly selected: Ref | null
  /** What the last click said, or `null` for the idle prompt. */
  readonly message: string | null
}

export const IDLE_PROMPT =
  'Pick two cards that add up to 13, or a King on its own.'

export function newTable(game: Game): Table {
  return { game, initial: game, history: [], selected: null, message: null }
}

/** Starts the same deal again from the beginning. */
export function replay(table: Table): Table {
  return newTable(table.initial)
}

function isOver(table: Table): boolean {
  return outcome(table.game) !== 'playing'
}

function act(table: Table, game: Game, message: string): Table {
  return {
    ...table,
    game,
    history: [...table.history, table.game],
    selected: null,
    message,
  }
}

/** Clicks a pyramid card or the waste. */
export function clickCard(table: Table, ref: Ref): Table {
  if (isOver(table)) return table
  const { game, selected } = table
  const card = cardAt(game, ref)
  if (!card) return table

  if (!isAvailable(game, ref)) {
    // The selection is kept, so a stray click doesn't lose the player's place.
    return {
      ...table,
      message: `The ${shortName(card)} is covered — remove both cards on top of it first.`,
    }
  }

  if (card.rank === KING) {
    return act(
      table,
      remove(game, [ref]),
      `Removed the ${shortName(card)} on its own.`,
    )
  }

  if (selected === null) {
    return {
      ...table,
      selected: ref,
      message: `${shortName(card)} selected — pick a card that makes 13 with it (a ${RANK_LABELS[TARGET - card.rank - 1]}).`,
    }
  }

  if (selected === ref) {
    return { ...table, selected: null, message: 'Selection cleared.' }
  }

  const first = cardAt(game, selected)!
  if (canRemove(game, [selected, ref])) {
    return act(
      table,
      remove(game, [selected, ref]),
      `Removed the ${shortName(first)} and the ${shortName(card)}.`,
    )
  }

  return {
    ...table,
    selected: ref,
    message: `${shortName(first)} and ${shortName(card)} make ${first.rank + card.rank}, not 13. ${shortName(card)} selected instead.`,
  }
}

/** Clicks the stock. Always clears the selection. */
export function clickStock(table: Table): Table {
  if (isOver(table)) return table
  const { game } = table
  switch (stockTurn(game)) {
    case 'turned':
      return act(
        table,
        turnStock(game),
        `Turned the ${shortName(game.stock[0])} onto the waste.`,
      )
    case 'recycled':
      return act(
        table,
        turnStock(game),
        `Waste turned back over. Pass ${game.pass + 1} begins.`,
      )
    case 'no-passes':
      return {
        ...table,
        selected: null,
        message: 'No passes left — the stock stays empty.',
      }
    case 'empty':
      return {
        ...table,
        selected: null,
        message: 'The stock and waste are both empty.',
      }
  }
}

/** Undo is offered while there is history, except after a win. */
export function canUndo(table: Table): boolean {
  return table.history.length > 0 && outcome(table.game) !== 'won'
}

export function undo(table: Table): Table {
  if (!canUndo(table)) return table
  return {
    ...table,
    game: table.history[table.history.length - 1],
    history: table.history.slice(0, -1),
    selected: null,
    message: 'Undone.',
  }
}

export function isSelected(table: Table, ref: Ref): boolean {
  return table.selected === ref
}

function cards(n: number): string {
  return n === 1 ? '1 card' : `${n} cards`
}

/** The status line: the result once the game is over, else the last message. */
export function statusText(table: Table): string {
  const { game } = table
  switch (outcome(game)) {
    case 'won':
      return `Pyramid cleared — you win! ${cards(game.stock.length + game.waste.length)} left in the stock and waste.`
    case 'lost': {
      const left = pyramidLeft(game)
      return `No moves left — ${left} pyramid ${left === 1 ? "card can't" : "cards can't"} be removed. You lose.`
    }
    case 'playing':
      return table.message ?? IDLE_PROMPT
  }
}

/** `Pass 2 of 3`, or `Pass 4 (no limit)` on Relaxed. */
export function passText(game: Game): string {
  const limit = passLimit(game.passes)
  return limit === null
    ? `Pass ${game.pass} (no limit)`
    : `Pass ${game.pass} of ${limit}`
}
