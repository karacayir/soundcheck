import type { BrowserContext, Page } from '@playwright/test'
import type { ChartDoc } from '../src/features/music/chart-schema.ts'
import { backend, signedIn } from './backend'
import { expect, test } from './fixtures'
import { LIVE, RECORD, recording, services } from './services'

test.describe.configure({ timeout: 60_000 })

const GIG = '/funky-monkey/gig'
const row = (page: Page, title = 'Blue Lamp') => page.locator('[data-song]').filter({ hasText: title })
const field = (page: Page) => page.getByRole('combobox')

async function open(page: Page, context: BrowserContext) {
  const db = await backend(context, { joined: true })
  const asked = await services(context)
  await signedIn(context)
  await page.goto(GIG)
  await page.getByRole('button', { name: 'Add song' }).click()
  const added = () => db.tables['songs']!.find((song) => song['title'] === 'Blue Lamp')
  const chart = () => (added()!['chart'] as ChartDoc).sections.map((s) => `${s.label} ${s.bars.length} ${s.bars[0]!.chords.map((c) => c.symbol).join(' ')}`.trim())
  return { db, asked, added, chart }
}

test('typing a title and pressing Enter is all it takes', async ({ page, context }) => {
  const { db, asked, added, chart } = await open(page, context)
  asked.hold = true
  await field(page).fill('blue la')
  await expect(page.getByRole('option').first()).toContainText('Blue Lamp')
  await page.keyboard.press('Enter')

  // It is there, and the panel is gone, before anybody has listened to anything.
  await expect(row(page)).toBeVisible({ timeout: 1000 })
  await expect(page.getByRole('dialog', { name: 'Add a song' })).toHaveCount(0)
  await expect(row(page).getByRole('status')).toContainText(/Looking|listen/)
  await expect.poll(() => db.tables['setlist_items']!.length).toBe(3)

  asked.hold = false
  await expect(row(page).getByRole('status')).toHaveText('Added. Have a look before you rely on it.')
  await expect(row(page)).toContainText('Am')
  await expect(row(page)).toContainText('120')
  expect(added()).toMatchObject({ slug: 'blue-lamp', artist: 'Nobody', key: 'Am', tempo: 120, meter: '4/4', style: 'disco', tags: ['unchecked'], duration_seconds: 80, notes: null })
  expect(chart()).toEqual(['Intro 4 Dm', 'Verse 1 8 Am', 'Chorus 8 F', 'Verse 2 8 Am', 'Chorus 8 F', 'Outro 4 E7'])
  const { youtube, starts } = added()!['links'] as { youtube: string; starts: Record<string, number> }
  expect(youtube).toBe(`https://www.youtube.com/watch?v=${RECORD.id}`)
  expect(Object.entries(starts).map(([part, at]) => `${part} ${Math.round(at)}`)).toEqual(['intro 0', 'verse-1 8', 'chorus 24', 'verse-2 40', 'chorus-2 56', 'outro 72'])
  expect(db.tables['song_lyrics']!.at(-1)!['body']).toContain('[Chorus]\nTurn the lamp around')
  expect(db.tables['setlist_items']!.at(-1)).toMatchObject({ position: 2, song_id: added()!['id'] })
  // The same on every other phone, and here after it is opened again.
  await page.reload()
  await expect(row(page)).toContainText('not checked')
})

test('asking for a certain performance offers that one', async ({ page, context }) => {
  const { added } = await open(page, context)
  await field(page).fill('Add Blue Lamp live at the harbour')
  await expect(page.getByRole('option').first()).toContainText(LIVE.title)
  await page.getByRole('option').first().click()
  await expect(row(page).getByRole('status')).toContainText('Added.')
  expect(added()).toMatchObject({ title: 'Blue Lamp', artist: 'Nobody', tempo: 100, duration_seconds: 100 })
  expect(added()!['notes']).toContain('Live at the harbour')
  expect(added()!['links']).toMatchObject({ youtube: `https://www.youtube.com/watch?v=${LIVE.id}`, version: 'Live at the harbour' })
})

test('a pasted link and the other versions of a song lead to the same place', async ({ page, context }) => {
  await open(page, context)
  await field(page).fill(`https://youtu.be/${LIVE.id}?si=x`)
  await expect(page.getByRole('option')).toContainText('Blue Lamp')
  await expect(page.getByRole('option')).toContainText('Live at the harbour')
  await field(page).fill('blue lamp')
  await page.getByRole('button', { name: 'Other versions of Blue Lamp' }).first().click()
  await expect(page.getByRole('option').first()).toContainText('The record')
  await page.getByRole('option').filter({ hasText: LIVE.title }).click()
  await expect(row(page).getByRole('status')).toContainText('Added.')
})

