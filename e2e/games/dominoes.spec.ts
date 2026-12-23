import { expect, test } from '@playwright/test'

test('leads a tile in hot-seat Dominoes', async ({ page }) => {
  await page.goto('/#/game/dominoes')

  // The setup sequence from docs/dominoes.html: the game, the mode, the coin
  // toss (no difficulty screen for hot-seat), then who leads. In hot-seat play
  // the lead screen appears whoever wins the toss.
  await page.getByRole('button', { name: 'Block' }).click()
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Lead the first hand' }).click()

  const status = page.locator('.status')
  await expect(status).toHaveText(/^Pass the device to Player [12]\.$/)
  const leader = (await status.textContent())!.match(/Player [12]/)![0]
  const follower = leader === 'Player 1' ? 'Player 2' : 'Player 1'

  // Proves the lazy chunk resolved, not just that the route changed.
  await expect(
    page.getByRole('group', { name: 'Line of play, empty' }),
  ).toBeVisible()

  await page.getByRole('button', { name: `Show ${leader}'s tiles` }).click()
  await expect(status).toHaveText(`${leader}'s turn: lead any tile.`)

  const hand = page.getByRole('group', { name: `${leader}'s tiles` })
  await expect(hand.getByRole('button')).toHaveCount(7)
  await hand.getByRole('button').first().click()

  // The lead is on the table and the device passes to the other player.
  await expect(
    page.getByRole('group', { name: /^Line of play, 1 tile:/ }),
  ).toBeVisible()
  await expect(status).toHaveText(`Pass the device to ${follower}.`)

  // The end-of-hand row is reserved but out of reach until the hand ends.
  await expect(page.getByRole('button', { name: 'Next Hand' })).toBeHidden()
})

test('the table keeps its size as tiles are played', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await page.goto('/#/game/dominoes')
  await page.getByRole('button', { name: 'Block' }).click()
  await page.getByRole('button', { name: 'Player vs Computer' }).click()
  await page.getByRole('button', { name: /^Very Easy/ }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  const lead = page.getByRole('button', { name: 'Lead the first hand' })
  if (await lead.isVisible()) await lead.click()

  const table = page.getByRole('group', { name: /^Line of play/ })
  await expect(table).toBeVisible()
  const before = (await table.boundingBox())!

  // Wait for the human's turn, then play the first playable tile.
  const playable = page
    .getByRole('group', { name: 'Your tiles' })
    .getByRole('button', { name: /, playable$/ })
  // Dealt at random, so it can take a few draws before anything fits.
  const draw = page.getByRole('button', { name: 'Draw', exact: true })
  await expect(async () => {
    if ((await playable.count()) === 0) await draw.click({ timeout: 200 })
    await expect(playable.first()).toBeVisible({ timeout: 200 })
  }).toPass({ timeout: 10_000 })
  await playable.first().click()
  // After a double lead every tile that fits goes on both ends, and asks.
  const end = page.getByRole('button', { name: /play the selected/ })
  if ((await end.count()) > 0) await end.first().click()
  await expect(page.locator('.log')).toHaveText(/^You (led|played) /)

  const after = (await table.boundingBox())!
  expect(Math.abs(after.width - before.width)).toBeLessThan(1)
  expect(Math.abs(after.height - before.height)).toBeLessThan(1)
  expect(Math.abs(after.y - before.y)).toBeLessThan(1)

  // The doc requires the whole Play screen to fit 400x600 without scrolling.
  const scrolls = await page.evaluate(() => {
    const stage = document.querySelector('.stage')!
    return {
      sideways: document.documentElement.scrollWidth > window.innerWidth,
      down: stage.scrollHeight > stage.clientHeight,
    }
  })
  expect(scrolls).toEqual({ sideways: false, down: false })
})
