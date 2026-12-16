import { expect, test } from '@playwright/test'

test('plays a hand of Blackjack', async ({ page }) => {
  await page.goto('/#/game/blackjack')

  // The options screen from docs/blackjack.html: decks, then Start. There is
  // no mode, difficulty or toss -- it is one player against the dealer.
  await expect(page.getByRole('button', { name: '6 decks' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByRole('button', { name: 'Start' }).click()

  const status = page.locator('.status')
  await expect(status).toHaveText('Place your bet, then press Deal.')
  await expect(page.getByText('Chips: 1,000')).toBeVisible()

  // The end-of-session row is reserved but out of reach during play.
  await expect(page.getByRole('button', { name: 'New Game' })).toBeHidden()

  await page.getByRole('button', { name: 'Deal' }).click()
  await expect(status).not.toHaveText('Place your bet, then press Deal.')

  // The shoe is random, so the hand may already be over (a blackjack either
  // side). If it isn't, stand and let the dealer play it out.
  // Wait for one or the other: on a blackjack the play row never appears, so
  // asking the Stand button whether it is enabled would wait for it forever.
  const stand = page.getByRole('button', { name: 'Stand' })
  const settled = page.getByText(/this hand\. Place your next bet\./)
  await expect(stand.or(settled).first()).toBeVisible()
  if (await stand.isVisible()) await stand.click()
  await expect(status).toHaveText(/this hand\. Place your next bet\./, {
    timeout: 10_000,
  })
  await expect(page.getByRole('button', { name: 'Leave Table' })).toBeEnabled()
})

test('swapping between betting and playing never moves the table', async ({
  page,
}) => {
  await page.goto('/#/game/blackjack')
  await page.getByRole('button', { name: 'Start' }).click()

  const table = page.getByRole('group', { name: 'Blackjack table' })
  const before = await table.boundingBox()
  await page.getByRole('button', { name: 'Deal' }).click()
  const after = await table.boundingBox()
  expect(after).toEqual(before)
})

test('the table fits the smallest window with no scrolling', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await page.goto('/#/game/blackjack')
  await page.getByRole('button', { name: 'Start' }).click()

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
