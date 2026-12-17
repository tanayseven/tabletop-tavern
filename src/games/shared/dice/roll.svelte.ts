import { tick } from 'svelte'
import { reducedMotion } from '../motion'
import { ROLL_MS } from './timing'

/**
 * Holds a roll back until the dice have tumbled, so the status line, scores
 * and moves don't give the result away while the dice are still in the air.
 *
 * A game works out its next state as before, then passes the assignment to
 * `roll`. While `rolling` is true it shows the dice tumbling (only the dice
 * being thrown) and keeps every control that would act on the result
 * disabled. Computer turns go through the same `roll`, so they wait too.
 * Under reduced motion, and in unit tests, the result lands at once.
 */
export function createRoller() {
  let rolling = $state(false)
  let timer: ReturnType<typeof setTimeout> | undefined

  return {
    get rolling() {
      return rolling
    },
    roll(commit: () => void) {
      if (rolling) return
      if (reducedMotion()) {
        commit()
        return
      }
      // The Roll button is disabled while the dice tumble, which drops
      // keyboard focus. Hand it back afterwards if nothing else took it.
      const focused =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null
      rolling = true
      timer = setTimeout(async () => {
        rolling = false
        commit()
        await tick()
        const lost =
          !document.activeElement || document.activeElement === document.body
        if (lost && focused?.isConnected) focused.focus()
      }, ROLL_MS)
    },
    /** Drop a pending roll: a new game is starting. */
    cancel() {
      clearTimeout(timer)
      rolling = false
    },
  }
}

export type Roller = ReturnType<typeof createRoller>
