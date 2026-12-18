import { expect, test, type Page } from '@playwright/test'

function board(page: Page) {
  return page.getByRole('group', { name: 'Backgammon board' })
}

/** Into hot-seat play with Light, whoever wins the toss. */
async function startHotSeat(page: Page) {
  await page.goto('/#/game/backgammon')
  // The setup sequence from docs/backgammon.html: mode, the coin toss (no
  // difficulty screen for hot-seat), then the side choice, which appears in
  // hot-seat play whoever wins the toss.
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(
    page.getByText('Who moves first is decided by the opening roll.'),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Light', exact: true }).click()
}

test('plays the first move of hot-seat Backgammon', async ({ page }) => {
  await startHotSeat(page)

  await expect(board(page).getByRole('button')).toHaveCount(28)
  const status = page.locator('.status')
  await expect(status).toHaveText(/Press "Opening roll"/)

  // The dice are random, so roll until the opening isn't a tie.
  const opening = page.getByRole('button', { name: 'Opening roll' })
  while (await opening.isVisible()) {
    await opening.click()
    // The dice tumble before the result is in; wait for them to land.
    await expect(page.getByRole('img', { name: 'rolling' })).toHaveCount(0)
  }
  await expect(status).toHaveText(/starts, playing \d-\d/)

  // Whoever starts, some checker of theirs has a marked destination: pick
  // points until one offers a move, then take it.
  const before = await status.textContent()
  const points = board(page).getByRole('button', { name: /^Point / })
  for (let i = 0; i < 24; i++) {
    await points.nth(i).click()
    const target = board(page).getByRole('button', { name: /move here with/ })
    if ((await target.count()) > 0) {
      await target.first().click()
      break
    }
  }
  await expect(page.getByLabel(/^\d, used$/).first()).toBeVisible()

  // The second die finishes the turn; the status then hands over the roll.
  for (let i = 0; i < 24 && (await status.textContent()) === before; i++) {
    await points.nth(i).click()
    const target = board(page).getByRole('button', { name: /move here with/ })
    if ((await target.count()) > 0) await target.first().click()
  }
  await expect(status).toHaveText(/played .*to roll\./)

  // The endgame row is reserved but out of reach until the game ends.
  await expect(page.getByRole('button', { name: 'Play Again' })).toBeHidden()
})

test('the whole screen fits the smallest window without scrolling', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await startHotSeat(page)

  const box = await board(page).boundingBox()
  expect(box).not.toBeNull()
  expect(Math.abs(box!.width - box!.height)).toBeLessThan(1)

  // The doc leaves under 100px to spare at this size: the status, the board,
  // the dice row, the pips line and the reserved end-of-game row must all fit
  // in the stage without it scrolling either way.
  const overflow = await page.evaluate(() => {
    const stage = document.querySelector('.stage') as HTMLElement
    return {
      sideways: document.documentElement.scrollWidth > window.innerWidth,
      down: stage.scrollHeight > stage.clientHeight,
    }
  })
  expect(overflow).toEqual({ sideways: false, down: false })
})
