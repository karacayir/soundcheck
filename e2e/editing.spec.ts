import type { BrowserContext, Locator, Page } from '@playwright/test'
import type { ChartDoc } from '../src/features/music/chart-schema.ts'
import { backend, NUMBERS, signedIn } from './backend'
import { expect, test } from './fixtures'

// Each of these does a lot.
test.describe.configure({ timeout: 60_000 })

/** Intro: | F | G | Am E/Ab | C/A |, and more after it. */
const SONG = '/funky-monkey/gig/first'

async function edit(page: Page, context: BrowserContext, view: 'Chords' | 'Lyrics' = 'Chords') {
  const db = await backend(context, { joined: true })
  await signedIn(context)
  await page.goto(SONG)
  await page.getByRole('tab', { name: view }).click()
  await page.getByRole('button', { name: 'Edit song' }).click()
  await expect(status(page)).toHaveText('No changes yet')
  const chart = () => db.song['chart'] as ChartDoc
  return { db, chart, symbols: (section: number) => chart().sections[section]!.bars.map((bar) => bar.chords.map((c) => c.symbol).join(' ')) }
}

const status = (page: Page) => page.locator('[data-dock] [role=status]')
async function save(page: Page) {
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(status(page)).toHaveText('Saved for the band')
}
const bar = (page: Page, section: string, index: number) => page.locator(`[data-bar="${section}:${index}"]`)

async function middle(of: Locator, across = 0.5) {
  const box = (await of.boundingBox())!
  return { x: box.x + box.width * across, y: box.y + box.height / 2 }
}

/** A finger, as the browser sees one: it scrolls unless something stops it. */
async function finger(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] })
  return {
    async hold(at: { x: number; y: number }) {
      await touch('touchStart', at)
      await page.waitForTimeout(650)
      await touch('touchEnd')
    },
    async drag(from: { x: number; y: number }, to: { x: number; y: number }, rest: number) {
      await touch('touchStart', from)
      await page.waitForTimeout(rest)
      for (let i = 1; i <= 8; i++) {
        await touch('touchMove', { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 })
        await page.waitForTimeout(20)
      }
      await page.waitForTimeout(80)
      await touch('touchEnd')
    },
  }
}

