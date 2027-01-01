import type { BrowserContext, Page } from '@playwright/test'
import { backend, NUMBERS, signedIn } from './backend'
import { expect, test } from './fixtures'

const GIG = `/funky-monkey/${NUMBERS.gig}`
const SETLIST = `/funky-monkey/${NUMBERS.setlist}`
const songs = (page: Page) => page.locator('[data-song]')
const choice = (page: Page, name: 'Public' | 'Private') => page.getByRole('radiogroup', { name: 'Who can see the setlist' }).getByRole('radio', { name })
const SECRET = 'The band keeps this setlist to itself.'

async function member(page: Page, context: BrowserContext, options = {}) {
  const db = await backend(context, { joined: true, profile: true, ...options })
  await signedIn(context)
  return { db, visibility: () => db.tables['setlists']![0]!['visibility'] }
}
/** Somebody without an account, who is sent a link. */
async function guest(page: Page, context: BrowserContext) {
  const db = await backend(context, { joined: false })
  db.tables['setlists']![0]!['visibility'] = 'private'
  return db
}
/** Every song that was on a setlist on screen, for however short a time. */
async function watch(context: BrowserContext) {
  await context.addInitScript(() => {
    const seen: string[] = ((window as unknown as { seen: string[] }).seen = [])
    new MutationObserver(() => {
      for (const el of document.querySelectorAll('[data-song]')) seen.push(el.textContent)
    }).observe(document, { childList: true, subtree: true })
  })
}
const seen = (page: Page) => page.evaluate(() => (window as unknown as { seen: string[] }).seen)

test('the menu of the event makes its setlist private, and public again', async ({ page, context }) => {
  const { visibility } = await member(page, context)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.addInitScript(() => Object.defineProperty(navigator, 'share', { value: undefined }))
  await page.goto(GIG)
  await expect(songs(page)).toHaveCount(2)
  await expect(page.getByText('private', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Edit event' }).click()
  await expect(choice(page, 'Public')).toBeChecked()
  await choice(page, 'Private').click()
  // Nothing is different before it is saved.
  expect(visibility()).toBe('public')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect.poll(visibility).toBe('private')
  // The band has all of it, and sees that nobody else has.
  await expect(songs(page)).toHaveCount(2)
  const mark = page.getByRole('button', { name: 'Private. Change who can see the setlist' })
  await expect(mark).toBeVisible()
  await page.getByRole('button', { name: 'Share this setlist' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Only for the band' })).toBeVisible()
  await page.goto('/funky-monkey?tab=setlists')
  await expect(page.locator('main li')).toContainText('private')

  // The setlist has the same menu on its own page.
  await page.goto(SETLIST)
  await mark.click()
  await expect(choice(page, 'Private')).toBeChecked()
  await choice(page, 'Public').click()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect.poll(visibility).toBe('public')
  await expect(mark).toHaveCount(0)
})

test('without a connection it does not say that it is private', async ({ page, context }) => {
  const { db, visibility } = await member(page, context)
  await page.goto(GIG)
  await page.getByRole('button', { name: 'Edit event' }).click()
  await choice(page, 'Private').click()
  db.offline = true
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('No connection', { timeout: 20_000 })
  await expect(choice(page, 'Private')).toBeChecked()
  expect(visibility()).toBe('public')
  db.offline = false
  await page.getByRole('button', { name: 'Save' }).click()
  await expect.poll(visibility).toBe('private')
})

test('a new event can begin with a private one', async ({ page, context }) => {
  const { db } = await member(page, context)
  await page.goto('/funky-monkey?tab=events')
  await page.getByRole('button', { name: 'New event' }).click()
  await page.getByLabel('Title').fill('Secret Show')
  await expect(choice(page, 'Public')).toBeChecked()
  await choice(page, 'Private').click()
  await page.getByRole('button', { name: 'Make the event' }).click()
  await expect(page.getByRole('heading', { name: 'Secret Show' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Private/ })).toBeVisible()
  expect(db.tables['setlists']!.map((setlist) => setlist['visibility'])).toEqual(['public', 'private'])
})

test('an event without a setlist gets one when it is to be private', async ({ page, context }) => {
  const { db } = await member(page, context)
  db.tables['events']![0]!['setlist_id'] = null
  await page.goto(GIG)
  await expect(page.getByText('Nothing on this setlist yet.')).toBeVisible()
  await page.getByRole('button', { name: 'Edit event' }).click()
  await choice(page, 'Private').click()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('button', { name: /^Private/ })).toBeVisible()
  expect(db.tables['setlists']!.at(-1)).toMatchObject({ visibility: 'private', title: 'The Gig', id: db.tables['events']![0]!['setlist_id'] })
})

test('guests see the event and can answer, but not what is played', async ({ page, context }) => {
  await guest(page, context)
  await page.goto(GIG)
  await expect(page.getByRole('heading', { name: 'The Gig' })).toBeVisible()
  await expect(page.getByText('Club')).toBeVisible()
  await expect(page.getByText('Are you coming?')).toBeVisible()
  await expect(page.getByText(SECRET)).toBeVisible()
  await expect(songs(page)).toHaveCount(0)
  // Nothing that is only about the songs, and nothing that says there are none.
  for (const gone of ['Runtime', 'Nothing on this setlist yet.']) await expect(page.getByText(gone)).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Printable|Share this setlist|^Private|Edit event/ })).toHaveCount(0)
  // By the side door neither: on paper, as the setlist alone, or from one of its songs to the next.
  await page.goto(`${GIG}/print`)
  await expect(page).toHaveURL(GIG)
  await expect(page.getByText(SECRET)).toBeVisible()
  await page.goto(SETLIST)
  await expect(page.getByRole('heading', { name: /couldn.t find that/ })).toBeVisible()
  await page.goto(`${GIG}/${NUMBERS.first}`)
  await expect(page).toHaveURL(`/funky-monkey/${NUMBERS.first}`)
  await expect(page.getByText('1 of 2')).toHaveCount(0)
  await page.goto('/funky-monkey')
  await expect(page.getByRole('tab', { name: 'Setlists' })).toHaveText('Setlists')
  await page.getByRole('tab', { name: 'Setlists' }).click()
  await expect(page.getByText('The band keeps its setlists to itself.')).toBeVisible()
  await expect(page.getByText('2 songs')).toHaveCount(0)
})

