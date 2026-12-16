import { expect, test, type Page } from '@playwright/test'

const BOARD = 'Mancala board'

/** The setup sequence from docs/mancala.html, hot-seat. */
async function startHotSeat(page: Page) {
  await page.goto('/#/game/mancala')
  // No difficulty screen for hot-seat. The toss is random, but in hot-seat
  // play whoever wins it gets the first-or-second screen, so it always shows.
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Go first' }).click()
}

test('sows the opening move of hot-seat Mancala', async ({ page }) => {
  await startHotSeat(page)

  const board = page.getByRole('group', { name: BOARD })
  await expect(board).toBeVisible()
  await expect(board.getByRole('button')).toHaveCount(12)

  const status = page.locator('.status')
  await expect(status).toHaveText(/^Player [12]'s turn\.$/)
  const before = await status.textContent()

  // Whichever row moves first, exactly six of its pits can be played.
  const playable = board.getByRole('button', { name: /can be played$/ })
  await expect(playable).toHaveCount(6)
  // The mover's pit 1. Not simply the first playable pit: the top row is laid
  // out right to left, so if it moves first its pit 6 comes first on screen.
  await board
    .getByRole('button', { name: /pit 1, 4 seeds, can be played$/ })
    .click()

  await expect(status).not.toHaveText(before!)
  await expect(status).toHaveText(/sowed 4 seeds from pit 1/)

  // The endgame row is reserved but out of reach until the game ends.
  await expect(page.getByRole('button', { name: 'Play Again' })).toBeHidden()
})

test('every pit stays the same size, with no sideways scroll, at the smallest window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await startHotSeat(page)

  const board = page.getByRole('group', { name: BOARD })
  const sizes = async () =>
    board.getByRole('button').evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect()
        return [Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10]
      }),
    )

  const before = await board.boundingBox()
  const empty = await sizes()
  for (const [width] of empty) expect(width).toBeGreaterThanOrEqual(34)

  // Counts changing must not resize a track or move the board.
  for (let i = 0; i < 4; i++) {
    await board
      .getByRole('button', { name: /can be played$/ })
      .last()
      .click()
  }
  expect(await sizes()).toEqual(empty)
  expect(await board.boundingBox()).toEqual(before)

  const scrollsSideways = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  )
  expect(scrollsSideways).toBe(false)
})