test('a chord that is tapped is where the music goes', async ({ page, context }) => {
  await backend(context, { joined: false })
  await page.goto(SONG)
  await page.getByRole('tab', { name: 'Chords' }).click()
  await bar(page, 'a', 1).click()
  await expect(page.getByText('from 6')).toBeVisible()
  await page.getByLabel('Count-in').selectOption('None')
  await page.getByRole('button', { name: 'Play' }).click()
  await expect(page.getByText(/bar 6\//)).toBeVisible()
  // While it plays it jumps there at once.
  await bar(page, 'intro', 1).click()
  await expect(page.getByText(/bar 2\//)).toBeVisible({ timeout: 1500 })
})

test('the page follows the music, lets go when somebody scrolls, and comes back when asked', async ({ page, context }) => {
  await backend(context, { joined: false })
  await page.goto(SONG)
  await page.getByRole('tab', { name: 'Chords' }).click()
  await page.getByLabel('Count-in').selectOption('None')
  await page.locator('[data-dock]').getByRole('button').first().waitFor()
  await bar(page, 'b', 0).evaluate((el) => (el as HTMLElement).click())
  await page.getByRole('button', { name: 'Play' }).click()
  await expect(bar(page, 'b', 0)).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('button', { name: 'Follow' })).toHaveCount(0)

  await page.mouse.move(200, 300)
  await page.mouse.wheel(0, -4000)
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport()
  await page.getByRole('button', { name: 'Follow' }).click()
  await expect(page.locator('[data-now="bar"]')).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('button', { name: 'Follow' })).toHaveCount(0)
})

test('what is changed on the page is marked, and goes to the band when it is saved', async ({ page, context }) => {
  const { db, symbols } = await edit(page, context)
  await page.getByLabel('Title', { exact: true }).fill('Better Title')
  await page.getByRole('button', { name: 'Faster' }).click()
  await page.getByLabel('Time', { exact: true }).selectOption('3/4')
  await expect(status(page)).toHaveText('3 changes')
  await expect(page.locator('header')).toContainText('Tempo · was 119')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(status(page)).toHaveText('2 changes')

  // Without a title it keeps the one it has.
  await page.getByLabel('Title', { exact: true }).fill('')
  await page.getByLabel('Title', { exact: true }).blur()
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Better Title')

  await bar(page, 'intro', 0).click()
  await page.getByRole('button', { name: 'Put G here' }).click()
  await expect(bar(page, 'intro', 0)).toHaveAccessibleName('Bar 1, G, changed')
  // Many bars at once, the way they are written on paper.
  await bar(page, 'intro', 1).click()
  await page.locator('[data-type-chord]').fill('| Dm | G C |')
  await page.keyboard.press('Enter')
  // What stands next to each other is one thing, and told as one.
  await expect(status(page)).toHaveText('3 changes')
  await expect(page.locator('[data-bar] [data-ember]')).toHaveCount(3)
  await page.getByRole('button', { name: /3 changes/ }).click()
  await expect(page.getByRole('button', { name: /^Intro, bars 1–3 other chords/ })).toContainText('→ G Dm G C')

  // One of them was a mistake.
  await bar(page, 'intro', 1).click()
  await page.getByRole('button', { name: 'Back to G' }).click()
  await expect(bar(page, 'intro', 1)).toHaveAccessibleName('Bar 2, G')
  await expect(status(page)).toHaveText('4 changes')
  expect(db.saves).toBe(0)

  await save(page)
  expect(db.song).toMatchObject({ title: 'Better Title', tempo: 120, meter: '4/4' })
  expect(symbols(0)).toEqual(['G', 'G', 'G C', 'C/A'])
  await expect(page.locator('[data-ember]')).toHaveCount(0)

  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Better Title')
  await expect(page.getByRole('button', { name: 'Edit song' })).toBeVisible()
})

test('it can be looked at as it was, without changing anything', async ({ page, context }) => {
  const { db } = await edit(page, context)
  await bar(page, 'intro', 0).click()
  await page.getByRole('button', { name: 'Put G here' }).click()
  await page.getByRole('button', { name: 'Faster' }).click()
  await page.keyboard.press('Escape')
  const before = page.getByRole('button', { name: 'Before', exact: true })

  // For as long as it is held.
  const at = await middle(before)
  await page.mouse.move(at.x, at.y)
  await page.mouse.down()
  await expect(bar(page, 'intro', 0)).toHaveAccessibleName('Bar 1, F')
  await expect(page.locator('header')).toContainText('119')
  await expect(status(page)).toHaveText('As it was')
  await expect(page.locator('[data-ember]')).toHaveCount(0)
  await page.waitForTimeout(400)
  await page.mouse.up()
  await expect(bar(page, 'intro', 0)).toHaveAccessibleName('Bar 1, G, changed')

  // Or from one tap to the next one, wherever that is. It only shows, and is not picked.
  await before.click()
  await expect(bar(page, 'intro', 0)).toHaveAccessibleName('Bar 1, F')
  await bar(page, 'intro', 0).evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const there = await middle(bar(page, 'intro', 0))
  await page.mouse.click(there.x, there.y)
  await expect(bar(page, 'intro', 0)).toHaveAccessibleName('Bar 1, G, changed')
  await expect(bar(page, 'intro', 0)).toHaveAttribute('aria-pressed', 'false')

  // The keyboard can do that too, and the music stays out of it.
  await before.focus()
  await page.keyboard.press(' ')
  await expect(bar(page, 'intro', 0)).toHaveAccessibleName('Bar 1, F')
  await page.keyboard.press(' ')
  await expect(bar(page, 'intro', 0)).toHaveAccessibleName('Bar 1, G, changed')
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible()
  expect(db.saves).toBe(0)
  await save(page)
  await expect(before).toHaveCount(0)
})

test('what was taken out leaves a mark in its place, until it is saved', async ({ page, context }) => {
  const { chart } = await edit(page, context)
  const ids = chart().sections.map((section) => section.id)
  await bar(page, 'intro', 1).click()
  await page.getByRole('button', { name: 'Delete this bar' }).click()
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-section="intro"] [data-seam]')).toHaveCount(1)
  // What moved up is not something else.
  await expect(page.locator('[data-ember]')).toHaveCount(0)

  await page.getByRole('button', { name: 'Change A', exact: true }).click()
  await page.locator('[data-dock]').getByRole('button', { name: 'Delete this section' }).click()
  const mark = page.locator('[data-gone="a"]')
  await expect(mark).toHaveText('A taken out')
  await expect(page.locator('[data-section="a"]')).toHaveCount(0)
  await mark.click()
  await expect(page.locator('[data-section="a"]')).toBeVisible()
  await expect(mark).toHaveText('A as it was')
  await mark.click()
  await expect(page.locator('[data-section="a"]')).toHaveCount(0)
  await expect(status(page)).toHaveText('2 changes')

  await save(page)
  await expect(page.locator('[data-gone], [data-seam]')).toHaveCount(0)
  expect(chart().sections.map((section) => section.id)).toEqual(ids.filter((id) => id !== 'a'))
  expect(chart().sections[0]!.bars).toHaveLength(3)
})

test('the grains come for what is changed by hand, and leave nothing behind', async ({ page, context }) => {
  const broken: string[] = []
  page.on('pageerror', (error) => broken.push(error.message))
  await edit(page, context)
  const grains = page.locator('main canvas[class*="z-20"]')
  await expect(grains).toBeHidden()
  await bar(page, 'intro', 0).click()
  await page.getByRole('button', { name: 'Put G here' }).click()
  await expect(grains).toBeVisible()
  await expect(bar(page, 'intro', 0)).toContainText('G')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(bar(page, 'intro', 0)).toHaveAccessibleName('Bar 1, F')
  await expect(grains).toBeHidden({ timeout: 10_000 })

  // Out of a place where nothing was written, they come out of the air.
  const artist = page.getByLabel('Artist', { exact: true })
  await artist.fill('')
  await artist.blur()
  await expect(status(page)).toHaveText('1 change')
  await expect(grains).toBeHidden({ timeout: 10_000 })
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(grains).toBeVisible()
  await expect(artist).toHaveValue('Somebody')
  await expect(grains).toBeHidden({ timeout: 10_000 })
  // The title keeps what is typed for itself, and still has the old one in time to form anew.
  const title = page.getByLabel('Title', { exact: true })
  await title.fill('Another Name')
  await title.blur()
  const forms = await title.evaluate(async (el) => {
    document.querySelector<HTMLElement>('button[aria-label="Undo"]')!.click()
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    return el.getAnimations().length
  })
  expect(forms).toBeGreaterThan(0)
  await expect(title).toHaveValue('First Song')
  await expect(grains).toBeHidden({ timeout: 10_000 })
  expect(broken).toEqual([])

  // Not for somebody who wants nothing to move. What is different can still be seen.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.getByRole('button', { name: 'Put G here' }).click()
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-bar] [data-ember]')).toHaveText('G')
  await expect(grains).toBeHidden()
})