test('the copy that comes with the app does not give a private setlist away', async ({ page, context }) => {
  const db = await guest(page, context)
  db.tables['events']![0]!['slug'] = 'february'
  await watch(context)
  // The answer takes its time.
  await context.route(/rest\/v1\/bands/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 900))
    await route.fallback()
  })
  await page.goto('/funky-monkey/february')
  await expect(page.getByText(SECRET)).toBeVisible()
  expect(await seen(page)).toEqual([])
})

test('and neither does a band that went private altogether', async ({ page, context }) => {
  const db = await guest(page, context)
  db.tables['bands'] = db.tables['bands']!.filter((band) => band['slug'] !== 'funky-monkey')
  await watch(context)
  await page.goto('/funky-monkey/february')
  await expect(page.getByRole('heading', { name: /couldn.t find that/ })).toBeVisible()
  expect(await seen(page)).toEqual([])
})

test('a guest who has seen it loses sight of it once it is private', async ({ page, context }) => {
  const db = await backend(context, { joined: false })
  await page.goto(GIG)
  await expect(songs(page)).toHaveCount(2)
  db.tables['setlists']![0]!['visibility'] = 'private'
  await page.reload()
  await expect(page.getByText(SECRET)).toBeVisible()
  await expect(songs(page)).toHaveCount(0)
})

test('nothing of it stays on the device of a member who signs out', async ({ page, context }) => {
  const { db } = await member(page, context)
  db.tables['setlists']![0]!['visibility'] = 'private'
  await page.goto(GIG)
  await expect(songs(page)).toHaveCount(2)
  const kept = () => page.evaluate(() => (JSON.parse(localStorage.getItem('soundcheck:content:v1')!) as { concerts: Array<{ setlist: unknown[] }> }).concerts[0]!.setlist.length)
  expect(await kept()).toBe(2)
  await page.goto('/account')
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect.poll(kept).toBe(0)
  // `signedIn` puts the session back on every new page, so this one is left by a link.
  await page.evaluate(() => (history.pushState({}, '', '/funky-monkey'), dispatchEvent(new PopStateEvent('popstate'))))
  await page.getByRole('link', { name: 'The Gig' }).first().click()
  await expect(page.getByText(SECRET)).toBeVisible()
  await expect(songs(page)).toHaveCount(0)
})
