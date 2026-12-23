import { expect, test } from '@playwright/test'

test('plays a hand of Twenty-One', async ({ page }) => {
  await page.goto('/#/game/twenty-one')

  // The options screen from docs/twenty-one.html: decks, then Start. There is
  // no mode, difficulty or toss -- it is one player against the dealer.
  await expect(page.getByRole('button', { name: '6 decks' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByRole('button', { name: 'Start' }).click()

  const status = page.locator('.status')
  const counted = page.getByLabel(/^(Won|Lost|Tied): 1$/)
  await expect(status).toHaveText('Press Deal to start.')
  await expect(page.getByLabel(/^(Won|Lost|Tied): 0$/)).toHaveCount(3)

  await page.getByRole('button', { name: 'Deal' }).click()
  await expect(status).not.toHaveText('Press Deal to start.')

  // The shoe is random, so the hand may already be over (a natural either
  // side). If it isn't, stand and let the dealer play it out.
  // Wait for one or the other: on a natural the play row never appears, so
  // asking the Stand button whether it is enabled would wait for it forever.
  const stand = page.getByRole('button', { name: 'Stand' })
  const settled = page.getByText(/Press Deal to play again\./)
  await expect(stand.or(settled).first()).toBeVisible()
  if (await stand.isVisible()) await stand.click()
  await expect(status).toHaveText(/Press Deal to play again\./, {
    timeout: 10_000,
  })
  // One hand was played and counted, whichever way it went.
  await expect(counted).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Deal' })).toBeEnabled()
})

test('an old link to the game under its former id still opens it', async ({
  page,
}) => {
  await page.goto('/#/game/blackjack')
  await expect(page.getByRole('button', { name: 'Start' })).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'How many decks in the shoe?' }),
  ).toBeVisible()
})

test('swapping between dealing and playing never moves the cards', async ({
  page,
}) => {
  await page.goto('/#/game/twenty-one')
  await page.getByRole('button', { name: 'Start' }).click()

  const felt = page.getByRole('group', { name: 'Cards in play' })
  const before = await felt.boundingBox()
  await page.getByRole('button', { name: 'Deal' }).click()
  const after = await felt.boundingBox()
  expect(after).toEqual(before)
})

test('the game fits the smallest window with no scrolling', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await page.goto('/#/game/twenty-one')
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByRole('button', { name: 'Deal' }).click()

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