test('the key of the band takes the chords along, or only corrects the name', async ({ page, context }) => {
  const { db, symbols } = await edit(page, context)
  await page.getByRole('button', { name: 'Up a semitone' }).click()
  // All chords moved, and that is one change.
  await expect(status(page)).toHaveText('1 change')
  await save(page)
  expect([db.song['key'], symbols(0)[0]]).toEqual(['Bbm', 'Gb'])
  await page.getByRole('button', { name: 'Down a semitone' }).click()
  await page.getByRole('button', { name: 'Pick the key' }).click()
  await page.getByRole('button', { name: 'Only the name was wrong' }).click()
  await page.getByRole('button', { name: 'Major', exact: true }).click()
  await save(page)
  expect([db.song['key'], symbols(0)[0]]).toEqual(['A', 'F'])
})

test('a long press starts editing right there, and a finger carries a chord to another beat', async ({ page, context }) => {
  const { chart, symbols } = await edit(page, context)
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await bar(page, 'intro', 0).scrollIntoViewIfNeeded()
  await page.evaluate(() => window.scrollTo(0, 420))
  const hand = await finger(page)
  await hand.hold(await middle(bar(page, 'intro', 3)))
  await expect(page.locator('[data-dock]')).toContainText('Bar 4')
  await expect(bar(page, 'intro', 3)).toHaveAttribute('aria-pressed', 'true')

  // Rested on first, it comes along.
  await hand.drag(await middle(bar(page, 'intro', 0), 0.2), await middle(bar(page, 'intro', 1), 0.55), 400)
  await expect(bar(page, 'intro', 1)).toHaveAccessibleName('Bar 2, G F, changed')

  // Swiped, it scrolls the page and nothing else.
  const before = await page.evaluate(() => window.scrollY)
  const from = await middle(bar(page, 'intro', 3))
  await hand.drag(from, { x: from.x, y: from.y - 120 }, 0)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before + 60)
  await save(page)
  expect(symbols(0)).toEqual(['', 'G F', 'Am E/Ab', 'C/A'])
  expect(chart().sections[0]!.bars[1]!.chords[1]!.at).toEqual([1, 2])
})

