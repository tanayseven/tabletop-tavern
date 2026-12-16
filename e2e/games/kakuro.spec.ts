import { expect, test } from '@playwright/test'

test('picks a difficulty and enters a digit in Kakuro', async ({ page }) => {
  await page.goto('/#/game/kakuro')

  // The whole setup is the difficulty choice: no mode, toss or mark screens.
  await page.getByRole('button', { name: 'Easy', exact: true }).click()

  // Proves the lazy chunk resolved, not just that the route changed.
  const board = page.getByRole('group', { name: 'Kakuro board' })
  await expect(board).toBeVisible()
  await expect(board.locator('.square')).toHaveCount(36)

  const status = page.locator('.status')
  await expect(status).toHaveText(/^\d+ squares left$/)
  const before = Number((await status.textContent())?.match(/\d+/)?.[0])

  // Select the first white square and place a digit from the number pad.
  const empty = board.getByRole('button', { name: /: empty\./ }).first()
  const label = (await empty.getAttribute('aria-label')) ?? ''
  await empty.click()
  await page
    .getByRole('group', { name: 'Number pad' })
    .getByRole('button', { name: '5', exact: true })
    .click()

  await expect(status).toHaveText(new RegExp(`^${before - 1} squares? left`))
  const where = label.split(':')[0]
  await expect(
    board.getByRole('button', { name: new RegExp(`^${where}: 5[,.]`) }),
  ).toBeVisible()

  // Erasing it brings the count back.
  await page.keyboard.press('Backspace')
  await expect(status).toHaveText(`${before} squares left`)

  // The game host's Menu button leaves mid-puzzle.
  await page.getByRole('button', { name: '← Menu' }).click()
  await expect(page).toHaveURL(/#\/menu$/)
  // Wait for the menu itself, not just the URL: changing the hash again
  // before the menu renders never unmounts the game, which isn't leaving.
  await expect(
    page.getByRole('searchbox', { name: 'Search games' }),
  ).toBeVisible()

  // Nothing was saved: coming back starts again at the difficulty choice.
  await page.goto('/#/game/kakuro')
  await expect(
    page.getByRole('button', { name: 'Easy', exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('group', { name: 'Kakuro board' })).toHaveCount(0)
})

test('the Kakuro squares keep their size as digits are placed', async ({
  page,
}) => {
  await page.goto('/#/game/kakuro')
  await page.getByRole('button', { name: 'Medium', exact: true }).click()
  const board = page.getByRole('group', { name: 'Kakuro board' })
  const squares = board.locator('.square')

  const sizes = async () => {
    const boxes = await squares.evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect()),
    )
    const widths = boxes.map((b) => b.width)
    const heights = boxes.map((b) => b.height)
    return {
      spread: Math.max(
        Math.max(...widths) - Math.min(...widths),
        Math.max(...heights) - Math.min(...heights),
      ),
      height: Math.max(...heights),
    }
  }

  const empty = await sizes()
  expect(empty.spread).toBeLessThan(1)

  // A digit, then a repeat in the same run, which marks squares and clues.
  await board
    .getByRole('button', { name: /: empty\./ })
    .first()
    .click()
  await page.keyboard.press('9')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('9')

  const after = await sizes()
  expect(after.spread).toBeLessThan(1)
  expect(Math.abs(after.height - empty.height)).toBeLessThan(1)
})

test('keeps the Hard Kakuro board square at the smallest window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await page.goto('/#/game/kakuro')
  await page.getByRole('button', { name: 'Hard', exact: true }).click()

  const board = page.getByRole('group', { name: 'Kakuro board' })
  const box = await board.boundingBox()
  expect(box).not.toBeNull()
  expect(Math.abs(box!.width - box!.height)).toBeLessThan(1)

  // No sideways scroll.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)

  // Every total fits inside its clue square.
  const spill = await board.locator('.clue').evaluateAll((clues) =>
    clues.some((clue) => {
      const outer = clue.getBoundingClientRect()
      return [...clue.querySelectorAll('.total')].some((t) => {
        const r = t.getBoundingClientRect()
        return (
          r.left < outer.left - 0.5 ||
          r.right > outer.right + 0.5 ||
          r.top < outer.top - 0.5 ||
          r.bottom > outer.bottom + 0.5
        )
      })
    }),
  )
  expect(spill).toBe(false)
})

test('the Kakuro board stays put when the status line grows', async ({
  page,
}) => {
  // The narrowest window, where a status mentioning problems wraps to two
  // lines; the space is reserved, so the board must not move when it does.
  await page.setViewportSize({ width: 400, height: 600 })
  await page.goto('/#/game/kakuro')
  await page.getByRole('button', { name: 'Hard', exact: true }).click()
  const board = page.getByRole('group', { name: 'Kakuro board' })
  await expect(board).toBeVisible()
  const before = (await board.boundingBox())!

  // Two nines in the first across run: a repeat, and a total gone over.
  await board
    .getByRole('button', { name: /: empty\./ })
    .first()
    .click()
  await page.keyboard.press('9')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('9')
  await expect(page.locator('.status')).toHaveText(
    /repeats in a run and a total does not add up/,
  )
  const after = (await board.boundingBox())!
  expect(Math.abs(after.y - before.y)).toBeLessThan(1)
})