test('what the band has comes from its own book, without asking anybody', async ({ page, context }) => {
  const { db, asked } = await open(page, context)
  await field(page).fill('second')
  await expect(page.getByRole('option').first()).toContainText('on this setlist')
  db.tables['setlist_items']!.pop()
  await page.reload()
  await page.getByRole('button', { name: 'Add song' }).click()
  await field(page).fill('second')
  await expect(page.getByRole('option').first()).toContainText('in the band’s book')
  asked.asked.length = 0
  await page.getByRole('option').first().click()
  await expect(row(page, 'Second Song').getByRole('status')).toHaveText('Added')
  expect(asked.asked.filter((what) => what !== 'songs')).toEqual([])
  expect(db.tables['songs']).toHaveLength(2)
})

test('a song that no shop knows can be written by hand', async ({ page, context }) => {
  const { db, asked } = await open(page, context)
  asked.knows = false
  await field(page).fill('Our Own Tune')
  await page.getByRole('button', { name: 'Blank chart for “Our Own Tune”' }).click()
  await expect(page.getByLabel('Words and chords')).toBeVisible()
  await expect.poll(() => db.tables['songs']!.at(-1)).toMatchObject({ title: 'Our Own Tune', artist: null })
})

test('it can be taken back, also while it is still listening', async ({ page, context }) => {
  const { db, asked, added } = await open(page, context)
  asked.hold = true
  await field(page).fill('blue lamp')
  await page.getByRole('option').first().click()
  await expect.poll(() => db.tables['setlist_items']!.length).toBe(3)
  await row(page).getByRole('button', { name: 'Undo' }).click()
  await expect(row(page)).toHaveCount(0)
  await expect.poll(() => db.tables['setlist_items']!.length).toBe(2)
  await expect.poll(() => added()!['archived_at']).not.toBeNull()
  asked.hold = false
  await page.reload()
  await expect(page.locator('[data-song]')).toHaveCount(2)
})

test('it goes on after the app was closed', async ({ page, context }) => {
  const { asked, chart } = await open(page, context)
  asked.hold = true
  await field(page).fill('blue lamp')
  await page.getByRole('option').first().click()
  await expect(row(page).getByRole('status')).toContainText('listen')
  await page.reload()
  await expect(row(page)).toBeVisible()
  asked.hold = false
  await expect(row(page).getByRole('status')).toContainText('Added.')
  expect(chart()).toHaveLength(6)
})

test('no part is without chords, not even when half of those who are asked are busy', async ({ page, context }) => {
  const { asked, added } = await open(page, context)
  for (const what of ['clips', 'POST write', 'POST chords']) asked.busy.add(what)
  await field(page).fill('blue lamp')
  await page.getByRole('option').first().click()
  await expect(row(page).getByRole('status')).toContainText('Added.', { timeout: 40_000 })
  const { sections } = added()!['chart'] as ChartDoc
  expect(sections.flatMap((s) => s.bars).filter((bar) => !bar.chords.length)).toEqual([])
  expect(sections[0]!.bars.map((bar) => bar.chords[0]!.symbol)).toEqual(['Am', 'Dm', 'Am', 'Dm'])
})

/** Everything that a model does. */
const MODELS = ['meant', 'known', 'others', 'POST listen', 'POST write', 'POST chords']

test('a song is added when no model answers, and is completed later around what the band did to it', async ({ page, context }) => {
  const { db, asked, added, chart } = await open(page, context)
  for (const what of MODELS) asked.busy.add(what)
  await field(page).fill('blue lamp')
  await page.getByRole('option').first().click()
  const status = row(page).getByRole('status')
  await expect(status).toContainText('Added, still without chords. Nobody could look them up just now.', { timeout: 30_000 })
  // It is on the setlist of everybody, with its words and its parts.
  expect(db.tables['setlist_items']).toHaveLength(3)
  expect(chart().map((part) => part.replace(/ \d+$/, ''))).toContain('Chorus')
  expect(db.tables['song_lyrics']!.at(-1)!['body']).toContain('Turn the lamp around')
  await row(page).getByRole('link').click()
  await expect(page.getByText('Turn the lamp around').first()).toBeVisible()
  await expect(page.getByText('Nobody could look up the chords of Blue Lamp yet.')).toBeVisible()

  // Somebody else writes something down meanwhile.
  Object.assign(added()!, { notes: 'Capo 2', version: Number(added()!['version']) + 1 })
  asked.busy.clear()
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('For the outro I had to guess, so look there first.')).toBeVisible({ timeout: 30_000 })
  expect(chart()).toEqual(['Intro 4 Dm', 'Verse 1 8 Am', 'Chorus 8 F', 'Verse 2 8 Am', 'Chorus 8 F', 'Outro 4 E7'])
  expect(added()).toMatchObject({ notes: 'Capo 2', key: 'Am', tempo: 120 })
  await page.goto(GIG)
  await expect(row(page)).toContainText('not checked')
  expect(db.tables['songs']!.filter((song) => song['title'] === 'Blue Lamp')).toHaveLength(1)
})