test('sections move, multiply and get notes', async ({ page, context }) => {
  const { chart } = await edit(page, context)
  const order = () => chart().sections.map((s) => s.label).slice(0, 3)
  await page.getByRole('button', { name: 'Change Intro' }).click()
  await page.getByRole('button', { name: 'Move later' }).click()
  await expect(page.locator('[data-section]').first()).toHaveAttribute('data-section', 'a')
  await page.getByRole('button', { name: 'Once more' }).click()
  await page.getByRole('button', { name: 'Note on this section' }).click()
  await page.getByRole('button', { name: 'Another note' }).click()
  await page.keyboard.type('Wait for the synth')
  await save(page)
  expect(order()).toEqual(['A', 'Intro', 'B'])
  expect(chart().sections[1]!.repeat).toBe(2)
  expect(chart().cues).toContainEqual({ at: 'intro', text: 'Wait for the synth' })
  await page.getByRole('button', { name: 'Done', exact: true }).last().click()
  await expect(page.locator('[data-section="intro"]')).toContainText('Wait for the synth')
})

test('words are typed where they are read', async ({ page, context }) => {
  const { db } = await edit(page, context, 'Lyrics')
  await page.getByRole('button', { name: 'Add words here' }).first().click()
  await page.keyboard.type('Brand new words')
  await page.keyboard.press('Enter')
  await page.keyboard.type('and more')
  await save(page)
  expect(db.lyrics['body']).toContain('Brand new words\nand more')
  expect(db.lyrics['body']).toContain('Sung words')
})

