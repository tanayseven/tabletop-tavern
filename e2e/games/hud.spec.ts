import { expect, test, type Page } from '@playwright/test'

async function hotSeat(page: Page, id: string, mark: string) {
  await page.goto(`/#/game/${id}`)
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: mark, exact: true }).click()
}

const GAMES: {
  id: string
  sideFrom: number
  open: (p: Page) => Promise<void>
}[] = [
  {
    id: 'tic-tac-toe',
    sideFrom: 600,
    open: (page) => hotSeat(page, 'tic-tac-toe', 'X'),
  },
  {
    id: 'backgammon',
    sideFrom: 600,
    open: (page) => hotSeat(page, 'backgammon', 'Light'),
  },
  {
    id: 'merge-tiles',
    sideFrom: 600,
    open: async (page) => {
      await page.goto('/#/game/merge-tiles')
    },
  },
  {
    id: 'minesweeper',
    sideFrom: 600,
    open: async (page) => {
      await page.goto('/#/game/minesweeper')
      await page.getByRole('button', { name: 'Beginner' }).click()
    },
  },
  {
    id: 'solitaire',
    sideFrom: 850,
    open: async (page) => {
      await page.goto('/#/game/solitaire')
      await page.getByRole('button', { name: /^Draw 1|^Draw one/i }).click()
    },
  },
]

const SIZES = [
  { width: 400, height: 600 },
  { width: 600, height: 600 },
  { width: 600, height: 900 },
  { width: 1280, height: 900 },
]

/** Screens whose other rows are already too tall for a 600px-high window. */
const SCROLLS = new Set([
  'merge-tiles 400x600',
  'merge-tiles 600x600',
  'minesweeper 600x600',
  'solitaire 600x600',
])

for (const { id, sideFrom, open } of GAMES) {
  for (const size of SIZES) {
    test(`${id}'s stats fit at ${size.width}x${size.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(size)
      await open(page)
      const hud = page.getByRole('group', { name: 'Game stats' })
      await expect(hud).toBeVisible()

      const seen = await page.evaluate(() => {
        const box = (selector: string) =>
          document.querySelector(selector)!.getBoundingClientRect()
        const stage = document.querySelector('.stage')!
        return {
          hud: box('.hud').toJSON(),
          board: box('.board, .table').toJSON(),
          sideways: stage.scrollWidth - stage.clientWidth,
          down: stage.scrollHeight - stage.clientHeight,
          clipped: [...document.querySelectorAll('.hud .label')]
            .filter((el) => el.scrollWidth > el.clientWidth)
            .map((el) => el.textContent),
        }
      })
      if (process.env.HUD_SHOTS)
        await page.screenshot({
          path: `${process.env.HUD_SHOTS}/${id}-${size.width}x${size.height}.png`,
        })
      if (size.width >= sideFrom) {
        expect(seen.hud.left).toBeGreaterThan(seen.board.right)
        expect(Math.abs(seen.hud.top - seen.board.top)).toBeLessThan(2)
      } else {
        expect(seen.hud.bottom).toBeLessThanOrEqual(seen.board.top)
      }
      expect(seen).toMatchObject({ sideways: 0, clipped: [] })
      if (!SCROLLS.has(`${id} ${size.width}x${size.height}`))
        expect(seen.down).toBe(0)
    })
  }
}

test('the turn passes between tiles and a result never moves the board', async ({
  page,
}) => {
  await hotSeat(page, 'tic-tac-toe', 'X')
  const board = page.getByRole('grid', { name: 'Tic Tac Toe board' })
  const before = await board.boundingBox()
  const cells = board.getByRole('button')
  await expect(page.getByLabel(/\(X\): 0 won, to play/)).toBeVisible()
  await cells.nth(0).click()
  await expect(page.getByLabel(/\(O\): 0 won, to play/)).toBeVisible()
  for (const cell of [3, 1, 4, 2]) await cells.nth(cell).click()
  await expect(page.getByText('X wins!')).toBeVisible()
  await expect(page.getByLabel(/\(X\): 1 won$/)).toBeVisible()
  expect(await board.boundingBox()).toEqual(before)
})
