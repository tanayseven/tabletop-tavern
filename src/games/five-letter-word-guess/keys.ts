import { letterForKey } from './game'

/**
 * The puzzle key a physical key press stands for -- a letter, `'enter'` or
 * `'back'` -- or `null` if the press belongs to something else. Claimed
 * presses have their default prevented. Shared by the local and online
 * screens, so both keyboards behave the same.
 */
export function keyForEvent(event: KeyboardEvent): string | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null
  const target = event.target as HTMLElement | null
  const tag = target?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return null

  let key: string | null
  if (event.key === 'Enter') {
    // Enter on a focused button is that button's own activation -- Play
    // Again, or an on-screen key reached with Tab -- not a submission.
    if (tag === 'BUTTON' || tag === 'A') return null
    key = 'enter'
  } else if (event.key === 'Backspace') key = 'back'
  else key = letterForKey(event.key)

  if (key) event.preventDefault()
  return key
}
