import type { EntryKind, Speaker } from '../shared/hud/history.svelte'
import { shortName, totalText } from './cards'
import type { Game, Note } from './game'
import { dealerTotalText, handTotalText, roundText } from './status'

export interface HistoryLine {
  kind: EntryKind
  text: string
  speaker?: Speaker
}

const YOU: Speaker = { name: 'You', side: 'left' }
const DEALER: Speaker = { name: 'Dealer', side: 'right' }

/** The checks are left out: the log shows what the dealer turned over. */
const NOTE_TEXT: Partial<Record<Note, string>> = {
  reshuffled: 'Shoe reshuffled',
  'shoe-refilled': 'Shoe refilled from the discards',
  'fresh-pack': 'Fresh pack opened',
}

function notesFrom(notes: readonly Note[]): HistoryLine[] {
  return notes.flatMap((note) => {
    const text = NOTE_TEXT[note]
    return text ? [{ kind: 'note' as const, text }] : []
  })
}

function you(text: string): HistoryLine {
  return { kind: 'move', text, speaker: YOU }
}

function dealer(text: string): HistoryLine {
  return { kind: 'move', text, speaker: DEALER }
}

/** "Hand 2: " once there has been a split. */
function prefix(game: Game, index: number): string {
  return game.hands.length > 1 ? `Hand ${index + 1}: ` : ''
}

function deal(after: Game): HistoryLine[] {
  const cards = after.dealer.map(shortName)
  return [
    { kind: 'note', text: 'New hand' },
    ...notesFrom(after.notes),
    you(
      `${after.hands[0].cards.map(shortName).join(', ')}: ${handTotalText(after.hands[0])}`,
    ),
    // Only the card on show, until the other is turned over.
    dealer(
      after.holeHidden
        ? `Shows ${cards[0]}`
        : `${cards.join(', ')}: ${dealerTotalText(after)}`,
    ),
  ]
}

function player(before: Game, after: Game): HistoryLine[] {
  const i = before.active
  const was = before.hands[i]
  const now = after.hands[i]
  const lines: HistoryLine[] = []
  /** The hands whose second card came with this action. */
  let dealt = after.hands.map((_, j) => j).slice(i + 1)

  if (after.hands.length > before.hands.length) {
    lines.push(you(`Split ${was.cards.map(shortName).join(' and ')}`))
    dealt = [i, ...dealt]
  } else if (now.cards.length > was.cards.length) {
    const card = shortName(now.cards[now.cards.length - 1])
    lines.push(you(`${prefix(after, i)}Hit ${card}: ${handTotalText(now)}`))
  } else {
    lines.push(you(`${prefix(after, i)}Stood on ${handTotalText(now)}`))
  }

  const split = after.hands.length > before.hands.length
  for (const j of dealt) {
    const cards = after.hands[j].cards
    // A hand from this split had one card; any other kept its old place.
    const had =
      split && j <= i + 1 ? 1 : before.hands[split ? j - 1 : j].cards.length
    if (cards.length === 2 && had === 1) {
      lines.push(
        you(
          `${prefix(after, j)}Dealt ${shortName(cards[1])}: ${totalText(cards)}`,
        ),
      )
    }
  }
  return [...notesFrom(after.notes.slice(before.notes.length)), ...lines]
}

/** What one action, or one step of the dealer's turn, adds to the log. */
export function linesFor(before: Game, after: Game): HistoryLine[] {
  if (before === after) return []
  const lines: HistoryLine[] = []
  if (before.phase === 'ready') lines.push(...deal(after))
  else if (before.phase === 'player') lines.push(...player(before, after))
  else {
    lines.push(...notesFrom(after.notes.slice(before.notes.length)))
    const last = shortName(after.dealer[after.dealer.length - 1])
    if (before.holeHidden && !after.holeHidden) {
      lines.push(dealer(`Turned over ${last}: ${dealerTotalText(after)}`))
    } else if (after.dealer.length > before.dealer.length) {
      lines.push(dealer(`Drew ${last}: ${dealerTotalText(after)}`))
    }
  }
  if (after.phase === 'ready') {
    lines.push({ kind: 'result', text: roundText(after).replace(/\.$/, '') })
  }
  return lines
}
