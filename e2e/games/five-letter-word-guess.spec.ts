import { expect, test } from '@playwright/test'

test('picks the rules and plays a guess in Five-Letter Word Guess', async ({
  page,
}) => {
  await page.goto('/#/game/five-letter-word-guess')

  // The whole setup is the rules choice: no mode, toss or mark screens.
  await page.getByRole('button', { name: 'Standard', exact: true }).click()

  // Proves the lazy chunk resolved, not just that the route changed.
  const grid = page.getByRole('group', { name: 'Guesses' })
  await expect(grid).toBeVisible()
  await expect(grid.getByRole('img')).toHaveCount(30)

  const status = page.locator('.status')
  await expect(status).toHaveText('Guess 1 of 6. Type a five-letter word.')

  // The endgame row is reserved but out of reach until the puzzle ends.
  await expect(page.getByRole('button', { name: 'Play Again' })).toBeHidden()

  // A refused guess costs nothing.
  await page.keyboard.type('pla')
  await page.keyboard.press('Enter')
  await expect(status).toHaveText('Not enough letters. Still guess 1 of 6.')

  // Finish the word on the on-screen keys, then submit from the physical
  // keyboard: clicking a key must not leave focus on it.
  const keyboard = page.getByRole('group', { name: 'Keyboard' })
  await keyboard.getByRole('button', { name: 'N', exact: true }).click()
  await keyboard.getByRole('button', { name: 'T', exact: true }).click()
  await page.keyboard.press('Enter')

  await expect(status).toHaveText(/^(PLANT: .* Guess 2 of 6\.|Solved in 1)/)
  await expect(
    grid.getByRole('img', { name: /^Row 1, letter 1: P, / }),
  ).not.toHaveAccessibleName(/not yet checked/)

  // The game host's Menu button leaves mid-puzzle without revealing anything,
  // and coming back starts again at the rules choice.
  await page.getByRole('button', { name: '← Menu' }).click()
  await expect(page).toHaveURL(/#\/menu$/)
  await expect(
    page.getByRole('searchbox', { name: 'Search games' }),
  ).toBeVisible()
  await page.goto('/#/game/five-letter-word-guess')
  await expect(
    page.getByRole('button', { name: 'Standard', exact: true }),
  ).toBeVisible()
})

test('the grid and keyboard fit the smallest window, with square tiles', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await page.goto('/#/game/five-letter-word-guess')
  await page.getByRole('button', { name: 'Standard', exact: true }).click()

  const grid = page.getByRole('group', { name: 'Guesses' })
  const first = grid.getByRole('img').first()
  const before = await first.boundingBox()
  expect(before).not.toBeNull()
  expect(Math.abs(before!.width - before!.height)).toBeLessThan(1.5)

  // Rows do not change size when letters are typed or marked.
  await page.keyboard.type('plant')
  await page.keyboard.press('Enter')
  const after = await first.boundingBox()
  expect(after).toEqual(before)

  const scrolls = await page.evaluate(() => {
    const stage = document.querySelector('.stage')!
    return (
      document.documentElement.scrollWidth > window.innerWidth ||
      stage.scrollHeight > stage.clientHeight ||
      stage.scrollWidth > stage.clientWidth
    )
  })
  expect(scrolls).toBe(false)
})
