import { expect, test, type Page } from './fixtures'

/** So far below the top of a chapter, in screens. In steps, as a wheel or a finger does it. */
async function scrollTo(page: Page, id: string, screens = 0) {
  await page.evaluate(
    async ([id, screens]) => {
      const to = document.getElementById(id)!.getBoundingClientRect().top + window.scrollY + screens * window.innerHeight
      const from = window.scrollY
      for (let i = 1; i <= 12; i++) {
        window.scrollTo(0, from + ((to - from) * i) / 12)
        await new Promise(requestAnimationFrame)
      }
    },
    [id, screens] as const,
  )
}

const WIDE = { width: 1280, height: 800 }

test('the front door shows nobody, and only lets people in', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText(/Invite only/).first()).toBeVisible()
  await expect(page.getByText(/Funky Monkey|February/)).toHaveCount(0)
  await page.getByRole('link', { name: 'Sign in' }).last().click()
  await expect(page).toHaveURL(/\/account$/)

  // Neither do the pages behind it.
  for (const path of ['/discover', '/bands']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('For members.')
  }
})

test('the whole week can be scrolled through, and nobody is asked for anything', async ({ page }) => {
  const asked: string[] = []
  const broken: string[] = []
  page.on('request', (request) => asked.push(request.url()))
  page.on('pageerror', (error) => broken.push(error.message))
  await page.goto('/')
  for (const id of ['the-week', 'filling', 'bring', 'everybody', 'at-home', 'changes', 'the-night', 'found', 'small-things', 'come-in']) {
    await scrollTo(page, id)
    await expect(page.locator(`#${id}`).getByRole('heading').or(page.locator(`#${id} p`)).first()).toBeInViewport()
  }
  // Nothing sticks out at the side, also not what the page would hide.
  expect(await page.evaluate(() => [...document.querySelectorAll('main > section')].filter((el) => el.scrollWidth > el.clientWidth + 1 && el.id !== 'hello').map((el) => el.id))).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0)
  expect(broken).toEqual([])
  // No model, no search, no shop: only files of the app itself.
  expect(asked.filter((url) => /\/api\//.test(url) || !/^(http:\/\/localhost|blob:|data:|https:\/\/[a-z]+\.supabase\.co\/)/.test(url))).toEqual([])

  // The song on the page ends with the same words.
  await page.locator('#come-in').getByRole('button', { name: 'One more time, from the top' }).click()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
})

// The phones of the other tests are wider than most.
for (const width of [320, 360, 390]) {
  test(`nothing is cut off on a phone of ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await expect(page.locator('#come-in')).toBeAttached()
    const out = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('main :is(h2, h3, p, button, a, input, textarea, li, img)')]
        .filter((el) => el.checkVisibility() && !el.closest('[inert], [aria-hidden], .sc-device, .sc-scroll-x'))
        .filter((el) => {
          const { left, right, width } = el.getBoundingClientRect()
          return width > 0 && (left < -1 || right > window.innerWidth + 1)
        })
        .map((el) => `${el.closest('section')?.id}: ${el.tagName} ${el.textContent?.slice(0, 30)}`),
    )
    expect(out).toEqual([])
  })
}

test.describe('what happens by itself', () => {
  test('a title turns into a chart as soon as somebody sees it, and a tap goes back to a step', async ({ page }) => {
    test.slow()
    await page.goto('/')
    const scene = page.locator('#filling')
    const step = scene.locator('[aria-current="step"]')
    const chord = scene.locator('[data-bar="verse-1:0"] [data-piece]').first()
    await expect(chord).toHaveCSS('opacity', '0')
    await expect(step).toHaveText('Type the title.')

    await scene.locator('ol').evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 90))
    await expect(scene.getByText('two streets over', { exact: true }).first()).toBeVisible({ timeout: 10_000 })
    await expect(step).toHaveText('Then a chord for every bar.', { timeout: 30_000 })
    await expect(scene.getByText('not checked')).toHaveCSS('opacity', '1', { timeout: 30_000 })
    await expect(chord).toHaveCSS('opacity', '1')
    // And then it is played.
    await expect(scene.locator('[data-now="bar"]').first()).toBeVisible()

    await scene.getByRole('group', { name: 'Steps' }).getByRole('button', { name: 'The words come first.' }).click()
    await expect(step).toHaveText('The words come first.')
    await expect(chord).toHaveCSS('opacity', '0')
    await expect(step).toHaveText('Then a chord for every bar.', { timeout: 30_000 })
  })

  test('everybody in the band has their own page of the song', async ({ page }) => {
    await page.goto('/')
    const open = page.locator('#everybody [data-on]')
    await scrollTo(page, 'everybody', 0.1)
    await expect(open).toHaveAttribute('data-page', 'vocals')
    await scrollTo(page, 'everybody', 2.5)
    await expect(open).toHaveAttribute('data-page', 'keys')

    // Whoever taps a person is taken to their part of the scroll.
    await page.getByRole('group', { name: 'Whose page' }).getByRole('button', { name: /Mika/ }).click()
    await expect(open).toHaveAttribute('data-page', 'saxophone')
    await expect(page.getByRole('group', { name: 'Whose page' }).getByRole('button', { name: /Mika/ })).toHaveAttribute('aria-pressed', 'true')
    // In the key that a tenor sax reads.
    await expect(open.locator('[data-bar="verse-1:0"]')).toContainText('E')
  })

  test('what is said last can always be read', async ({ page }) => {
    test.setTimeout(150_000)
    await page.goto('/')
    const talk = page.locator('#changes [data-phase]')
    await talk.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 80))
    for (const turn of ['0', '1', '2', '3']) {
      await expect(talk).toHaveAttribute('data-turn', turn, { timeout: 40_000 })
      await expect(talk).toHaveAttribute('data-phase', 'told', { timeout: 40_000 })
      // All of the newest message is between the top of the log and the chat bar, and nothing was scrolled to get there.
      await expect
        .poll(() =>
          talk.evaluate((el) => {
            const log = el.querySelector<HTMLElement>('[data-log]')!
            const box = log.getBoundingClientRect()
            const last = log.firstElementChild!.lastElementChild!.getBoundingClientRect()
            return { under: Math.max(0, Math.round(last.bottom - box.bottom)), over: Math.max(0, Math.round(box.top - last.top)), scrolled: log.scrollTop }
          }),
        )
        .toEqual({ under: 0, over: 0, scrolled: 0 })
    }
  })

  test('with less movement everything is there at once, and nothing holds the page', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await page.locator('#filling').scrollIntoViewIfNeeded()
    await expect(page.locator('#filling [data-bar="verse-1:0"] > *').first()).toBeVisible()
    for (const says of ['Type the title.', 'Then a chord for every bar.']) await expect(page.getByText(says)).toBeVisible()
    await page.getByRole('group', { name: 'Whose page' }).getByRole('button', { name: /Ruth/ }).click()
    await expect(page.locator('#everybody [data-on]')).toHaveAttribute('data-page', 'bass')
    expect(await page.locator('main').evaluate((el) => el.querySelectorAll('.sticky').length)).toBe(0)
    // The conversation does not go by itself either. It shows what it is about.
    const talk = page.locator('#changes [data-phase]')
    await talk.scrollIntoViewIfNeeded()
    await expect(talk).toHaveAttribute('data-phase', 'told')
    await expect(talk.getByText('Last chorus and outro: up a half step')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Pause the example' })).toHaveCount(0)
  })
})

test.describe('what can be played with', () => {
  // A band, and dust that is drawn without a graphics card: a busy machine needs its time.
  test.describe.configure({ timeout: 60_000 })
  test.use({ viewport: WIDE })

  test('the band plays, all the way down the page, and stops', async ({ page }) => {
    await page.goto('/')
    // Nothing makes a sound before somebody has seen what it is.
    await expect(page.locator('#hello').getByRole('button', { name: /^(Hear it )?play$/i })).toHaveCount(0)
    await scrollTo(page, 'at-home', 0.4)
    const play = page.locator('#at-home').getByRole('button', { name: 'Play', exact: true })
    await play.click()
    await expect(page.locator('#at-home').getByRole('button', { name: 'Stop', exact: true })).toBeVisible()
    const bar = page.getByRole('group', { name: 'Now playing' })
    // There is a button for it on the screen already.
    await expect(bar).toHaveCount(0)

    const band = page.getByRole('group', { name: 'The band' })
    await band.getByRole('button', { name: 'Bass, playing', exact: true }).click()
    await expect(band.getByRole('button', { name: 'Bass, not playing' })).toHaveAttribute('aria-pressed', 'false')
    await page.locator('#at-home').getByRole('tab', { name: 'Reggae' }).click()
    await expect(page.locator('#at-home').getByRole('tab', { name: 'Reggae' })).toHaveAttribute('aria-selected', 'true')
    await page.getByRole('button', { name: 'Up a semitone' }).click()
    await expect(page.locator('#at-home [data-bar="verse-1:0"]')).toContainText('E♭')

    await scrollTo(page, 'the-night')
    await expect(bar).toBeVisible()
    await bar.getByRole('button', { name: 'Stop Two Streets Over' }).click()
    await expect(bar).toHaveCount(0)
    // None of it is kept for the songs of whoever this is.
    expect(await page.evaluate(() => localStorage.getItem('soundcheck:mixer:v2'))).toBeNull()
  })

  test('the chart does what is said to it, shows what it changed, and goes on', async ({ page }) => {
    test.setTimeout(120_000)
    await page.goto('/')
    const talk = page.locator('#changes [data-phase]')
    await expect(talk).toHaveAttribute('data-phase', 'typing')
    await talk.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 120))
    await expect(talk).toHaveAttribute('data-phase', 'told', { timeout: 40_000 })
    await expect(talk.getByText('Last chorus and outro: up a half step')).toBeVisible()
    await expect(talk.locator('[data-bar="chorus-3:0"]')).toContainText('A♭')
    // Every chord that is another one, and nothing else.
    await expect(talk.locator('[data-ember]')).toHaveCount(12)

    // Whoever wants to read it can hold it.
    await page.getByRole('button', { name: 'Pause the example' }).click()
    await expect(talk).toHaveAttribute('data-phase', 'told')
    await page.waitForTimeout(7000)
    await expect(talk).toHaveAttribute('data-phase', 'told')
    await page.getByRole('button', { name: 'Go on with the example' }).click()
    await expect(talk).toHaveAttribute('data-phase', 'saved', { timeout: 20_000 })
    await expect(talk.locator('[data-ember]')).toHaveCount(0)
    await expect(talk.getByText('Saved. The whole band has it now.')).toBeVisible()

    // The next thing is said to what was just saved.
    await expect(talk).toHaveAttribute('data-turn', '1', { timeout: 20_000 })
    await expect(talk.locator('[data-bar="chorus-3:0"]')).toContainText('A♭')
  })

  test('on a phone no cloud stands still behind the page, and each chapter has a little of its own', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('[data-patch]')).toHaveCount(11)
    await expect(page.locator('canvas.fixed')).toHaveCount(0)
  })

  test('the keyboard gets to the band without every bar on the way', async ({ page }) => {
    await page.goto('/')
    await scrollTo(page, 'at-home', 0.4)
    await page.getByRole('button', { name: 'Skip the chart' }).focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: 'Drums, playing', exact: true })).toBeFocused()
  })

  test('what somebody pastes becomes a chart', async ({ page }) => {
    await page.goto('/')
    await scrollTo(page, 'bring')
    await page.getByLabel('Words and chords').fill('Chorus\nAm           F\nSomething of our own')
    const made = page.locator('[data-made]')
    await expect(made).toContainText('Something of our own')
    await expect(made).not.toContainText('Window open')
    // Half a word is not an error, and neither is nothing.
    await page.getByLabel('Words and chords').fill('')
    await expect(made).not.toContainText('Something of our own')
  })

  test('the night can be put in another order', async ({ page }) => {
    await page.goto('/')
    await scrollTo(page, 'the-night', 0.4)
    const rows = page.getByRole('list', { name: 'Running order' }).getByRole('listitem')
    await expect(rows.first()).toContainText('Kettle On')
    await rows.first().focus()
    await page.keyboard.press('Alt+ArrowDown')
    await expect(rows.first()).toContainText('Half Past Nowhere')
    await expect(rows.nth(1)).toContainText('Kettle On')

    const box = (await rows.nth(4).boundingBox())!
    const first = (await rows.first().boundingBox())!
    await page.mouse.move(box.x + 300, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + 300, first.y + 30, { steps: 12 })
    await page.mouse.move(box.x + 300, first.y + 4, { steps: 4 })
    await page.mouse.up()
    await expect(rows.first()).toContainText('Break')
  })

  test('a search finds what was asked for', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'a drummer in london' }).click()
    await expect(page.locator('#found').getByText('Joss Ferreira')).toBeVisible()
    await expect(page.locator('#found').getByText('Corner Brass')).toHaveCount(0)
  })

  test('the people on the page have faces, and the bands have logos', async ({ page }) => {
    await page.goto('/')
    await scrollTo(page, 'found', 0.4)
    const pictures = page.locator('#found img')
    await expect.poll(() => pictures.evaluateAll((all) => all.length >= 11 && all.every((img) => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0))).toBe(true)
  })

  test('the beginning of a scroll is not a tap', async ({ page }) => {
    await page.goto('/')
    const pad = page.getByRole('button', { name: /^Tap along/ })
    await pad.scrollIntoViewIfNeeded()
    const says = await pad.getAttribute('aria-label')
    await pad.evaluate(async (el) => {
      for (let i = 0; i < 4; i++) {
        el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
        el.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }))
        await new Promise((resolve) => setTimeout(resolve, 300))
      }
    })
    expect(await pad.getAttribute('aria-label')).toBe(says)
  })

  test('a tempo can be tapped', async ({ page }) => {
    await page.goto('/')
    const pad = page.getByRole('button', { name: /^Tap along/ })
    await pad.scrollIntoViewIfNeeded()
    // Compared with when they landed: a busy machine taps slower than it was told to.
    const tapped = await pad.evaluate(async (el) => {
      const at: number[] = []
      for (let i = 0; i < 5; i++) {
        if (i) await new Promise((resolve) => setTimeout(resolve, 380))
        at.push(performance.now())
        el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
      }
      return (60_000 * 4) / (at[4]! - at[0]!)
    })
    const shown = async () => Number(/\d+/.exec((await pad.getAttribute('aria-label'))!)![0])
    await expect.poll(async () => Math.abs((await shown()) - tapped)).toBeLessThan(3)
    await expect(pad).toContainText('bpm')
  })
})
