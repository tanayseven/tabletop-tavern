import { expect, test } from '@playwright/test'

test('picks a difficulty and submits a guess in Code Breaker', async ({
  page,
}) => {
  await page.goto('/#/game/code-breaker')

  // The whole setup is the difficulty choice: no mode, toss or mark screens.
  await page.getByRole('button', { name: 'Medium', exact: true }).click()

  // Proves the lazy chunk resolved, not just that the route changed.
  const board = page.getByRole('group', { name: 'Code Breaker board' })
  await expect(board).toBeVisible()
  await expect(
    board.getByRole('group', { name: 'The code, hidden' }),
  ).toBeVisible()

  const status = page.locator('.status')
  await expect(status).toHaveText('Guess 1 of 10 — 4 slots to fill')

  // Build a guess from the palette, then finish it from the keyboard.
  const palette = page.getByRole('group', { name: 'Colours' })
  await palette.getByRole('button', { name: 'Colour 1' }).click()
  await palette.getByRole('button', { name: 'Colour 2' }).click()
  await expect(status).toHaveText('Guess 1 of 10 — 2 slots to fill')
  await page.keyboard.press('3')
  await page.keyboard.press('4')
  await expect(status).toHaveText('Guess 1 of 10 — ready to submit')

  await page.getByRole('button', { name: 'Submit' }).click()
  await expect(status).toHaveText(
    /^(Guess 2 of 10 — 4 slots to fill|Code cracked in 1 guess!)$/,
  )
  await expect(
    board.getByRole('group', { name: /^Guess 1: 1 2 3 4 — \d right place/ }),
  ).toBeVisible()

  // The game host's Menu button leaves mid-game.
  await page.getByRole('button', { name: '← Menu' }).click()
  await expect(page).toHaveURL(/#\/menu$/)
  await expect(
    page.getByRole('searchbox', { name: 'Search games' }),
  ).toBeVisible()

  // Nothing was saved: coming back starts again at the difficulty choice.
  await page.goto('/#/game/code-breaker')
  await expect(
    page.getByRole('button', { name: 'Medium', exact: true }),
  ).toBeVisible()
})

test('the Code Breaker board keeps its size as rows fill', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await page.goto('/#/game/code-breaker')
  await page.getByRole('button', { name: 'Hard', exact: true }).click()

  const board = page.getByRole('group', { name: 'Code Breaker board' })
  const before = await board.boundingBox()
  expect(before).not.toBeNull()
  expect(Math.abs(before!.width - before!.height)).toBeLessThan(1)

  for (const key of ['1', '2', '3', '4', '5', 'Enter']) {
    await page.keyboard.press(key)
  }
  await expect(page.locator('.status')).not.toHaveText(/^Guess 1 of 12/)

  const after = await board.boundingBox()
  expect(after).toEqual(before)

  // Cramped at the minimum window, but never scrolling sideways.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth,
  )
  expect(overflow).toBeLessThanOrEqual(400)
})
