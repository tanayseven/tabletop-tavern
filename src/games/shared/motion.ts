/**
 * Whether to skip decorative motion: the player asked for less, or this
 * environment can't say (jsdom and some webviews have no matchMedia). Skipping
 * is the safe default, and it lets unit tests see results straight away.
 */
export function reducedMotion(): boolean {
  if (typeof matchMedia !== 'function') return true
  return matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Waits out an animation, or not at all when motion is reduced. */
export function settle(ms: number): Promise<void> {
  if (reducedMotion() || ms <= 0) return Promise.resolve()
  return new Promise((resolve) => setTimeout(resolve, ms))
}
