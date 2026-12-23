/** Who made a move: the first player on the left, their opponent on the right. */
export type Speaker = { name: string; side: 'left' | 'right' }

/**
 * - `move`: something a player did
 * - `undo`: a move taken back; the move itself stays in the log
 * - `note`: something that happened to nobody in particular
 * - `result`: how the game ended
 * - `start`: the divider between one game and the next
 */
export type EntryKind = 'move' | 'undo' | 'note' | 'result' | 'start'

export type Entry = {
  id: number
  kind: EntryKind
  text: string
  /** Left out in one-player games, where there is only one voice. */
  speaker?: Speaker
}

/** Enough for any sitting; a long Merge Tiles game would go on for thousands. */
export const HISTORY_LIMIT = 400

/** What has happened since the game was opened, oldest first. Never saved. */
export function createHistory() {
  // Raw: entries never change once written, only the list does.
  let entries = $state.raw<readonly Entry[]>([])
  let trimmed = $state(false)
  let nextId = 0

  function add(kind: EntryKind, text: string, speaker?: Speaker) {
    const next = [...entries, { id: nextId++, kind, text, speaker }]
    if (next.length > HISTORY_LIMIT) trimmed = true
    entries = next.slice(-HISTORY_LIMIT)
  }

  return {
    get entries() {
      return entries
    },
    /** True once the oldest entries have been dropped to keep the list short. */
    get trimmed() {
      return trimmed
    },
    add,
    /** Marks a fresh game. Starting twice in a row still draws one divider. */
    start() {
      if (entries.at(-1)?.kind !== 'start') add('start', 'New game')
    },
  }
}

export type History = ReturnType<typeof createHistory>

/**
 * Whether a scrolled list is showing its end, give or take a few pixels: the
 * log follows new entries only then, so it never pulls a reader away.
 */
export function atEnd(el: {
  scrollTop: number
  clientHeight: number
  scrollHeight: number
}): boolean {
  return el.scrollHeight - el.clientHeight - el.scrollTop < 16
}
