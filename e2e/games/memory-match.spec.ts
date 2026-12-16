import { expect, test } from '@playwright/test'

test('turns cards in a hot-seat game of Memory Match', async ({ page }) => {
  await page.goto('/#/game/memory-match')

  // The setup sequence from docs/memory-match.html: board, mode, then the
  // coin toss. There is no mark to pick, so play starts after the toss.
  await page.getByRole('button', { name: 'Small (4×4)' }).click()
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()

  const board = page.getByRole('group', { name: 'Memory Match board' })
  const cards = board.getByRole('button')
  await expect(cards).toHaveCount(16)

  const status = page.locator('.status')
  await expect(status).toHaveText(/^Player [12]'s turn: pick a card\.$/)
  const before = await board.boundingBox()

  // The endgame row is reserved but out of reach until the game ends.
  await expect(page.getByRole('button', { name: 'Play Again' })).toBeHidden()

  await cards.nth(0).click()
  await expect(status).toHaveText(/pick a second card\.$/)
  await expect(cards.nth(0)).toHaveAttribute('aria-label', /face up$/)

  await cards.nth(1).click()
  await expect(status).not.toHaveText(/pick a second card/)

  // Turning cards never resizes the board.
  expect(await board.boundingBox()).toEqual(before)
})

test('the Large grid stays square at the smallest window, with no sideways scroll', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await page.goto('/#/game/memory-match')
  await page.getByRole('button', { name: 'Large (6×6)' }).click()
  await page.getByRole('button', { name: 'Solo' }).click()

  const box = await page
    .getByRole('group', { name: 'Memory Match board' })
    .boundingBox()
  expect(box).not.toBeNull()
  expect(Math.abs(box!.width - box!.height)).toBeLessThan(1)

  const card = await page
    .getByRole('button', { name: 'Row 1, card 1, face down' })
    .boundingBox()
  expect(card!.width).toBeGreaterThan(40)

  // The reserved end-of-game row stays inside the window.
  const endgame = await page.locator('.endgame').boundingBox()
  expect(endgame!.y + endgame!.height).toBeLessThanOrEqual(600)

  const scrolls = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  )
  expect(scrolls).toBe(false)
})
