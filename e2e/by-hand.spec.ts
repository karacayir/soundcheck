import type { BrowserContext, Page } from '@playwright/test'
import type { ChartDoc } from '../src/features/music/chart-schema.ts'
import { backend, NUMBERS, signedIn } from './backend'
import { expect, test } from './fixtures'
import { recording, services } from './services'

/** The two ways to add a song that need no search: a blank chart, and a recording. */

test.describe.configure({ timeout: 60_000 })

const GIG = '/funky-monkey/gig'
const row = (page: Page, title: string) => page.locator('[data-song]').filter({ hasText: title })
const field = (page: Page) => page.getByRole('combobox')
const sheet = (page: Page) => page.getByLabel('Words and chords')
const save = (page: Page) => page.getByRole('button', { name: 'Save', exact: true })
const upload = (page: Page, file: ReturnType<typeof recording>) => page.getByLabel('A recording of the song').setInputFiles(file)

const PASTED = `[Verse 1]
Am          F
Walking down the harbour road
C           G
Carrying a heavy load

[Chorus]
F      G      Am
Turn the lamp around
`

async function open(page: Page, context: BrowserContext) {
  const db = await backend(context, { joined: true })
  const asked = await services(context)
  await signedIn(context)
  await page.goto(GIG)
  await page.getByRole('button', { name: 'Add song' }).click()
  await expect(field(page)).toBeVisible()
  const song = (title: string) => db.tables['songs']!.findLast((one) => one['title'] === title)
  const chart = (title: string) =>
    ((song(title)?.['chart'] as ChartDoc | undefined)?.sections ?? []).map((s) => `${s.label}: ${s.bars.map((bar) => bar.chords.map((c) => c.symbol).join(' ')).join(' | ')}`)
  return { db, asked, song, chart }
}
/** Without the songs that are asked for anyway while somebody types. */
const models = (asked: { asked: string[] }) => asked.asked.filter((what) => what !== 'songs')

