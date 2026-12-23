import { expect, test } from '@playwright/test'

/**
 * A smoke test of TriPeaks through the real build: choose the options, deal,
 * turn a stock card and see the status line follow. The rules themselves are
 * covered by the unit tests; this only proves the chunk loads, the clicks are
 * wired and the table fits the smallest window.
 */

async function deal(page: import('@playwright/test').Page, number: string) {
  await page.goto('/#/game/tripeaks-solitaire')
  // The only setup step: the options. There is no mode, toss or mark.
  await page.getByRole('radio', { name: 'King and Ace connect' }).check()
  const input = page.getByRole('textbox', { name: 'Deal number' })
  await input.fill(number)
  await page.getByRole('button', { name: 'Deal' }).click()
  const table = page.getByRole('group', { name: 'TriPeaks table' })
  await expect(table).toBeVisible()
  return table
}

test('deals and plays a turn of TriPeaks', async ({ page }) => {
  const table = await deal(page, '42')
  for (const tile of ['Score: 0', 'Run: 0', 'Peaks: 0 of 3'])
    await expect(page.getByLabel(tile, { exact: true })).toBeVisible()
  await expect(page.getByText('Deal 42')).toBeVisible()

  const status = page.locator('.status')
  await expect(status).toHaveText(/^Pile: /)

  // Turning the stock always works on a fresh deal, whatever the shuffle.
  await table.getByRole('button', { name: /^Stock, 23 cards/ }).click()
  await expect(status).toHaveText(/^Turned the .* from the stock/)
  await expect(
    table.getByRole('button', { name: /^Stock, 22 cards/ }),
  ).toBeVisible()

  // The end-of-game row keeps its space but stays out of reach.
  await expect(page.getByRole('button', { name: 'Deal Again' })).toBeHidden()

  // New Deal abandons the game for the next number.
  await page.getByRole('button', { name: 'New Deal' }).click()
  await expect(page.getByText(/^Deal 43$/)).toBeVisible()
})

test('the TriPeaks table fits the smallest supported window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  const table = await deal(page, '1')

  // Ten face-up cards in the bottom row, each about 36px wide or more.
  const cards = table.locator('.tableau button')
  await expect(cards).toHaveCount(10)
  const boxes = await cards.evaluateAll((els) =>
    els.map((el) => el.getBoundingClientRect()),
  )
  for (const box of boxes) {
    expect(box.width).toBeGreaterThanOrEqual(33)
    expect(Math.abs(box.width - boxes[0].width)).toBeLessThan(1)
    expect(Math.abs(box.height - boxes[0].height)).toBeLessThan(1)
  }

  // Nothing scrolls sideways.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)

  // Playing a card never moves or resizes the cards that remain. Deal 1
  // always opens on the 6 of hearts with the 7 of clubs bottom left (a unit
  // test pins that), so the 7 is a known move.
  const boxesByName = async () =>
    Object.fromEntries(
      await cards.evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect()
          return [el.getAttribute('aria-label'), [r.x, r.y, r.width, r.height]]
        }),
      ),
    ) as Record<string, number[]>
  const before = await boxesByName()
  await table.getByRole('button', { name: '7 of clubs', exact: true }).click()
  await expect(page.locator('.status')).toHaveText(/^Played the 7 of clubs/)
  await expect(cards).toHaveCount(9)
  const after = await boxesByName()
  for (const [card, box] of Object.entries(after)) {
    expect(box).toEqual(before[card])
  }
})
