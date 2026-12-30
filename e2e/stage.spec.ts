import { expect, test, type Page } from './fixtures'

/**
 * The two claims that actually matter at a venue: it keeps working when the
 * wifi dies, and the click really runs.
 */

test('works with the network switched off', async ({ page, context }) => {
  await page.goto('/bands/funky-monkey/february')
  await page.waitForFunction(
    async () => {
      const reg = await navigator.serviceWorker?.ready
      return Boolean(reg?.active) && navigator.serviceWorker.controller !== null
    },
    null,
    { timeout: 30_000 },
  )
  // Give the precache a moment to settle before pulling the plug.
  await page.waitForTimeout(1500)

  await context.setOffline(true)

  await page.goto('/bands/funky-monkey/february/bad-romance')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bad Romance')
  // The band is on the phone too.
  expect(await page.evaluate(async () => (await fetch('/samples/drums-rock.mp3')).ok)).toBe(true)

  await page.goto('/bands/funky-monkey/february')
  await expect(page.getByText('SHORT BREAK')).toBeVisible()

  await context.setOffline(false)
})

test('the click advances through the bar', async ({ page }) => {
  await page.goto('/bands/funky-monkey/february/bad-romance')
  await page.getByRole('button', { name: 'Play' }).click()

  // Bad Romance is 119 BPM, so a bar is a little over two seconds.
  await expect(page.getByText(/count in|bar \d+\//)).toBeVisible({ timeout: 5000 })
  await expect(page.getByText(/bar \d+\/\d+/)).toBeVisible({ timeout: 10_000 })

  const first = await page.getByText(/bar \d+\/\d+/).innerText()
  await page.waitForTimeout(2600)
  const second = await page.getByText(/bar \d+\/\d+/).innerText()
  expect(second).not.toBe(first)

  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(page.getByText(/bar \d+\/\d+/)).toBeHidden()
})

test('everybody has their own mix, with everything on to begin with', async ({ page }) => {
  // What the app kept when the band was off by default.
  await page.addInitScript(() =>
    localStorage.setItem('soundcheck:mixer:v1', JSON.stringify({ levels: { click: 1, drums: 0, bass: 0, keys: 0 }, volume: 0.1 })),
  )
  await page.goto('/bands/funky-monkey/february/bad-romance')
  await page.getByRole('button', { name: 'Sound' }).click()
  const names = ['Master', 'Click', 'Drums', 'Bass', 'Guitar', 'Keys']
  await expect(page.getByRole('slider')).toHaveCount(names.length)
  for (const name of names) {
    await expect(page.getByRole('slider', { name: `${name} level` })).toHaveAttribute('aria-valuenow', '75')
    await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true')
  }

  await page.getByRole('button', { name: 'Guitar', exact: true }).click()
  const bass = page.getByRole('slider', { name: 'Bass level' })
  const box = (await bass.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.8)
  await expect(bass).toHaveAttribute('aria-valuenow', '20')

  await page.goto('/bands/funky-monkey/february/uptown-funk')
  await page.getByRole('button', { name: 'Sound' }).click()
  await expect(bass).toHaveAttribute('aria-valuenow', '20')
  await expect(page.getByRole('button', { name: 'Guitar', exact: true })).toHaveAttribute('aria-pressed', 'false')
  await page.getByRole('button', { name: 'Reset' }).click()
  await expect(bass).toHaveAttribute('aria-valuenow', '75')
  await expect(page.getByRole('button', { name: 'Guitar', exact: true })).toHaveAttribute('aria-pressed', 'true')
})

/** Plays a song, and says how far the light in each fader comes up within a few beats. */
async function heard(page: Page): Promise<Record<string, number>> {
  await page.goto('/bands/funky-monkey/february/uptown-funk')
  await page.getByLabel('Count-in').selectOption('None')
  await page.getByRole('button', { name: 'Play' }).click()
  await expect(page.getByText(/bar 2\//)).toBeVisible({ timeout: 10_000 })
  await page.getByRole('button', { name: 'Sound' }).click()
  return page.getByRole('slider').first().evaluate(async () => {
    const most: Record<string, number> = {}
    for (const until = performance.now() + 4000; performance.now() < until; await new Promise((r) => setTimeout(r, 40))) {
      for (const slider of document.querySelectorAll('[role=slider]')) {
        const name = slider.getAttribute('aria-label')!.replace(' level', '')
        const light = new DOMMatrix(getComputedStyle(slider.querySelector('[style*="scaleY"]')!).transform).d
        most[name] = Math.max(most[name] ?? 0, light)
      }
    }
    return most
  })
}

test('the whole band is heard', async ({ page }) => {
  const lights = await heard(page)
  expect(Object.keys(lights)).toHaveLength(6)
  for (const [name, light] of Object.entries(lights)) expect(light, name).toBeGreaterThan(0.3)
})

test('the click is there even when the recordings are not', async ({ page, context }) => {
  await context.route('**/samples/**', (route) => route.abort())
  const { Click, Drums, Bass } = await heard(page)
  expect(Click).toBeGreaterThan(0.3)
  expect([Drums, Bass]).toEqual([0, 0])
})

test('the dust comes to rest, so a phone on a stand is not running its GPU', async ({ page }) => {
  await page.addInitScript(() => {
    const counted = window as unknown as { draws: number }
    counted.draws = 0
    const draw = WebGLRenderingContext.prototype.drawElements
    WebGLRenderingContext.prototype.drawElements = function (...args) {
      counted.draws += 1
      draw.apply(this, args)
    }
  })
  const draws = () => page.evaluate(() => (window as unknown as { draws: number }).draws)

  await page.clock.install()
  await page.goto('/bands/funky-monkey/february')
  await expect(page.getByText('SHORT BREAK')).toBeAttached()
  await page.clock.runFor(500)
  const moving = await draws()
  expect(moving).toBeGreaterThan(0)

  await page.clock.fastForward(5000)
  await page.clock.runFor(6000)
  const settled = await draws()
  await page.clock.runFor(2000)
  expect(await draws()).toBe(settled)
})

test('stays dark on a phone set to light, even one that once picked the light theme', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.addInitScript(() =>
    localStorage.setItem('soundcheck:prefs:v1', JSON.stringify({ theme: 'light', lyricSize: 36 })),
  )
  await page.goto('/bands/funky-monkey/february')
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(7, 8, 15)')
})
