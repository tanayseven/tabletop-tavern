/**
 * Whether the player keeps the History section on show beside the board. One
 * choice for every game, remembered on this device.
 */
const STORAGE_KEY = 'tt:history'

function storedHidden(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'hidden'
  } catch {
    // Private browsing / disabled storage: show it, as for a new player.
    return false
  }
}

let hidden = $state(storedHidden())

export const historyChoice = {
  get hidden(): boolean {
    return hidden
  },
  set(next: boolean) {
    hidden = next
    try {
      localStorage.setItem(STORAGE_KEY, next ? 'hidden' : 'shown')
    } catch {
      // Not being able to remember the choice is harmless; it still applies
      // for this session.
    }
  },
}
