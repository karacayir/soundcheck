import { expect, test, type Page } from './fixtures'

/** Scrolls until the middle of feature `i` is `share` of the way down the screen. */
async function bring(page: Page, i: number, share: number) {
  await page.locator(`[data-at="${i}"]`).evaluate((item, share) => {
    const box = item.getBoundingClientRect()
    window.scrollBy(0, box.top + box.height / 2 - window.innerHeight * share)
  }, share)
}

test('the front door shows nobody, and only lets people in', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText(/Invite only/)).toBeVisible()
  await expect(page.getByText(/Funky Monkey|February/)).toHaveCount(0)
  await page.getByRole('link', { name: 'Sign in' }).last().click()
  await expect(page).toHaveURL(/\/account$/)

  // Neither do the pages behind it.
  for (const path of ['/discover', '/people/doga-simsek', '/bands']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('For members.')
  }
})

test.describe('built for the gig', () => {
  test.use({ viewport: { width: 1060, height: 697 } })

  test('a feature takes over near the middle of the screen, not as it appears', async ({ page }) => {
    await page.goto('/')
    const active = page.locator('[data-active="true"]')

    await bring(page, 1, 0.5)
    await expect(active).toHaveAttribute('data-at', '1')
    // Where it used to fire: the next one is on screen but still low down.
    await bring(page, 2, 0.83)
    await expect(active).toHaveAttribute('data-at', '1')
    await bring(page, 2, 0.55)
    await expect(active).toHaveAttribute('data-at', '2')
  })

  test('the picture leaves level with the last feature, not below it', async ({ page }) => {
    await page.goto('/')
    const last = page.locator('[data-at]').last()
    const picture = page.locator('div:has(+ ol > [data-at]) canvas')
    const middle = async (of: typeof last) => {
      const box = (await of.boundingBox())!
      return box.y + box.height / 2
    }

    // Well past the point where the picture stops being pinned.
    await bring(page, 5, 0.15)
    await expect(last).toHaveAttribute('data-active', 'true')
    expect(await middle(last)).toBeLessThan(200)
    expect(Math.abs((await middle(picture)) - (await middle(last)))).toBeLessThan(4)
  })

  test('pointing at a feature shows it, and scrolling takes over again', async ({ page }) => {
    await page.goto('/')
    const active = page.locator('[data-active="true"]')
    await bring(page, 1, 0.5)
    await expect(active).toHaveAttribute('data-at', '1')

    await page.locator('[data-at="2"] h3').hover()
    await expect(active).toHaveAttribute('data-at', '2')

    // The mouse rests where it is while the page moves underneath it.
    await page.mouse.wheel(0, 30)
    await expect(active).toHaveAttribute('data-at', '1')
  })
})
