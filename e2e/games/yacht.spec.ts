import { expect, test } from '@playwright/test'

test('plays the opening turn of a hot-seat game of Yacht', async ({ page }) => {
  await page.goto('/#/game/yacht')

  // The setup sequence from docs/yacht.html: number of players, then who sits
  // where. With no computer seat there is no difficulty screen, and there is
  // no toss or opening roll.
  await page.getByRole('button', { name: '2 players' }).click()
  await page
    .getByRole('group', { name: 'Seat 2' })
    .getByRole('button', { name: 'Person' })
    .click()
  await page.getByRole('button', { name: 'Continue' }).click()

  // Proves the lazy chunk resolved, not just that the route changed.
  const sheet = page.getByRole('table', { name: 'Score sheet' })
  await expect(sheet).toBeVisible()
  await expect(sheet.getByRole('button')).toHaveCount(0)

  const status = page.locator('.status .prompt')
  await expect(status).toHaveText("Player 1's turn — roll the dice.")

  await page.getByRole('button', { name: /^Roll/ }).click()
  await expect(status).toHaveText(/roll 1 of 3/)
  await expect(
    page.getByRole('button', { name: /^Die 1: [1-6]$/ }),
  ).toBeVisible()

  // Every open box now offers what the dice would score; Choice always fits.
  await expect(sheet.getByRole('button')).toHaveCount(12)
  await sheet.getByRole('button', { name: /^Score Choice for/ }).click()
  await expect(status).toHaveText("Player 2's turn — roll the dice.")
  await expect(page.locator('.status .event')).toHaveText(
    /^Player 1 scored \d+ in Choice after 1 roll\.$/,
  )

  // Nobody has finished, so the endgame row keeps its space but stays hidden.
  await expect(page.getByRole('button', { name: 'Play Again' })).toBeHidden()
})

test('fits Yacht at the smallest window with four players', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await page.goto('/#/game/yacht')

  await page.getByRole('button', { name: '4 players' }).click()
  for (const seat of [2, 3, 4]) {
    await page
      .getByRole('group', { name: `Seat ${seat}` })
      .getByRole('button', { name: 'Person' })
      .click()
  }
  await page.getByRole('button', { name: 'Continue' }).click()

  // Nothing scrolls sideways.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)

  // The dice stay square and equal, and box names shorten rather than wrap.
  const dice = page.getByRole('button', { name: /^Die \d:/ })
  const first = await dice.first().boundingBox()
  const last = await dice.last().boundingBox()
  expect(Math.abs(first!.width - first!.height)).toBeLessThan(1)
  expect(Math.abs(first!.width - last!.width)).toBeLessThan(1)
  await expect(page.getByText('Little Str.')).toBeVisible()
})

test('Rolling in Yacht leaves the status unchanged until the dice settle', async ({
  page,
}) => {
  await page.goto('/#/game/yacht')
  await page.getByRole('button', { name: '2 players' }).click()
  await page
    .getByRole('group', { name: 'Seat 2' })
    .getByRole('button', { name: 'Person' })
    .click()
  await page.getByRole('button', { name: 'Continue' }).click()

  const status = page.locator('.status .prompt')
  const roll = page.getByRole('button', { name: /^Roll/ })
  const tumbling = page.locator('.dice .rolling')
  await expect(status).toHaveText("Player 1's turn — roll the dice.")

  // In the air: all five dice tumble, Roll waits, and nothing is reported.
  await roll.click()
  await expect(tumbling).toHaveCount(5)
  await expect(roll).toBeDisabled()
  await expect(status).toHaveText("Player 1's turn — roll the dice.")
  await expect(
    page.getByRole('button', { name: /^Die 1: [1-6]$/ }),
  ).toHaveCount(0)

  // Settled: the result is in, and the dice have stopped.
  await expect(status).toHaveText(/roll 1 of 3/)
  await expect(tumbling).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: /^Die 1: [1-6]$/ }),
  ).toBeVisible()
})

test('Rolling in Yacht lands at once when motion is reduced', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/#/game/yacht')
  await page.getByRole('button', { name: '2 players' }).click()
  await page
    .getByRole('group', { name: 'Seat 2' })
    .getByRole('button', { name: 'Person' })
    .click()
  await page.getByRole('button', { name: 'Continue' }).click()

  await page.getByRole('button', { name: /^Roll/ }).click()
  // Read once, without waiting: the result must already be there.
  expect(await page.locator('.status .prompt').textContent()).toMatch(
    /roll 1 of 3/,
  )
  await expect(page.locator('.dice .rolling')).toHaveCount(0)
})
