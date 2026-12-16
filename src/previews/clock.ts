/**
 * One timer for every preview on the menu, rather than one each: fifty cards
 * would otherwise mean fifty intervals waking the page. It only runs while at
 * least one preview is on screen and the tab is visible, so a menu scrolled
 * away from, or a background tab, costs nothing.
 */

/** How often a preview takes its next step. */
export const TICK_MS = 650

type Listener = () => void

const listeners = new Set<Listener>()
let timer: ReturnType<typeof setInterval> | null = null

function hidden() {
  return typeof document !== 'undefined' && document.hidden
}

function sync() {
  const shouldRun = listeners.size > 0 && !hidden()
  if (shouldRun && timer === null) {
    timer = setInterval(() => {
      for (const listener of listeners) listener()
    }, TICK_MS)
  } else if (!shouldRun && timer !== null) {
    clearInterval(timer)
    timer = null
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', sync)
}

/** Calls `listener` every tick until the returned function is called. */
export function onTick(listener: Listener): () => void {
  listeners.add(listener)
  sync()
  return () => {
    listeners.delete(listener)
    sync()
  }
}

/** For tests: whether the shared timer is running. */
export function isRunning(): boolean {
  return timer !== null
}
