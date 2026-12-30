import type { BrowserContext, CDPSession, Page } from '@playwright/test'
import { backend, NUMBERS, signedIn } from './backend'
import { expect, test } from './fixtures'

const GIG = `/funky-monkey/${NUMBERS.gig}`
const rows = (page: Page) => page.locator('[data-row]')
const order = (page: Page) => page.locator('[data-row] h3').allInnerTexts()
const note = (page: Page) => page.getByRole('status').filter({ hasText: /Moved|put back/ })

async function open(page: Page, context: BrowserContext, { joined = true } = {}) {
  const db = await backend(context, { joined })
  const { tables } = db
  // Four songs, close together as they were written before anybody could move them. The second runs into the third.
  for (const [i, name] of ['Third', 'Fourth'].entries()) {
    tables['songs']!.push({ ...tables['songs']![1]!, id: `s${i + 3}`, number: NUMBERS.second + 1 + i, slug: name.toLowerCase(), title: `${name} Song` })
    tables['setlist_items']!.push({ ...tables['setlist_items']![1]!, id: `i${i + 2}`, position: i + 2, song_id: `s${i + 3}` })
  }
  tables['setlist_items']![1]!['segue'] = true
  if (joined) await signedIn(context)
  await page.goto(GIG)
  await expect(rows(page)).toHaveCount(4)
  const stored = () => tables['setlist_items']!.toSorted((a, b) => Number(a['position']) - Number(b['position'])).map((item) => String(item['song_id'])).join(' ')
  return { db, stored }
}
const middle = async (page: Page, i: number) => {
  const box = (await rows(page).nth(i).boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}
const touch = (cdp: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] })

test('a finger that rests on a song takes it along', async ({ page, context }) => {
  const { stored } = await open(page, context)
  await rows(page).first().scrollIntoViewIfNeeded()
  const cdp = await context.newCDPSession(page)
  const [from, to] = [await middle(page, 0), await middle(page, 3)]
  await touch(cdp, 'touchStart', from)
  await expect(page.locator('[data-held]')).toHaveCount(1)
  for (let i = 1; i <= 8; i++) await touch(cdp, 'touchMove', { x: from.x, y: from.y + ((to.y - from.y + 20) * i) / 8 })
  await touch(cdp, 'touchEnd')
  await expect(note(page)).toContainText('Moved First Song.')
  expect(await order(page)).toEqual(['Second Song', 'Third Song', 'Fourth Song', 'First Song'])
  await expect.poll(stored).toBe('s2 s3 s4 s1')
  // It was dragged, not opened.
  await expect(page).toHaveURL(GIG)
  await page.reload()
  await expect(rows(page).last()).toContainText('First Song')
})

test('a short touch still opens a song, and a swipe still scrolls', async ({ page, context }) => {
  const { stored } = await open(page, context)
  await rows(page).first().scrollIntoViewIfNeeded()
  const cdp = await context.newCDPSession(page)
  const from = await middle(page, 1)
  await touch(cdp, 'touchStart', from)
  for (let i = 1; i <= 5; i++) await touch(cdp, 'touchMove', { x: from.x, y: from.y - 25 * i })
  await page.waitForTimeout(400)
  await expect(page.locator('[data-held]')).toHaveCount(0)
  await touch(cdp, 'touchEnd')
  expect(stored()).toBe('s1 s2 s3 s4')
  await rows(page).nth(1).tap()
  await expect(page).toHaveURL(`${GIG}/${NUMBERS.second}`)
})

test('a mouse drags it, two songs that ran into each other let go, and Undo puts all of it back', async ({ page, context }) => {
  const { db, stored } = await open(page, context)
  await rows(page).first().scrollIntoViewIfNeeded()
  const [from, to] = [await middle(page, 1), await middle(page, 3)]
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y + 10, { steps: 6 })
  await page.mouse.up()
  await expect(note(page)).toContainText('Moved Second Song. It no longer runs straight on.')
  await expect.poll(stored).toBe('s1 s3 s4 s2')
  await expect.poll(() => db.tables['setlist_items']!.find((item) => item['id'] === 'i1')!['segue']).toBe(false)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect.poll(stored).toBe('s1 s2 s3 s4')
  await expect.poll(() => db.tables['setlist_items']!.find((item) => item['id'] === 'i1')!['segue']).toBe(true)
  expect(await order(page)).toEqual(['First Song', 'Second Song', 'Third Song', 'Fourth Song'])
})

test('Escape puts it down where it was', async ({ page, context }) => {
  const { stored } = await open(page, context)
  await rows(page).first().scrollIntoViewIfNeeded()
  const [from, to] = [await middle(page, 0), await middle(page, 2)]
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y + 10, { steps: 4 })
  await expect(page.locator('[data-held]')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-held]')).toHaveCount(0)
  await page.mouse.up()
  expect(await order(page)).toEqual(['First Song', 'Second Song', 'Third Song', 'Fourth Song'])
  expect(stored()).toBe('s1 s2 s3 s4')
})

test('with a keyboard, Alt and an arrow move the song that has the focus', async ({ page, context }) => {
  const { stored } = await open(page, context)
  await rows(page).first().getByRole('link').focus()
  await page.keyboard.press('Alt+ArrowDown')
  await page.keyboard.press('Alt+ArrowDown')
  await expect(rows(page).nth(2).getByRole('link')).toBeFocused()
  await expect.poll(stored).toBe('s2 s3 s1 s4')
})

test('without a connection the old order comes back, and it says why', async ({ page, context }) => {
  const { db, stored } = await open(page, context)
  db.offline = true
  await rows(page).first().getByRole('link').focus()
  await page.keyboard.press('Alt+ArrowDown')
  await expect(note(page)).toContainText('The order was put back.', { timeout: 20_000 })
  expect(await order(page)).toEqual(['First Song', 'Second Song', 'Third Song', 'Fourth Song'])
  expect(stored()).toBe('s1 s2 s3 s4')
})

test('guests cannot move anything', async ({ page, context }) => {
  const { stored } = await open(page, context, { joined: false })
  await rows(page).first().getByRole('link').focus()
  await page.keyboard.press('Alt+ArrowDown')
  const from = await middle(page, 0)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x, from.y + 160, { steps: 4 })
  await expect(page.locator('[data-held]')).toHaveCount(0)
  await page.mouse.up()
  expect(stored()).toBe('s1 s2 s3 s4')
})