test('two people editing at once both keep their work, and are asked when it is about the same thing', async ({ page, context }) => {
  const { db } = await edit(page, context)
  // Somebody else is quicker, with something else.
  Object.assign(db.song, { artist: 'Their artist', version: (db.song['version'] as number) + 1 })
  await page.getByLabel('Title', { exact: true }).fill('Mine')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(status(page)).toHaveText("Saved, with somebody else's changes")
  expect(db.song).toMatchObject({ title: 'Mine', artist: 'Their artist' })
  await expect(page.getByLabel('Artist')).toHaveValue('Their artist')

  // Then with the same thing, and one more.
  const theirs = () => Object.assign(db.song, { title: 'Theirs', tempo: 90, version: (db.song['version'] as number) + 1 })
  theirs()
  await page.getByLabel('Title', { exact: true }).fill('Mine again')
  await page.getByRole('button', { name: 'Faster' }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Nothing was saved yet')
  expect(db.song['title']).toBe('Theirs')
  await page.getByRole('button', { name: 'Use theirs: Tempo' }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect.poll(() => db.song).toMatchObject({ title: 'Mine again', tempo: 90 })
})

test('leaving without saving changes nothing for the band, and nothing is lost', async ({ page, context }) => {
  const { db } = await edit(page, context)
  await page.getByLabel('Title', { exact: true }).fill('Not sure yet')
  await page.getByRole('button', { name: /1 change/ }).click()
  await page.getByRole('button', { name: 'Leave, save later' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('First Song')
  await page.reload()
  await page.getByRole('button', { name: '1 change of yours, not saved yet' }).click()
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Not sure yet')
  await expect(page.getByRole('button', { name: 'Take back: Title' })).toBeVisible()
  await page.getByRole('button', { name: 'Take all back' }).click()
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('First Song')
  await page.getByRole('button', { name: 'Done', exact: true }).last().click()
  await expect(page.getByRole('button', { name: /not saved yet/ })).toHaveCount(0)
  expect(db.saves).toBe(0)
})

test('saved without a connection, it waits on the device, also when the page is closed', async ({ page, context }) => {
  const { db } = await edit(page, context)
  db.offline = true
  await page.getByLabel('Title', { exact: true }).fill('Written in a tunnel')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(status(page)).toHaveText('Kept here')
  expect(db.song['title']).toBe('First Song')
  await page.goto('/account')
  db.offline = false
  await page.goto(SONG)
  await expect.poll(() => db.song['title']).toBe('Written in a tunnel')
})

test('next to a live band the page moves along in silence, and goes on from where somebody scrolls', async ({ page, context }) => {
  const db = await backend(context, { joined: false })
  // Long enough to get lost in.
  const { sections: [first], ...chart } = db.song['chart'] as ChartDoc
  db.song['chart'] = { ...chart, sections: ['Intro', ...'ABCDEFGH'].map((label) => ({ ...first!, id: label.toLowerCase(), label, bars: [...first!.bars, ...first!.bars, ...first!.bars] })) }
  await page.goto(SONG)
  await page.getByRole('tab', { name: 'Chords' }).click()
  await page.getByRole('button', { name: 'Concert mode' }).click()
  const y = () => page.evaluate(() => window.scrollY)
  const here = page.locator('[data-dock]')
  await page.getByRole('button', { name: 'Start with the band' }).click()
  await expect.poll(y).toBeGreaterThan(5)
  await expect(here).toContainText('Intro')

  // By hand, further into the song: it waits, and then goes on from there, not from where it was.
  await page.mouse.move(200, 300)
  await page.mouse.wheel(0, 900)
  await expect(here).toContainText('It goes on from here.')
  const there = await y()
  await expect(here).not.toContainText('It goes on from here.')
  await expect.poll(y).toBeGreaterThan(there + 3)
  expect(await y()).toBeLessThan(there + 200)
  await expect(here).not.toContainText('Intro')

  // A pedal: this is where the next part begins.
  await page.keyboard.press(' ')
  await expect(page.getByRole('button', { name: 'Start with the band' })).toBeVisible()
  const stopped = await y()
  await page.waitForTimeout(400)
  expect(Math.abs((await y()) - stopped)).toBeLessThan(3)
  await page.keyboard.press('PageDown')
  await expect.poll(y).toBeGreaterThan(stopped + 20)

  // The mode stays on for the next song, which waits for its own start.
  await page.getByRole('button', { name: 'Next song' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Second Song')
  await page.getByRole('button', { name: 'Start with the band' }).click()
  // Eight beats at 240: over in two seconds.
  await expect(page.getByRole('button', { name: 'Hold the page' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start with the band' })).toBeVisible({ timeout: 5000 })
  await page.getByRole('button', { name: 'Leave concert mode' }).click()
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible()
})

test('the old address of the editor still opens it, for members only', async ({ page, context }) => {
  await edit(page, context)
  await page.goto(`${SONG}/edit`)
  await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible()
  await expect(page).toHaveURL(`/funky-monkey/${NUMBERS.gig}/${NUMBERS.first}`)
})
