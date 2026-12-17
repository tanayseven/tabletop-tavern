import { expect, test } from '@playwright/test'

/**
 * The privacy policy: in the app at #/privacy, reachable from the menu and the
 * online screen, and on the website at /privacy/ (the address Google Play is
 * given), linked from the landing page.
 */

test('the menu links to the privacy policy', async ({ page }) => {
  await page.goto('/#/menu')
  await page.getByRole('link', { name: 'Privacy policy' }).click()
  await expect(page).toHaveURL(/#\/privacy$/)
  await expect(
    page.getByRole('heading', { level: 1, name: 'Privacy policy' }),
  ).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Online play' })).toBeVisible()
  await page.getByRole('button', { name: '← Menu' }).click()
  await expect(page).toHaveURL(/#\/menu$/)
})

test('the online screen says what online play shares', async ({ page }) => {
  await page.goto('/#/online')
  await page.getByRole('link', { name: 'What online play shares' }).click()
  await expect(page).toHaveURL(/#\/privacy$/)
})

test.describe('website', () => {
  test.use({ baseURL: 'http://localhost:4174' })

  test('serves the policy at /privacy/, linked from the landing page', async ({
    page,
  }) => {
    await page.goto('/')
    await page.getByRole('link', { name: 'Privacy policy' }).click()
    await expect(page).toHaveURL(/\/privacy\/$/)
    await expect(
      page.getByRole('heading', { level: 1, name: 'Privacy policy' }),
    ).toBeVisible()
    await expect(page.getByText(/^Effective /)).toBeVisible()
    await expect(
      page.getByRole('link', { name: 'contact@tanay.tech' }),
    ).toHaveAttribute('href', 'mailto:contact@tanay.tech')
  })
})
