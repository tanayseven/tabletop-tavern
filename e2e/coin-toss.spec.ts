import { expect, test } from '@playwright/test'

/**
 * The shared coin toss (src/games/shared/coin): the coin flies before the
 * result is told, the panel keeps its height throughout, and with reduced
 * motion the result is immediate.
 */

async function toToss(page: import('@playwright/test').Page) {
  await page.goto('/#/game/tic-tac-toe')
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await expect(
    page.getByRole('heading', { name: 'Call the coin' }),
  ).toBeVisible()
}

test('the result is told only once the coin has landed', async ({ page }) => {
  await toToss(page)
  const back = page.getByRole('button', { name: 'Back' })
  const before = await back.boundingBox()

  await page.getByRole('button', { name: 'Heads' }).click()
  // In the air: the call buttons stay put but can't be pressed again, and
  // there is no result yet.
  await expect(page.getByRole('button', { name: 'Heads' })).toBeDisabled()
  await expect(page.getByText(/It was/)).toHaveCount(0)

  await expect(
    page.getByText(/You called heads\. It was (heads|tails)\./),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible()
  // Nothing below the coin moved between calling and the result.
  const after = await back.boundingBox()
  expect(after!.y).toBeCloseTo(before!.y, 0)
})

test('with reduced motion the result is immediate', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await toToss(page)
  await page.getByRole('button', { name: 'Tails' }).click()
  await expect(page.getByText(/You called tails\. It was/)).toBeVisible({
    timeout: 300,
  })
})

test('the mode buttons are named by their words, not their pictures', async ({
  page,
}) => {
  await page.goto('/#/game/chess')
  await expect(
    page.getByRole('button', { name: 'Player vs Computer', exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Player vs Player', exact: true }),
  ).toBeVisible()
})
