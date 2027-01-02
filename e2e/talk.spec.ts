import type { BrowserContext, Page } from '@playwright/test'
import { backend, signedIn } from './backend'
import { expect, test } from './fixtures'
import { services, type Reply } from './services'

test.describe.configure({ timeout: 60_000 })

const SONG = '/funky-monkey/gig/first'
const chat = (page: Page) => page.getByRole('complementary', { name: 'Chat about First Song' })
const field = (page: Page) => chat(page).getByRole('textbox', { name: 'Ask or change something' })
const sections = (db: Awaited<ReturnType<typeof backend>>) => (db.song['chart'] as { sections: Array<{ id: string; label: string; bars: unknown[] }> }).sections
const call = (name: string, args: Record<string, unknown>): Reply[number] => ({ call: { name, arguments: args } })

async function open(page: Page, context: BrowserContext) {
  const db = await backend(context, { joined: true })
  const asked = await services(context)
  await signedIn(context)
  await page.goto(SONG)
  await page.getByRole('button', { name: 'Ask or change something' }).click()
  await expect(chat(page)).toBeVisible()
  const tell = async (text: string, ...replies: Reply[]) => {
    asked.replies.push(...replies)
    await field(page).fill(text)
    await page.keyboard.press('Enter')
  }
  return { db, asked, tell }
}

test('a sentence changes the song, marked on the page, and nobody else sees it before it is saved', async ({ page, context }) => {
  const { db, asked, tell } = await open(page, context)
  const [first, second, ...rest] = sections(db)
  await tell('the first part is too much, and put a drum break at the end', [
    { say: 'Took it out. ' }, call('remove_sections', { sections: [first!.id] }), call('add_section', { label: 'Drum break', after: rest.at(-1)!.id, chords: '| Am | Am |' }),
  ], [{ say: 'The drum break comes last now.' }])
  await expect(chat(page).getByText('The drum break comes last now.')).toBeVisible()
  await expect(page.locator(`[data-section="${first!.id}"]`)).toHaveCount(0)
  await expect(page.locator('[data-section="drum-break"]')).toHaveCount(1)
  await expect(chat(page).getByRole('status')).toHaveText('2 changes, not saved yet')
  expect(db.saves).toBe(0)
  // It hears how it went, and sees the song as it is by then.
  expect(asked.told[0]!.song).toContain(`[${first!.id}]`)
  expect(asked.told[1]!.song).not.toContain(`[${first!.id}] `)
  expect(asked.told[1]!.turns.at(-1)!.results!.map((r) => r.name)).toEqual(['remove_sections', 'add_section'])

  await chat(page).getByRole('button', { name: 'Save' }).click()
  await expect.poll(() => db.saves).toBe(1)
  expect(sections(db).map((s) => s.label)).toEqual([second!.label, ...rest.map((s) => s.label), 'Drum break'])
  await expect(chat(page).getByRole('button', { name: 'Save' })).toHaveCount(0)
})

test('it can be taken back in one go, however many things it did', async ({ page, context }) => {
  const { db, tell } = await open(page, context)
  const ids = sections(db).map((s) => s.id)
  await tell('only the first two', [call('remove_sections', { sections: ids.slice(2) }), call('set_song', { tempo: 90 })], [{ say: 'Only those two are left.' }])
  await expect(chat(page).getByText('Only those two are left.')).toBeVisible()
  await expect(page.locator('[data-section]')).toHaveCount(2)
  await chat(page).getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('[data-section]')).toHaveCount(ids.length)
  await expect(chat(page).getByRole('button', { name: 'Save' })).toHaveCount(0)
  expect(db.saves).toBe(0)
})