test('what is missing is tried again when the app is opened the next time', async ({ page, context }) => {
  const { asked, chart } = await open(page, context)
  asked.busy.add('POST listen')
  await field(page).fill('blue lamp')
  await page.getByRole('option').first().click()
  await expect(row(page).getByRole('status')).toContainText('Nobody could listen to it just now, so its parts are a guess.', { timeout: 30_000 })
  expect(chart()[0]).not.toBe('')
  asked.busy.clear()
  await page.reload()
  await expect(row(page).getByRole('status')).toHaveText('Added. Have a look before you rely on it.', { timeout: 30_000 })
  expect(chart()).toEqual(['Intro 4 Dm', 'Verse 1 8 Am', 'Chorus 8 F', 'Verse 2 8 Am', 'Chorus 8 F', 'Outro 4 E7'])
})

test('a link and a wish work without anybody who understands them', async ({ page, context }) => {
  const { db, asked, added } = await open(page, context)
  asked.busy.add('meant')
  await field(page).fill('Add Blue Lamp live at the harbour')
  await expect(page.getByRole('option').first()).toContainText(LIVE.title)
  await field(page).fill(`https://youtu.be/${LIVE.id}`)
  await expect(page.getByRole('option')).toHaveCount(1)
  await expect(page.getByRole('option')).toContainText(LIVE.title)
  await page.getByRole('option').click()
  await expect(page.locator('[data-song]').nth(2).getByRole('status')).toContainText('Added.', { timeout: 30_000 })
  // By the name of the video, as far as that says it.
  expect(added()).toMatchObject({ artist: 'Nobody', tempo: 100, duration_seconds: 100 })
  expect(db.tables['song_lyrics']!.at(-1)!['body']).toContain('Turn the lamp around')
})

test('without a connection it says so, keeps the song, and tries again', async ({ page, context }) => {
  const { db } = await open(page, context)
  db.offline = true
  await field(page).fill('blue lamp')
  await page.getByRole('option').first().click()
  await expect(row(page).getByRole('button', { name: 'Try again' })).toBeVisible({ timeout: 20_000 })
  db.offline = false
  await row(page).getByRole('button', { name: 'Try again' }).click()
  await expect(row(page).getByRole('status')).toContainText('Added.')
  expect(db.tables['setlist_items']).toHaveLength(3)
})

test('only the band can add songs', async ({ page, context }) => {
  await backend(context, { joined: false })
  await page.goto(GIG)
  await expect(page.locator('[data-song]')).toHaveCount(2)
  await expect(page.getByRole('button', { name: /Add (a )?song/ })).toHaveCount(0)
  await page.keyboard.press('a')
  await expect(field(page)).toHaveCount(0)
})

test('with a keyboard, a letter opens it and Escape closes it', async ({ page, context }) => {
  await open(page, context)
  await field(page).fill('blue lamp')
  // Two songs, and the way to the videos.
  await expect(page.getByRole('option')).toHaveCount(3)
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('option').nth(1)).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Escape')
  await expect(field(page)).toHaveCount(0)
  await page.keyboard.press('a')
  await expect(field(page)).toBeFocused()
  await expect(field(page)).toHaveValue('')
})

test('the song page says what nobody heard, and one tap says that it is right', async ({ page, context }) => {
  const { added } = await open(page, context)
  await field(page).fill('blue lamp')
  await page.getByRole('option').first().click()
  await expect(row(page).getByRole('status')).toContainText('Added.')
  await row(page).getByRole('link').click()
  await expect(page.getByText('I wrote this down from the record. Nobody has checked it yet. The chords of the intro are looked up, not heard. For the outro I had to guess, so look there first.')).toBeVisible()
  await expect(page.locator('iframe')).toHaveCount(0)
  await page.getByRole('button', { name: 'It’s right' }).click()
  await expect(page.getByText('Nobody has checked it yet.')).toHaveCount(0)
  await expect.poll(() => added()!['tags']).toEqual([])
})

test('a recording gives every chord, and nothing is saved before somebody has looked', async ({ page, context }) => {
  const { chart } = await open(page, context)
  await field(page).fill('blue lamp')
  await page.getByRole('option').first().click()
  await expect(row(page).getByRole('status')).toContainText('Added.')
  await row(page).getByRole('link').click()
  await page.getByLabel('A recording of this song').setInputFiles(recording())
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeVisible({ timeout: 20_000 })
  expect(chart()[0]).toBe('Intro 4 Dm')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.locator('[data-dock] [role=status]')).toHaveText('Saved for the band')
  expect(chart()).toEqual(['Intro 4 Am', 'Verse 1 8 Am', 'Chorus 8 F', 'Verse 2 8 Am', 'Chorus 8 F', 'Outro 4 Am'])
})