test.describe('a blank chart', () => {
  test('takes a title, and then a pasted song, without asking anybody about it', async ({ page, context }) => {
    const { db, asked, song, chart } = await open(page, context)
    await page.getByRole('button', { name: 'Blank chart' }).click()
    await expect(field(page)).toBeFocused()
    // There is nothing to add without a name.
    await page.keyboard.press('Enter')
    await expect(page.getByRole('option')).toHaveCount(0)
    await field(page).fill('  Harbour   Road ')
    await page.keyboard.press('Enter')

    await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Harbour Road')
    await expect(page).not.toHaveURL(/edit/)
    await sheet(page).fill(PASTED)
    await page.getByRole('button', { name: 'Make the chart' }).click()
    await expect(sheet(page)).toHaveCount(0)
    await save(page).click()
    await expect(page.locator('[data-dock] [role=status]')).toHaveText('Saved for the band')

    expect(song('Harbour Road')).toMatchObject({ artist: null, tags: [] })
    expect(chart('Harbour Road')).toEqual(['Verse 1: Am | F | C | G', 'Chorus: F | G | Am'])
    expect(db.tables['song_lyrics']!.at(-1)!['body']).toBe('[Verse 1]\nWalking down the harbour road\nCarrying a heavy load\n\n[Chorus]\nTurn the lamp around')
    expect(db.tables['setlist_items']!.at(-1)).toMatchObject({ position: 2, song_id: song('Harbour Road')!['id'] })
    expect(asked.asked).toEqual([])
    // On the setlist it is a song like any other.
    await page.goBack()
    await expect(row(page, 'Harbour Road')).toBeVisible()
    await expect(row(page, 'Harbour Road').getByRole('status')).toHaveCount(0)
    await expect(row(page, 'Harbour Road')).not.toContainText('not checked')
  })

  test('can begin with the chords', async ({ page, context }) => {
    const { chart } = await open(page, context)
    await field(page).fill('Jam in E')
    await page.getByRole('button', { name: 'Blank chart' }).first().click()
    // What was typed comes along.
    await expect(field(page)).toHaveValue('Jam in E')
    await page.getByRole('option').first().click()
    await page.getByRole('button', { name: 'Start with the chords' }).click()
    await page.getByRole('button', { name: 'Add Verse 1' }).click()
    await expect(page.locator('[data-score]')).toContainText('Verse 1')
    await save(page).click()
    await expect.poll(() => chart('Jam in E')).toEqual(['Verse 1:  |  |  | '])
  })

  test('is there at once without a connection, and saves what was written when there is one', async ({ page, context }) => {
    const { db, song, chart } = await open(page, context)
    db.offline = true
    await page.getByRole('button', { name: 'Blank chart' }).click()
    await field(page).fill('Cellar Song')
    await page.keyboard.press('Enter')
    await expect(sheet(page)).toBeVisible({ timeout: 2000 })
    await sheet(page).fill(PASTED)
    await page.getByRole('button', { name: 'Make the chart' }).click()
    await save(page).click()
    await expect(page.locator('[data-dock]')).toContainText('This saves by itself once there is one.', { timeout: 15_000 })
    expect(song('Cellar Song')).toBeUndefined()

    // The app is closed, and opened again with wifi.
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    db.offline = false
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect.poll(() => chart('Cellar Song'), { timeout: 30_000 }).toEqual(['Verse 1: Am | F | C | G', 'Chorus: F | G | Am'])
    expect(db.tables['songs']!.filter((one) => one['title'] === 'Cellar Song')).toHaveLength(1)
    expect(db.tables['setlist_items']).toHaveLength(3)
  })

  test('says on the setlist when it is not there yet, and can be taken off again', async ({ page, context }) => {
    const { db, song } = await open(page, context)
    db.offline = true
    await page.getByRole('button', { name: 'Blank chart' }).click()
    await field(page).fill('Cellar Song')
    await page.keyboard.press('Enter')
    await sheet(page).fill('One line')
    await save(page).click()
    await expect(page.locator('[data-dock]')).toContainText('No connection', { timeout: 15_000 })
    await page.goBack()
    await expect(row(page, 'Cellar Song').getByRole('status')).toContainText('No connection')
    // Its page lets them go on writing all the same.
    await row(page, 'Cellar Song').getByRole('link').click()
    await page.getByRole('button', { name: 'Write it down' }).click()
    await expect(sheet(page)).toHaveValue('One line')
    await page.goBack()
    await row(page, 'Cellar Song').getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(row(page, 'Cellar Song')).toHaveCount(0)
    // What was to be saved in it does not come back either.
    db.offline = false
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await page.waitForTimeout(500)
    expect(await page.evaluate(() => localStorage.getItem('soundcheck:edits:v2'))).toBe('{}')
    expect(db.saves).toBe(0)
    await page.reload()
    await expect(page.locator('[data-song]')).toHaveCount(2)
    expect(song('Cellar Song')).toBeUndefined()
  })

  test('shows when the band has one with this name, and may have it all the same', async ({ page, context }) => {
    const { db } = await open(page, context)
    await page.getByRole('button', { name: 'Blank chart' }).click()
    await field(page).fill('first song')
    await expect(page.getByRole('option')).toHaveCount(2)
    await expect(page.getByRole('option').nth(1)).toContainText('on this setlist')
    await page.keyboard.press('Enter')
    await expect(sheet(page)).toBeVisible()
    await expect.poll(() => db.tables['songs']).toHaveLength(3)
    expect(db.tables['songs']!.at(-1)!['slug']).toMatch(/^first-song-[0-9a-f]{8}$/)
  })

  test('is not lost when somebody leaves before saving', async ({ page, context }) => {
    await open(page, context)
    await page.getByRole('button', { name: 'Blank chart' }).click()
    await field(page).fill('Half a Song')
    await page.keyboard.press('Enter')
    await sheet(page).fill('Only one line so far')
    await page.goBack()
    await row(page, 'Half a Song').getByRole('link').click()
    await expect(page.getByText('Nothing is written down yet.')).toBeVisible()
    await page.getByRole('button', { name: 'Write it down' }).click()
    await expect(sheet(page)).toHaveValue('Only one line so far')
  })

  test('goes into the songs of the band and of a musician as well', async ({ page, context }) => {
    const { db, song } = await open(page, context)
    await page.goto('/funky-monkey')
    await page.getByRole('button', { name: /Add (a )?song/ }).first().click()
    await page.getByRole('button', { name: 'Blank chart' }).click()
    await field(page).fill('For Later')
    await page.keyboard.press('Enter')
    await expect(sheet(page)).toBeVisible()
    await expect.poll(() => song('For Later')).toBeTruthy()
    expect(db.tables['setlist_items']).toHaveLength(2)
  })

  test('tells a guest only that there is nothing', async ({ page, context }) => {
    const db = await backend(context, { joined: false })
    Object.assign(db.tables['songs']![0]!, { chart: { sections: [], cues: [] } })
    await page.goto(`/funky-monkey/${NUMBERS.first}`)
    await expect(page.getByText(/Nobody has added/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Write it down' })).toHaveCount(0)
  })
})

test.describe('a recording', () => {
  test('becomes a new song, by the name of its file', async ({ page, context }) => {
    const { asked, song, chart } = await open(page, context)
    let lookedUp = 0
    page.on('request', (request) => void (lookedUp += Number(request.url().includes('lrclib'))))
    await upload(page, recording('03 - Us - Harbour Road.wav'))
    await expect(field(page)).toHaveValue('Harbour Road')
    await expect(page.getByText('1:20')).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(row(page, 'Harbour Road').getByRole('status')).toHaveText('Added, without its words. Have a look before you rely on it.', { timeout: 20_000 })

    expect(song('Harbour Road')).toMatchObject({ artist: null, key: 'Am', tempo: 120, duration_seconds: 80, tags: ['unchecked'] })
    expect(song('Harbour Road')!['links']).not.toHaveProperty('youtube')
    expect(chart('Harbour Road').map((part) => part.split(':')[0])).toEqual(['Intro', 'Verse 1', 'Chorus', 'Verse 2', 'Chorus', 'Outro'])
    // Other people's songs with the same name have other words.
    expect(lookedUp).toBe(0)
    expect(models(asked)).toEqual(expect.arrayContaining(['POST recording', 'POST listen', 'POST chords']))
    await row(page, 'Harbour Road').getByRole('link').click()
    await expect(page.getByText('I wrote this down from the recording that somebody in the band uploaded.')).toBeVisible()
  })

  test('of a song from a record gets its words and its artist', async ({ page, context }) => {
    const { db, song } = await open(page, context)
    await field(page).fill('blue lamp')
    await upload(page, recording())
    // What was typed comes along, since this file has no name to speak of.
    await expect(field(page)).toHaveValue('blue lamp')
    await page.getByRole('option').filter({ hasText: 'Nobody' }).click()
    await expect(row(page, 'Blue Lamp').getByRole('status')).toContainText('Added.', { timeout: 20_000 })
    expect(song('Blue Lamp')).toMatchObject({ artist: 'Nobody', duration_seconds: 80 })
    expect(db.tables['song_lyrics']!.at(-1)!['body']).toContain('Turn the lamp around')
  })

  test('of a song that the band has changes nothing before somebody has looked', async ({ page, context }) => {
    const { db, song } = await open(page, context)
    const before = JSON.stringify(song('First Song'))
    await upload(page, recording('First Song.wav'))
    await expect(page.getByRole('option').first()).toContainText('You see what would change first.')
    await page.keyboard.press('Enter')
    await expect(save(page)).toBeVisible({ timeout: 20_000 })
    expect(JSON.stringify(song('First Song'))).toBe(before)
    expect(db.tables['songs']).toHaveLength(2)
    await save(page).click()
    await expect.poll(() => (song('First Song')!['chart'] as ChartDoc).sections.map((s) => s.label)).toEqual(['Intro', 'Verse 1', 'Chorus', 'Verse 2', 'Chorus', 'Outro'])
  })

  test('that cannot be used says why before anything is added', async ({ page, context }) => {
    const { db, asked } = await open(page, context)
    await upload(page, { name: 'Notes.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('this is no music') })
    await expect(page.getByRole('status')).toContainText('no sound that the app can read', { timeout: 15_000 })
    await expect(page.getByRole('option')).toHaveCount(0)
    await upload(page, recording('All of it.wav', 16 * 60))
    await expect(page.getByRole('status')).toContainText('longer than 15 minutes')
    await expect(page.getByRole('option')).toHaveCount(0)
    await upload(page, recording('Harbour Road.wav'))
    await expect(field(page)).toHaveValue('Harbour Road')
    await expect(page.getByRole('option').first()).toContainText('A new song, from this recording')
    expect(models(asked)).toEqual([])
    expect(db.tables['songs']).toHaveLength(2)
  })

  test('is added as well when everybody is busy, and is not asked for a second time', async ({ page, context }) => {
    const { asked, db, chart } = await open(page, context)
    asked.busy.add('POST recording')
    await upload(page, recording('Harbour Road.wav'))
    await page.keyboard.press('Enter')
    const status = row(page, 'Harbour Road').getByRole('status')
    await expect(status).toHaveText('Added, but still empty. The recording could not be read just now. The app tries again by itself.', { timeout: 30_000 })
    expect(db.tables['setlist_items']).toHaveLength(3)
    asked.busy.clear()
    await row(page, 'Harbour Road').getByRole('button', { name: 'Try again' }).click()
    await expect(status).toHaveText('Added, without its words. Have a look before you rely on it.', { timeout: 20_000 })
    expect(chart('Harbour Road')).toHaveLength(6)
  })

  test('goes on being sent after the app was closed', async ({ page, context }) => {
    const { asked, db, chart } = await open(page, context)
    asked.sends = true
    await upload(page, recording('Harbour Road.wav'))
    await page.keyboard.press('Enter')
    await expect(row(page, 'Harbour Road').getByRole('status')).toContainText('Sending the recording')
    await expect.poll(() => db.tables['setlist_items']).toHaveLength(3)
    await page.reload()
    await expect(row(page, 'Harbour Road').getByRole('status')).toContainText('Sending the recording')
    asked.sends = false
    await expect(row(page, 'Harbour Road').getByRole('status')).toHaveText('Added, without its words. Have a look before you rely on it.', { timeout: 20_000 })
    expect(chart('Harbour Road')).toHaveLength(6)
    expect(db.tables['songs']!.filter((one) => one['title'] === 'Harbour Road')).toHaveLength(1)
  })

  test('can be taken back while it is sent, and nobody listens to it then', async ({ page, context }) => {
    const { asked, song } = await open(page, context)
    asked.sends = true
    await upload(page, recording('Harbour Road.wav'))
    await page.keyboard.press('Enter')
    await expect.poll(() => song('Harbour Road')).toBeTruthy()
    await row(page, 'Harbour Road').getByRole('button', { name: 'Undo' }).click()
    await expect(row(page, 'Harbour Road')).toHaveCount(0)
    await expect.poll(() => song('Harbour Road')!['archived_at']).not.toBeNull()
    asked.sends = false
    await page.waitForTimeout(1500)
    expect(asked.asked).not.toContain('POST listen')
    expect(asked.asked).not.toContain('POST chords')
  })

  test('can be dropped on the window', async ({ page, context }) => {
    await open(page, context)
    const { name, mimeType, buffer } = recording('Harbour Road.wav', 5)
    const data = await page.evaluateHandle(
      ({ name, mimeType, base64 }) => {
        const held = new DataTransfer()
        held.items.add(new File([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], name, { type: mimeType }))
        return held
      },
      { name, mimeType, base64: buffer.toString('base64') },
    )
    await page.getByRole('dialog', { name: 'Add a song' }).dispatchEvent('drop', { dataTransfer: data })
    await expect(field(page)).toHaveValue('Harbour Road')
    await expect(page.getByRole('option').first()).toContainText('A new song, from this recording')
  })
})

test('with a keyboard, a step leads back to where it began', async ({ page, context }) => {
  await open(page, context)
  await field(page).fill('blue lamp')
  await expect(page.getByRole('option').first()).toBeVisible()
  const pill = page.getByRole('group', { name: 'Without looking it up' }).getByRole('button', { name: 'Blank chart' })
  await pill.focus()
  // It presses the button, and does not pick the song that is chosen in the list.
  await page.keyboard.press('Enter')
  await expect(field(page)).toHaveAttribute('aria-label', 'Title of the song')
  await field(page).fill('something else')
  await page.keyboard.press('Escape')
  await expect(field(page)).toHaveValue('blue lamp')
  await expect(field(page)).toBeFocused()
  await pill.click()
  await field(page).fill('')
  await page.keyboard.press('Backspace')
  await expect(field(page)).toHaveValue('blue lamp')
  await page.keyboard.press('Escape')
  await expect(field(page)).toHaveCount(0)
})
