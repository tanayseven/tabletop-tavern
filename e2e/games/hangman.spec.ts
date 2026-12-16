import { expect, test } from '@playwright/test'

test('plays a hot-seat round of Hangman', async ({ page }) => {
  await page.goto('/#/game/hangman')

  // The setup sequence from docs/hangman.html for two players: mode, the coin
  // toss, the toss winner's choice of side, the word entry, then the hand-over.
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Set the first word' }).click()

  await page.getByLabel('Secret word').fill('banana')
  await page.getByLabel('Category').selectOption('Food and drink')
  await page.getByRole('button', { name: 'Set Word' }).click()
  await expect(page.getByText(/banana/i)).toHaveCount(0)
  await page.getByRole('button', { name: 'Ready' }).click()

  const status = page.locator('.status')
  await expect(status).toHaveText(/guess a letter — 6 wrong guesses left/)

  // The endgame row is reserved but out of reach until the round ends.
  await expect(page.getByRole('button', { name: 'Play Again' })).toBeHidden()

  // A wrong letter from the physical keyboard, then a right one on screen.
  await page.keyboard.press('e')
  await expect(status).toHaveText(/5 wrong guesses left/)
  await page.getByRole('button', { name: 'A', exact: true }).click()
  await expect(
    page.getByRole('img', {
      name: 'Word, 6 letters: blank, A, blank, A, blank, A',
    }),
  ).toBeVisible()

  await page.keyboard.type('bn')
  await expect(status).toHaveText(/solved it! The word was BANANA/)
  await expect(page.getByRole('button', { name: 'Play Again' })).toBeVisible()
})

test('fits the game screen at the smallest window without scrolling', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await page.goto('/#/game/hangman')
  await page.getByRole('button', { name: 'Player vs Computer' }).click()
  await page.getByRole('button', { name: 'Very Easy' }).click()

  await expect(page.getByRole('group', { name: 'Letters' })).toBeVisible()
  const scrolls = () =>
    page.evaluate(() => {
      const stage = document.querySelector('.stage')!
      return (
        document.documentElement.scrollWidth > window.innerWidth ||
        stage.scrollHeight > stage.clientHeight
      )
    })
  expect(await scrolls()).toBe(false)

  // The end-of-round buttons sit side by side in their reserved row, so
  // ending the round moves nothing and still needs no scrolling.
  const keys = page.getByRole('group', { name: 'Letters' })
  const before = await keys.boundingBox()
  await page.keyboard.type('abcdefghijklmnopqrstuvwxyz')
  const again = page.getByRole('button', { name: 'Play Again' })
  const menu = page.getByRole('button', { name: 'Back to Menu' })
  await expect(again).toBeVisible()
  expect(await keys.boundingBox()).toEqual(before)
  expect((await again.boundingBox())!.y).toBe((await menu.boundingBox())!.y)
  expect(await scrolls()).toBe(false)
})