test('what cannot be done is said, and changes nothing', async ({ page, context }) => {
  const { asked, tell } = await open(page, context)
  await tell('take out the kazoo solo', [call('remove_sections', { sections: ['kazoo-solo'] })], [{ say: 'There is no kazoo solo in it.' }])
  await expect(chat(page).getByText('There is no kazoo solo in it.')).toBeVisible()
  expect(asked.told[1]!.turns.at(-1)!.results![0]!.said).toContain('It did not work')
  await expect(chat(page).getByRole('button', { name: 'Save' })).toHaveCount(0)
})

test('it says when nobody answers, and asks again; and it can be stopped', async ({ page, context }) => {
  const { asked, tell } = await open(page, context)
  asked.busy.add('POST talk')
  await tell('how does it begin?')
  await expect(chat(page).getByText('It is busy. Try again in a moment.')).toBeVisible()
  asked.busy.clear()
  asked.replies.push([{ say: 'With a guitar.' }])
  await chat(page).getByRole('button', { name: 'Try again' }).click()
  await expect(chat(page).getByText('With a guitar.')).toBeVisible()
  await expect(chat(page).getByText('It is busy.')).toHaveCount(0)

  asked.thinks = true
  await tell('and how does it end?')
  await chat(page).getByRole('button', { name: 'Stop' }).click()
  await expect(chat(page).getByRole('button', { name: 'Send' })).toBeVisible()
  asked.thinks = false
  // What was said stays when it is closed.
  await chat(page).getByRole('button', { name: 'Close the chat' }).click()
  await expect(chat(page)).toHaveCount(0)
  await page.keyboard.press('/')
  await expect(chat(page).getByText('and how does it end?')).toBeVisible()
})

test('something said while the song is still being written waits for the end of it', async ({ page, context }) => {
  await backend(context, { joined: true })
  const asked = await services(context)
  await signedIn(context)
  asked.hold = true
  await page.goto('/funky-monkey/gig')
  await page.getByRole('button', { name: 'Add song' }).click()
  await page.getByRole('combobox').fill('blue lamp')
  await page.getByRole('option').first().click()
  await page.locator('[data-song=blue-lamp]').getByRole('link').click()
  await page.getByRole('button', { name: 'Ask or change something' }).click()
  const panel = page.getByRole('complementary', { name: 'Chat about Blue Lamp' })
  await expect(panel.getByText('You can already tell me what should be different.')).toBeVisible()
  asked.replies.push([call('remove_sections', { sections: ['outro'] })], [{ say: 'The outro is gone.' }])
  await panel.getByRole('textbox').fill('no outro')
  await page.keyboard.press('Enter')
  await expect(panel.getByText('Still listening to the song.')).toBeVisible()
  expect(asked.told).toHaveLength(0)
  asked.hold = false
  await expect(panel.getByText('The outro is gone.')).toBeVisible({ timeout: 30_000 })
  await expect(page.locator('[data-section]')).toHaveCount(5)
})

test('on a wide screen it sits next to the song, and can take more room', async ({ page, context }) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  const { tell } = await open(page, context)
  await expect(field(page)).toBeFocused()
  const width = async () => (await chat(page).boundingBox())!.width
  const narrow = await width()
  await chat(page).getByRole('button', { name: 'Larger' }).click()
  await expect.poll(width).toBeGreaterThan(narrow + 150)
  // The song makes room while the chat grows, so both are looked at together until they have found their places.
  const between = async () => {
    const song = (await page.locator('[data-section]').first().boundingBox())!
    return (await chat(page).boundingBox())!.x - (song.x + song.width)
  }
  await expect.poll(between).toBeGreaterThan(-1)
  // The keys of the page are letters here.
  await tell('e a / c', [{ say: 'Fine.' }])
  await expect(chat(page).getByText('Fine.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(chat(page)).toHaveCount(0)
})

test('guests have no chat', async ({ page, context }) => {
  await backend(context, { joined: false })
  await page.goto(SONG)
  await expect(page.locator('[data-section]').first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ask or change something' })).toHaveCount(0)
  await page.keyboard.press('/')
  await expect(page.getByRole('complementary')).toHaveCount(0)
})
