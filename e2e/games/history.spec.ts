import { expect, test, type Page } from '@playwright/test'
import { GAMES as REGISTRY } from '../../src/lib/games'

import { action } from './history/action'
import { boards } from './history/boards'
import { cards } from './history/cards'
import { casual } from './history/casual'
import { pilots } from './history/pilots'
import { puzzles } from './history/puzzles'

const GAMES = {
  ...pilots,
  ...boards,
  ...casual,
  ...puzzles,
  ...cards,
  ...action,
}

const SIZES = [
  { width: 400, height: 600 },
  { width: 600, height: 600 },
  { width: 600, height: 900 },
  { width: 1280, height: 900 },
]
/** One with the log beside the board, one with it opened over the screen. */
const BOTH_WAYS = [SIZES[0], SIZES[2]]
/** A short window too for boards that shrink in one, away from the log. */
const SHRINKS = ['mahjong-solitaire', 'hearts', 'twenty-one']

/** Where the board is, and how far the screen scrolls. */
function layout(page: Page) {
  return page.evaluate(() => {
    const stage = document.querySelector('.stage')!
    const slot = document.querySelector('.board-slot')!
    const { x, y, width, height } = slot.getBoundingClientRect()
    return {
      board: { x, y, width, height },
      sideways: stage.scrollWidth - stage.clientWidth,
      down: stage.scrollHeight - stage.clientHeight,
    }
  })
}

test('every game keeps a history', () => {
  expect(Object.keys(GAMES).sort()).toEqual(REGISTRY.map((g) => g.id).sort())
})

for (const [id, { clicks, settle, play, says }] of Object.entries(GAMES)) {
  for (const size of id in pilots || SHRINKS.includes(id) ? SIZES : BOTH_WAYS) {
    test(`${id} keeps a history at ${size.width}x${size.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(size)
      await page.goto(`/#/game/${id}`)
      for (const name of clicks) {
        await page.getByRole('button', { name, exact: true }).click()
      }
      const log = page.getByRole('log')
      const open = page.getByRole('button', { name: 'History', exact: true })
      const hide = page.getByRole('button', { name: 'Hide history' })
      const show = page.getByRole('button', { name: 'Show history' })
      await expect(open.or(log)).toBeVisible()
      await settle?.(page)
      const before = await layout(page)
      const beside = await log.isVisible()

      await play(page)
      if (beside) {
        // Entries never move the board or lengthen the screen.
        expect(await layout(page)).toEqual(before)
        const panel = (await page
          .getByRole('region', { name: 'History' })
          .boundingBox())!
        const tiles = (await page.locator('.hud').boundingBox())!
        const { board } = before
        expect(panel.y).toBeGreaterThanOrEqual(tiles.y + tiles.height)
        // Level with the board, or further down past a short one.
        const bottom = panel.y + panel.height
        expect(bottom).toBeGreaterThan(board.y + board.height - 1)
        if (id in pilots) expect(bottom).toBeCloseTo(board.y + board.height, 0)
        expect(panel.height).toBeGreaterThanOrEqual(96)
        expect(panel.width).toBeGreaterThanOrEqual(116)
        expect(panel.x + panel.width).toBeLessThanOrEqual(size.width)
        // Clear of every part of the board.
        const right = await page.evaluate(() =>
          Math.max(
            ...[...document.querySelectorAll('.board-slot *')]
              .map((el) => el.getBoundingClientRect())
              .filter((r) => r.width > 0)
              .map((r) => r.right),
          ),
        )
        expect(panel.x).toBeGreaterThanOrEqual(right)
      } else {
        await open.click()
        await expect(hide).toBeFocused()
      }
      // Nothing transparent lies over it: clicks along its left edge land.
      const reachable = await page
        .getByRole('region', { name: 'History' })
        .evaluate((el) => {
          const box = el.getBoundingClientRect()
          return [8, box.height / 2, box.height - 8].every((y) =>
            el.contains(document.elementFromPoint(box.x + 4, box.y + y)),
          )
        })
      expect(reachable).toBe(true)
      if (process.env.HISTORY_SHOTS) {
        await page.waitForTimeout(300)
        await page.screenshot({
          path: `${process.env.HISTORY_SHOTS}/${id}-${size.width}x${size.height}.png`,
        })
      }

      await expect(log).toContainText('New game')
      await expect(log).toContainText(says)
      // It follows the newest entry, and nothing in it spills sideways.
      const scroll = await log.evaluate((el) => ({
        left: el.scrollHeight - el.clientHeight - el.scrollTop,
        wide: el.scrollWidth - el.clientWidth,
      }))
      expect(scroll.left).toBeLessThan(2)
      expect(scroll.wide).toBeLessThanOrEqual(0)
      expect(await layout(page)).toEqual(before)

      if (beside) {
        await hide.click()
        await expect(log).toHaveCount(0)
        await expect(show).toBeFocused()
        expect(await layout(page)).toEqual(before)
        await show.click()
      } else {
        await page.keyboard.press('Escape')
        await expect(log).toHaveCount(0)
        await expect(open).toBeFocused()
        await open.click()
        await hide.click()
        await expect(open).toBeFocused()
      }
      expect(await layout(page)).toEqual(before)
    })
  }
}

test('hiding the history lasts, in every game', async ({ page }) => {
  await page.setViewportSize({ width: 600, height: 900 })
  await page.goto('/#/game/merge-tiles')
  await page.getByRole('button', { name: 'Hide history' }).click()
  await page.goto('/#/game/minesweeper')
  await page.reload()
  await page.getByRole('button', { name: 'Beginner' }).click()
  await expect(page.getByRole('button', { name: 'Show history' })).toBeVisible()
  await expect(page.getByRole('log')).toHaveCount(0)
})

test('the log scrolls with the arrow keys, without playing them', async ({
  page,
}) => {
  await page.setViewportSize({ width: 600, height: 600 })
  await page.goto('/#/game/merge-tiles')
  await pilots['merge-tiles'].play(page)
  const moves = page.locator('.hud').getByLabel(/^Moves: /)
  const count = await moves.getAttribute('aria-label')
  const log = page.getByRole('log')
  await log.focus()
  const end = await log.evaluate((el) => el.scrollTop)
  expect(end).toBeGreaterThan(0)
  await page.keyboard.press('ArrowUp')
  await expect.poll(() => log.evaluate((el) => el.scrollTop)).toBeLessThan(end)
  expect(await moves.getAttribute('aria-label')).toBe(count)
})
