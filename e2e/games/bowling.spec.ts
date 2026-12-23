import { expect, test, type Page } from '@playwright/test'

/** A solo game for one person, through the setup to the lane. */
async function startSolo(page: Page) {
  await page.goto('/#/game/bowling')

  // The setup sequence from docs/bowling.html: bowlers (one person by
  // default), no difficulty screen without a computer, then the aiming style.
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Step by step' }).click()
}

test('rolls a ball in a solo game of Bowling', async ({ page }) => {
  await startSolo(page)

  const lane = page.getByRole('img', { name: 'Bowling lane' })
  await expect(lane).toBeVisible()

  const status = page.locator('.status')
  await expect(status).toHaveText(
    'Bowler 1: frame 1, ball 1. Line up, aim, then Roll.',
  )

  await page.getByRole('button', { name: 'Move right' }).click()
  await page.getByRole('button', { name: 'Aim left' }).click()
  await expect(
    page.getByText('Start: 1 board right · Aim: 0.5° left'),
  ).toBeVisible()

  // Hard against the left edge, angled further left: a gutter ball whatever
  // the release wobble does.
  for (let i = 0; i < 16; i++) {
    await page.getByRole('button', { name: 'Move left' }).click()
  }
  for (let i = 0; i < 11; i++) {
    await page.getByRole('button', { name: 'Aim left' }).click()
  }
  await page.getByRole('button', { name: 'Roll' }).click()

  await expect(status).toHaveText('Bowler 1: Gutter ball. No pins.')
  await expect(page.getByRole('group', { name: 'Frame 1: -' })).toBeVisible()
  await expect(status).toHaveText(/frame 1, ball 2/)

  // The endgame row is reserved but out of reach until the game ends.
  await expect(page.getByRole('button', { name: 'Play Again' })).toBeHidden()
})

test('the lane stays square at the smallest window', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await startSolo(page)

  const box = await page
    .getByRole('img', { name: 'Bowling lane' })
    .boundingBox()
  expect(box).not.toBeNull()
  expect(Math.abs(box!.width - box!.height)).toBeLessThan(1)

  const scrollsSideways = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  )
  expect(scrollsSideways).toBe(false)
})

test('keys pressed in the History log never play', async ({ page }) => {
  await page.setViewportSize({ width: 600, height: 900 })
  await startSolo(page)
  const resting = page.getByText('Start: centre · Aim: straight')
  await expect(resting).toBeVisible()

  await page.getByRole('log').focus()
  for (const key of ['ArrowRight', 'x', ' ', 'Enter']) {
    await page.keyboard.press(key)
  }
  await expect(resting).toBeVisible()
  await expect(page.locator('.status')).toHaveText(/Line up, aim, then Roll/)

  // The same keys do play from outside it.
  await page.getByRole('log').blur()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByText(/^Start: 1 board right/)).toBeVisible()
})
