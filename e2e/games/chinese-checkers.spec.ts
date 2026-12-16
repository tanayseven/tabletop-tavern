import { expect, test, type Page } from '@playwright/test'

/** A hole by its on-screen name, e.g. hole(page, 14, 1). */
function hole(page: Page, row: number, position: number) {
  return page
    .getByRole('group', { name: 'Chinese Checkers board' })
    .getByRole('button', {
      name: new RegExp(`^Row ${row}, hole ${position}:`),
    })
}

/**
 * Hot-seat setup from docs/chinese-checkers.html: mode, the coin toss (no
 * difficulty screen for hot-seat), then the colour. Whoever wins the toss, the
 * colour screen appears in hot-seat play.
 */
async function startHotSeat(page: Page) {
  await page.goto('/#/game/chinese-checkers')
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Ruby', exact: true }).click()
}

test('plays an opening move of hot-seat Chinese Checkers', async ({ page }) => {
  await startHotSeat(page)

  const board = page.getByRole('group', { name: 'Chinese Checkers board' })
  await expect(board).toBeVisible()
  await expect(board.getByRole('button')).toHaveCount(121)

  // The toss decides who moves first, so read the side off the status line and
  // move a peg from that side's home point.
  const status = page.locator('.status')
  await expect(status).toHaveText(/turn — Ruby/)
  const before = await status.textContent()
  const bottomFirst = before!.startsWith('Player 1')

  if (bottomFirst) {
    await hole(page, 14, 1).click()
    await expect(hole(page, 13, 5)).toHaveAccessibleName(/legal move/)
    await hole(page, 13, 5).click()
    await expect(hole(page, 13, 5)).toHaveAccessibleName(/Ruby peg/)
  } else {
    await hole(page, 4, 1).click()
    await expect(hole(page, 5, 5)).toHaveAccessibleName(/legal move/)
    await hole(page, 5, 5).click()
    await expect(hole(page, 5, 5)).toHaveAccessibleName(/Ruby peg/)
  }

  await expect(status).toHaveText(/turn — Jade/)
  await expect(page.locator('.note')).toHaveText(/moved row/)

  // The endgame row is reserved but out of reach until the game ends.
  await expect(page.getByRole('button', { name: 'Play Again' })).toBeHidden()
})

test('the star fits the smallest window without sideways scroll', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await startHotSeat(page)

  const box = await page
    .getByRole('group', { name: 'Chinese Checkers board' })
    .boundingBox()
  expect(box).not.toBeNull()
  // Taller than wide: 13 holes across against 17 rows of a triangular grid.
  expect(box!.width / box!.height).toBeCloseTo(0.883, 2)

  const scrollsSideways = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  )
  expect(scrollsSideways).toBe(false)
})

test('the holes keep their size and place as pegs move', async ({ page }) => {
  await startHotSeat(page)
  const board = page.getByRole('group', { name: 'Chinese Checkers board' })
  const boxes = () =>
    board.getByRole('button').evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect()
        return [r.x, r.y, r.width, r.height]
      }),
    )

  const before = await boxes()
  const status = await page.locator('.status').textContent()
  const [from, to] = status!.startsWith('Player 1')
    ? [hole(page, 14, 1), hole(page, 13, 5)]
    : [hole(page, 4, 1), hole(page, 5, 5)]

  await from.click() // markers appear
  expect(await boxes()).toEqual(before)
  await to.click() // a peg arrives, the last-move rings appear
  expect(await boxes()).toEqual(before)
})
