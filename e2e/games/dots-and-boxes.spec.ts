import { expect, test, type Page } from '@playwright/test'

const BOARD = 'Dots and Boxes board'

/** A line by its two dots, whatever its state. */
function line(page: Page, name: string) {
  return page
    .getByRole('group', { name: BOARD })
    .getByRole('button', { name: new RegExp(`^Line ${name},`) })
}

/** The setup sequence from docs/dots-and-boxes.html, hot-seat, X first. */
async function startHotSeat(page: Page, size = '4×4') {
  await page.goto('/#/game/dots-and-boxes')
  // No difficulty screen for hot-seat; the board size comes before the toss.
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await page.getByRole('radio', { name: new RegExp(size) }).check()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  // Whoever won the toss, hot-seat always shows the mark screen.
  await page.getByRole('button', { name: 'X', exact: true }).click()
}

test('draws the opening lines of a hot-seat game', async ({ page }) => {
  await startHotSeat(page)

  const board = page.getByRole('group', { name: BOARD })
  await expect(board).toBeVisible()
  await expect(board.getByRole('button')).toHaveCount(40)

  const status = page.locator('.status')
  await expect(status).toHaveText(/'s turn \(X\)$/)

  await line(page, 'A1–B1').click()
  await expect(line(page, 'A1–B1')).toHaveAccessibleName(
    'Line A1–B1, drawn, last line',
  )
  await expect(status).toHaveText(/'s turn \(O\)$/)
  await expect(page.getByLabel(/\(X\): 0 boxes$/)).toBeVisible()
  await expect(page.getByLabel(/\(O\): 0 boxes, to play$/)).toBeVisible()
  await expect(page.getByLabel('Last line: A1–B1')).toBeVisible()

  // The endgame row is reserved but out of reach until the game ends.
  await expect(page.getByRole('button', { name: 'Play Again' })).toBeHidden()
})

test('the 5×5 board fits, square and steady, at the smallest window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await startHotSeat(page, '5×5')

  const board = page.getByRole('group', { name: BOARD })
  const boxSizes = async () => {
    const boxes = await board.getByRole('img').evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect()
        return [r.width, r.height]
      }),
    )
    const all = boxes.flat()
    return { min: Math.min(...all), max: Math.max(...all) }
  }

  const before = await board.boundingBox()
  expect(before).not.toBeNull()
  expect(Math.abs(before!.width - before!.height)).toBeLessThan(1)
  const empty = await boxSizes()
  expect(empty.max - empty.min).toBeLessThan(1)

  // Claim A1 and B1 with one line: lines landing, letters appearing and the
  // status changing to its longest hot-seat message must not move a track.
  for (const name of [
    'A1–B1',
    'A2–B2',
    'A1–A2',
    'B1–C1',
    'B2–C2',
    'C1–C2',
    'B1–B2',
  ]) {
    await line(page, name).click()
  }
  await expect(
    page.getByRole('img', { name: /^Box B1, claimed by/ }),
  ).toBeVisible()
  // X is whichever player won the toss.
  await expect(page.locator('.status')).toHaveText(
    /^2 boxes! Player [12] draws again \(X\)$/,
  )
  expect(await boxSizes()).toEqual(empty)
  expect(await board.boundingBox()).toEqual(before)

  const overflows = await page.evaluate(() => ({
    sideways: document.documentElement.scrollWidth > window.innerWidth,
    down: document.documentElement.scrollHeight > window.innerHeight,
  }))
  expect(overflows).toEqual({ sideways: false, down: false })
})
