import type { Page } from '@playwright/test'

export type Scenario = {
  /** The buttons between opening the game and its play screen. */
  clicks: (string | RegExp)[]
  /** Gets past an opening message that is taller than any later one. */
  settle?: (page: Page) => Promise<void>
  /** Changes the game a few times, so the log fills up. */
  play: (page: Page) => Promise<void>
  /** Something the log must then say. */
  says: RegExp
}

export const HOT_SEAT = ['Player vs Player', 'Heads', 'Continue']
