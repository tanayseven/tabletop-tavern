import { expect, type Page } from '@playwright/test'

import { HOT_SEAT, type Scenario } from './scenario'

async function softBreak(page: Page) {
  const status = page.locator('.status')
  await page.getByRole('button', { name: 'Shoot' }).click()
  await expect(status).toHaveText('Balls rolling…')
  await expect(status).toContainText('Not a legal break')
}

export const action: Record<string, Scenario> = {
  yacht: {
    clicks: ['1 player', 'Continue'],
    play: async (page) => {
      const roll = (left: number) =>
        page.getByRole('button', { name: `Roll (${left} left)` })
      await roll(3).click()
      await expect(roll(2)).toBeEnabled()
      await page.getByRole('button', { name: /^Die 1: \d$/ }).click()
      await roll(2).click()
      await expect(roll(1)).toBeEnabled()
      await page.getByRole('button', { name: /^Score Choice for/ }).click()
      await roll(3).click()
      await expect(roll(2)).toBeEnabled()
    },
    says: /Rolled( \d){5}.*Kept \d, rolled( \d){4}.*\d+ in Choice/,
  },
  farkle: {
    clicks: [...HOT_SEAT, 'Roll first'],
    play: async (page) => {
      const roll = page.getByRole('button', { name: 'Roll', exact: true })
      const bank = page.getByRole('button', { name: 'Bank', exact: true })
      const status = page.locator('.status')
      // Six dice rarely farkle; when they do the turn passes and the other
      // player rolls.
      for (let turn = 0; turn < 8; turn++) {
        const before = await status.textContent()
        await roll.click()
        await expect(status).not.toHaveText(before!)
        if (/Farkle/.test((await status.textContent())!)) continue
        for (let face = 1; face <= 6 && !(await bank.isEnabled()); face++) {
          const dice = page.getByRole('button', {
            name: new RegExp(`^Die \\d: ${face}\\b`),
          })
          const count = await dice.count()
          for (let i = 0; i < count; i++) await dice.nth(i).click()
          if (await bank.isEnabled()) break
          for (let i = 0; i < count; i++) await dice.nth(i).click()
        }
        await bank.click()
        break
      }
    },
    says: /Rolled( \d){6}.*Kept( \d)+ for [\d,]+, banked [\d,]+/,
  },
  'liars-dice': {
    clicks: ['4 players', 'Medium', 'Roll for first bid', 'Start'],
    play: async (page) => {
      const button = (name: RegExp) => page.getByRole('button', { name })
      const call = button(/^Liar!/)
      const bid = button(/^Bid /)
      const next = button(/^Next round/)
      const mine = call.and(page.locator(':enabled'))
      const open = bid.and(page.locator(':enabled'))
      const done = next.and(page.locator(':enabled'))
      // Call the first bid that reaches us, unless a computer calls sooner.
      await expect(async () => {
        if (await mine.isVisible()) await mine.click()
        else if (await open.isVisible()) await open.click()
        expect(await done.count()).toBe(1)
      }).toPass({ intervals: [200], timeout: 20_000 })
      await next.click()
      await expect(page.locator('.status')).not.toContainText('count is')
    },
    says: /Bid \d+ \w+.*Called Liar on \d+ \w+.*The count is \d+: the bid/,
  },
  darts: {
    clicks: [
      'Player vs Player',
      'Continue',
      'Heads',
      'Continue',
      'Throw first',
    ],
    play: async (page) => {
      const status = page.locator('.status')
      const dart = page.getByRole('button', { name: 'Throw', exact: true })
      for (const left of [2, 1]) {
        await dart.click()
        await expect(status).toContainText(`${left} dart`)
      }
      await dart.click()
      await expect(status).toContainText('this visit')
      await expect(status).toContainText('3 darts to throw')
    },
    says: /Player \d.*\w+, \w+, \w+: \d+, \d+ left/,
  },
  bowling: {
    clicks: ['Continue', 'Step by step'],
    // Roll is off the foot of the smallest window: scroll there first.
    settle: (page) =>
      page.locator('.stage').evaluate((stage) => {
        stage.scrollTop = stage.scrollHeight
      }),
    play: async (page) => {
      const status = page.locator('.status')
      for (let i = 0; i < 2; i++) {
        await page.getByRole('button', { name: 'Roll', exact: true }).click()
        await expect(status).toContainText('rolling')
        await expect(status).toContainText('Line up', { timeout: 15_000 })
      }
    },
    says: /Frame 1: (\d+ down|strike|missed|gutter ball)/,
  },
  'mini-golf': {
    clicks: ['1 player', 'Quick round', 'Tee off'],
    play: async (page) => {
      const putt = page.getByRole('button', { name: 'Putt' })
      for (let i = 0; i < 3; i++) {
        await expect(putt).toBeEnabled({ timeout: 10_000 })
        await putt.click()
      }
      await expect(putt).toBeEnabled({ timeout: 10_000 })
    },
    says: /Hole 1, Straight Lane, par 2.*(Stroke 1: |Hole in one)/,
  },
  carrom: {
    clicks: [...HOT_SEAT, 'White'],
    play: async (page) => {
      await page.getByRole('checkbox', { name: 'Instant result' }).check()
      // Too soft to reach the pack: three missed breaks pass it on.
      await page.getByRole('slider', { name: 'Power' }).fill('1')
      const strike = page.getByRole('button', { name: 'Strike' })
      for (let i = 0; i < 4; i++) await strike.click()
    },
    says: /Player \d \(White\).*Pocketed nothing: missed the pack.*the break passes to Player \d/,
  },
  '8-ball-pool': {
    clicks: [...HOT_SEAT, 'Break'],
    // A break too soft to count racks the balls again for the other player.
    // Its message is a long one, so the first is played before measuring.
    settle: async (page) => {
      await page.getByRole('slider', { name: 'Power' }).fill('1')
      await softBreak(page)
    },
    play: async (page) => {
      for (let i = 0; i < 3; i++) await softBreak(page)
    },
    says: /Player 1.*Illegal break, racked again.*Player 2.*Illegal break/,
  },
  'air-hockey': {
    clicks: [...HOT_SEAT, 'Rust'],
    // Nobody plays the serve, so it is lost to the seven-second rule.
    play: async (page) => {
      const status = page.locator('.status')
      await expect(status).toContainText('foul', { timeout: 15_000 })
      // The foul is a line longer than play in the narrowest window.
      await expect(status).toHaveText('Play!')
    },
    says: /serves first.*Player \d \((Rust|Teal)\).*Seven-second foul/,
  },
}
