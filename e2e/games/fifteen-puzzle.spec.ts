import { expect, test, type Page } from '@playwright/test'

/** Walks the one pre-game screen -- the difficulty -- onto the board. */
async function start(page: Page, level: 'Easy' | 'Medium' | 'Hard') {
  await page.goto('/#/game/fifteen-puzzle')
  await page.getByRole('button', { name: level }).click()
  const board = page.getByRole('group', { name: /Fifteen Puzzle board/ })
  await expect(board).toBeVisible()
  return board
}

test('slides a tile and counts the move', async ({ page }) => {
  const board = await start(page, 'Easy')
  const cells = board.getByRole('button')
  await expect(cells).toHaveCount(16)

  const status = page.locator('.status')
  await expect(status).toHaveText('Easy · Moves: 0')

  // The deal is random, but some tile always sits beside the space; its label
  // says so.
  await board
    .getByRole('button', { name: /can slide/ })
    .first()
    .click()
  await expect(status).toHaveText(/^Easy · Moves: [1-3]$/)

  // An arrow key moves a tile too, from anywhere on the board.
  const before = await status.textContent()
  for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) {
    await page.keyboard.press(key)
    if ((await status.textContent()) !== before) break
  }
  await expect(status).not.toHaveText(before ?? '')
})

test('stays square at the minimum window', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 600 })
  const board = await start(page, 'Hard')
  const cells = board.getByRole('button')

  const sizes = await cells.evaluateAll((elements) =>
    elements.map((element) => {
      const box = element.getBoundingClientRect()
      return [Math.round(box.width), Math.round(box.height)]
    }),
  )
  const [width, height] = sizes[0]
  expect(width).toBe(height)
  for (const size of sizes) expect(size).toEqual([width, height])

  // The end-of-puzzle row is reserved below the board but not shown.
  await expect(
    page.getByRole('button', { name: 'New Puzzle', includeHidden: true }),
  ).toBeHidden()
})
