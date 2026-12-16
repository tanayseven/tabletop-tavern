import { expect, test, type Page } from '@playwright/test'

/**
 * Walks the setup screens into a hot-seat game. The toss is random, but
 * whoever wins it is shown the side screen in hot-seat play, so picking Sente
 * always works; only which player ends up with Sente varies.
 */
async function startHotSeat(page: Page) {
  await page.goto('/#/game/shogi')
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText(/Sente moves first/)).toBeVisible()
  await page.getByRole('button', { name: 'Sente', exact: true }).click()

  // Proves the lazy chunk resolved, not just that the route changed.
  const board = page.getByRole('group', { name: 'Shogi board' })
  await expect(board).toBeVisible()
  return board
}

function square(board: ReturnType<Page['getByRole']>, name: string) {
  return board.getByRole('button', { name: new RegExp(`^${name},`) })
}

test('plays a hot-seat move of Shogi', async ({ page }) => {
  const board = await startHotSeat(page)
  const status = page.locator('.status .headline')

  await expect(board.getByRole('button')).toHaveCount(81)
  await expect(status).toHaveText(/\(Sente\) to move$/)

  await square(board, '7g').click()
  // The legal destinations are marked on the board, not on hover.
  await expect(square(board, '7f')).toHaveAccessibleName(/legal move/)
  await square(board, '7f').click()

  await expect(status).toHaveText(/\(Gote\) to move$/)
  await expect(square(board, '7f')).toHaveAccessibleName('7f, Sente pawn')
})

test('the squares keep their size as pieces move and marks appear', async ({
  page,
}) => {
  const board = await startHotSeat(page)
  const squares = board.getByRole('button')

  const sizes = async () => {
    const boxes = await squares.evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect()
        return [r.width, r.height]
      }),
    )
    const all = boxes.flat()
    return { min: Math.min(...all), max: Math.max(...all) }
  }

  const before = await sizes()
  expect(before.max - before.min).toBeLessThan(1)

  await square(board, '7g').click() // marks appear
  const selecting = await sizes()
  expect(selecting.max - selecting.min).toBeLessThan(1)

  await square(board, '7f').click() // a piece arrives
  const after = await sizes()
  expect(after.max - after.min).toBeLessThan(1)
  expect(Math.abs(after.max - before.max)).toBeLessThan(1)
})

test('the board does not move when a hand gains its first piece', async ({
  page,
}) => {
  const board = await startHotSeat(page)
  const top = async () => (await board.boundingBox())!.y

  const before = await top()
  for (const [from, to] of [
    ['7g', '7f'],
    ['3c', '3d'],
    ['8h', '2b'],
  ]) {
    await square(board, from).click()
    await square(board, to).click()
  }
  await page.getByRole('button', { name: 'Promote', exact: true }).click()
  await expect(
    page.getByRole('button', { name: "Sente's bishops in hand: 1" }),
  ).toBeVisible()
  expect(Math.abs((await top()) - before)).toBeLessThan(1)
})

test('fits the minimum window without scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 600 })
  const board = await startHotSeat(page)

  const box = (await board.boundingBox())!
  expect(Math.abs(box.width - box.height)).toBeLessThan(1)

  const overflow = await page.evaluate(() => ({
    x: document.documentElement.scrollWidth - window.innerWidth,
    y: document.documentElement.scrollHeight - window.innerHeight,
  }))
  expect(overflow.x).toBeLessThanOrEqual(0)
  expect(overflow.y).toBeLessThanOrEqual(0)

  // The reserved end-of-game row is inside the window too.
  const row = (await page.locator('.endgame').boundingBox())!
  expect(row.y + row.height).toBeLessThanOrEqual(600)
})
