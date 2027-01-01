import type { BrowserContext, CDPSession, Page } from '@playwright/test'
import { backend, NUMBERS, signedIn } from './backend'
import { expect, test } from './fixtures'
import { services } from './services'

const GIG = `/funky-monkey/${NUMBERS.gig}`
const ALL = ['First Song', 'Second Song', 'Third Song', 'Fourth Song']
const rows = (page: Page) => page.locator('[data-row]')
const titles = (page: Page) => page.locator('[data-row] h3')
const note = (page: Page) => page.getByRole('status').filter({ hasText: /Took|Deleted|Could not|Moved/ })
const listed = (page: Page) => page.locator('main li a')
const undo = (page: Page) => note(page).getByRole('button', { name: 'Undo' })

/** Four songs on a setlist. The second runs into the third, and somebody plays the first. */
async function open(page: Page, context: BrowserContext, { joined = true, to = GIG, /** On no setlist. */ free = '' } = {}) {
  const db = await backend(context, { joined, profile: joined })
  const { tables } = db
  for (const [i, name] of ['Third', 'Fourth'].entries()) {
    tables['songs']!.push({ ...tables['songs']![1]!, id: `s${i + 3}`, number: NUMBERS.second + 1 + i, slug: name.toLowerCase(), title: `${name} Song` })
    tables['setlist_items']!.push({ ...tables['setlist_items']![1]!, id: `i${i + 2}`, position: i + 2, song_id: `s${i + 3}` })
  }
  tables['setlist_items']![1]!['segue'] = true
  tables['setlist_items'] = tables['setlist_items']!.filter((item) => item['song_id'] !== free)
  if (joined) await signedIn(context)
  await page.goto(to)
  await expect(to === GIG ? rows(page) : listed(page)).toHaveCount(4)
  const inOrder = () => tables['setlist_items']!.toSorted((a, b) => Number(a['position']) - Number(b['position']))
  return {
    db,
    stored: () => inOrder().map((item) => `${String(item['song_id'])}${item['segue'] ? '>' : ''}`).join(' '),
    song: (id: string) => tables['songs']!.find((row) => row['id'] === id)!,
  }
}

const touch = (cdp: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] })
/** With one finger, which rests for a moment before it leaves: no flick. */
async function swipe(page: Page, row: ReturnType<Page['locator']>, { x = 0, y = 0, lift = true } = {}) {
  await row.scrollIntoViewIfNeeded()
  const box = (await row.boundingBox())!
  const from = { x: box.x + box.width * (x > 0 ? 0.3 : 0.85), y: box.y + box.height / 2 }
  const cdp = await page.context().newCDPSession(page)
  await touch(cdp, 'touchStart', from)
  for (let i = 1; i <= 6; i++) await touch(cdp, 'touchMove', { x: from.x + (x * i) / 6, y: from.y + (y * i) / 6 })
  await page.waitForTimeout(80)
  if (lift) await touch(cdp, 'touchEnd')
  return cdp
}
const SHORT = { x: -90 }
const LONG = { x: -300 }
const button = (row: ReturnType<Page['locator']>, word = 'Remove') => row.locator('.sc-away', { hasText: word })

test('a short swipe uncovers a button, which takes the song off the setlist and not out of the book', async ({ page, context }) => {
  const { db, stored, song } = await open(page, context)
  const first = rows(page).filter({ hasText: 'First Song' })
  await expect(button(first)).toBeHidden()
  await swipe(page, first, SHORT)
  await expect(button(first)).toBeInViewport()
  // Nothing has happened yet, and nothing was opened.
  expect(stored()).toBe('s1 s2> s3 s4')
  await expect(page).toHaveURL(GIG)
  await button(first).tap()
  await expect(titles(page)).toHaveText(ALL.slice(1))
  await expect(note(page)).toContainText('Took First Song off the setlist.')
  await expect.poll(stored).toBe('s2> s3 s4')
  expect(song('s1')).toMatchObject({ archived_at: null, slug: 'first' })
  // It is the same on the next phone, and the band still has it.
  await page.reload()
  await expect(titles(page)).toHaveText(ALL.slice(1))
  await page.goto('/funky-monkey')
  await expect(listed(page)).toHaveCount(4)
  expect(db.tables['setlist_lineup']).toHaveLength(0)
})

test('a long swipe is enough, and one Undo brings back all that went in a row', async ({ page, context }) => {
  const { db, stored } = await open(page, context)
  const before = structuredClone(db.tables['setlist_items'])
  await swipe(page, rows(page).filter({ hasText: 'Third Song' }), LONG)
  await expect(titles(page)).toHaveText(['First Song', 'Second Song', 'Fourth Song'])
  await expect(note(page)).toContainText('Took Third Song off the setlist. Second Song no longer runs straight on.')
  await swipe(page, rows(page).filter({ hasText: 'First Song' }), LONG)
  await expect(note(page)).toContainText('Took 2 songs off the setlist.')
  await expect(titles(page)).toHaveText(['Second Song', 'Fourth Song'])
  await expect.poll(stored).toBe('s2 s4')
  await undo(page).tap()
  await expect(titles(page)).toHaveText(ALL)
  await expect(note(page)).toBeHidden()
  await expect(rows(page).nth(1)).toContainText('segue')
  await expect.poll(stored).toBe('s1 s2> s3 s4')
  // The very same rows, with whoever plays them.
  const byId = (items: Record<string, unknown>[]) => items.map(({ id, song_id, segue, notes }) => ({ id, song_id, segue, notes })).toSorted((a, b) => String(a.id).localeCompare(String(b.id)))
  await expect.poll(() => byId(db.tables['setlist_items']!)).toEqual(byId(before!))
  await expect.poll(() => db.tables['setlist_lineup']).toHaveLength(1)
  expect(db.tables['setlist_lineup']).toMatchObject([{ item_id: 'i0', role_id: 'r1', member_id: 'm1', band_id: 'band-1', position: 0 }])
  await page.reload()
  await expect(titles(page)).toHaveText(ALL)
})

test('a swipe is not in the way of scrolling, opening and carrying', async ({ page, context }) => {
  const { stored } = await open(page, context)
  const second = rows(page).nth(1)
  // To the right there is nothing.
  await swipe(page, second, { x: 200 })
  await expect(button(second)).toBeHidden()
  // Up and down is the page's, also when it is not quite straight.
  await swipe(page, second, { x: -60, y: -150 })
  await expect(button(second)).toBeHidden()
  // A song that was picked up is carried, wherever it goes.
  await second.scrollIntoViewIfNeeded()
  const box = (await second.boundingBox())!
  const from = { x: box.x + box.width * 0.8, y: box.y + box.height / 2 }
  const cdp = await page.context().newCDPSession(page)
  await touch(cdp, 'touchStart', from)
  await expect(page.locator('[data-held]')).toHaveCount(1)
  for (let i = 1; i <= 6; i++) await touch(cdp, 'touchMove', { x: from.x - 50 * i, y: from.y })
  await expect(button(second)).toBeHidden()
  await touch(cdp, 'touchEnd')
  await expect(page.locator('[data-held]')).toHaveCount(0)
  expect(stored()).toBe('s1 s2> s3 s4')
  // And a touch opens it, as ever.
  await expect(page).toHaveURL(GIG)
  await second.tap()
  await expect(page).toHaveURL(`${GIG}/${NUMBERS.second}`)
})

test('a song that is pushed aside comes back with a touch anywhere, and nothing opens', async ({ page, context }) => {
  const { stored } = await open(page, context)
  const [first, third] = [rows(page).nth(0), rows(page).nth(2)]
  // On itself, on another song, and by pushing it back.
  await swipe(page, first, SHORT)
  await first.tap({ position: { x: 60, y: 30 } })
  await expect(button(first)).toBeHidden()
  await swipe(page, first, SHORT)
  await third.tap()
  await expect(button(first)).toBeHidden()
  await swipe(page, first, SHORT)
  await swipe(page, first, { x: 90 })
  await expect(button(first)).toBeHidden()
  // Only ever one of them.
  await swipe(page, first, SHORT)
  await swipe(page, third, SHORT)
  await expect(button(first)).toBeHidden()
  await expect(button(third)).toBeInViewport()
  await expect(page).toHaveURL(GIG)
  await page.keyboard.press('Escape')
  await expect(button(third)).toBeHidden()
  // Pushed far and brought back before the finger leaves: it stays.
  const cdp = await swipe(page, first, { ...LONG, lift: false })
  await expect(first.locator('[data-far]')).toHaveCount(1)
  const box = (await first.boundingBox())!
  for (const x of [0.4, 0.6, 0.84]) await touch(cdp, 'touchMove', { x: box.x + box.width * x, y: box.y + box.height / 2 })
  await page.waitForTimeout(80)
  await touch(cdp, 'touchEnd')
  await expect(button(first)).toBeHidden()
  expect(stored()).toBe('s1 s2> s3 s4')
  await first.tap()
  await expect(page).toHaveURL(`${GIG}/${NUMBERS.first}`)
})

test('without a connection the songs are back, and it says why', async ({ page, context }) => {
  const { db, stored } = await open(page, context)
  db.offline = true
  await swipe(page, rows(page).first(), LONG)
  await expect(titles(page)).toHaveText(ALL.slice(1))
  await expect(note(page)).toContainText('Could not take First Song off the setlist. No connection.', { timeout: 20_000 })
  await expect(titles(page)).toHaveText(ALL)
  await expect(undo(page)).toHaveCount(0)
  expect(stored()).toBe('s1 s2> s3 s4')
  // The same song can be tried again once there is one.
  db.offline = false
  await swipe(page, rows(page).first(), LONG)
  await expect.poll(stored).toBe('s2> s3 s4')
})

test('somebody else can have been faster, and somebody can have left the band', async ({ page, context }) => {
  const { db, stored } = await open(page, context)
  db.tables['setlist_items'] = db.tables['setlist_items']!.filter((item) => item['song_id'] !== 's1')
  await swipe(page, rows(page).first(), LONG)
  await expect(note(page)).toContainText('Took First Song off the setlist.')
  await page.waitForTimeout(300)
  await expect(note(page)).toContainText('Took First Song off the setlist.')
  // Undo means this one wants it there.
  await undo(page).tap()
  await expect.poll(stored).toBe('s1 s2> s3 s4')
  db.joined = false
  await swipe(page, rows(page).last(), LONG)
  await expect(note(page)).toContainText('Could not take Fourth Song off the setlist. You are not allowed to do that.')
  await expect(titles(page)).toHaveText(ALL)
  expect(stored()).toBe('s1 s2> s3 s4')
})

test('what somebody else changed in the meantime is still there after Undo', async ({ page, context }) => {
  const { db, stored } = await open(page, context)
  await swipe(page, rows(page).nth(1), LONG)
  await expect.poll(stored).toBe('s1 s3 s4')
  // The place is taken by another song by now, and there is no room next to it.
  const [item] = db.tables['setlist_items']!
  db.tables['songs']!.push({ ...db.tables['songs']![0]!, id: 's9', slug: 'ninth', number: 5550099, title: 'Ninth Song' })
  db.tables['setlist_items']!.push({ ...item!, id: 'i9', song_id: 's9', position: 1 })
  await undo(page).tap()
  await expect.poll(stored).toBe('s1 s2 s9 s3 s4')
  await page.reload()
  await expect(titles(page)).toHaveText(['First Song', 'Second Song', 'Ninth Song', 'Third Song', 'Fourth Song'])
})

test('the last song can go as well', async ({ page, context }) => {
  const { stored } = await open(page, context)
  for (const title of ALL) {
    await swipe(page, rows(page).filter({ hasText: title }), LONG)
    await expect(rows(page).filter({ hasText: title })).toHaveCount(0)
  }
  await expect(page.getByText('Nothing on this setlist yet.')).toBeVisible()
  await expect.poll(stored).toBe('')
  await expect(note(page)).toContainText('Took 4 songs off the setlist.')
  await undo(page).tap()
  await expect(titles(page)).toHaveText(ALL)
  await expect.poll(stored).toBe('s1 s2> s3 s4')
})

test('guests have rows that only open', async ({ page, context }) => {
  const { stored } = await open(page, context, { joined: false })
  await swipe(page, rows(page).first(), LONG)
  await expect(titles(page)).toHaveText(ALL)
  await expect(page.getByRole('button', { name: /Take .* off/ })).toHaveCount(0)
  await expect(page.getByText('Swipe it')).toHaveCount(0)
  await rows(page).first().getByRole('link').focus()
  await page.keyboard.press('Delete')
  await page.goto('/funky-monkey')
  await swipe(page, page.locator('main li').first(), LONG)
  await expect(listed(page)).toHaveCount(4)
  expect(stored()).toBe('s1 s2> s3 s4')
})

test.describe('a song that is still being added', () => {
  test.describe.configure({ timeout: 60_000 })

  test('leaves the setlist, and goes on filling in among the songs of the band', async ({ page, context }) => {
    const { db, stored } = await open(page, context)
    const asked = await services(context)
    asked.hold = true
    await page.getByRole('button', { name: 'Add song' }).click()
    await page.getByRole('combobox').fill('blue la')
    await expect(page.getByRole('option').first()).toContainText('Blue Lamp')
    await page.keyboard.press('Enter')
    const lamp = rows(page).filter({ hasText: 'Blue Lamp' })
    await expect(lamp.getByRole('status')).toContainText(/Looking|listen/)
    await swipe(page, lamp, LONG)
    await expect(lamp).toHaveCount(0)
    await expect.poll(stored).toBe('s1 s2> s3 s4')
    const added = () => db.tables['songs']!.find((song) => song['title'] === 'Blue Lamp')!
    asked.hold = false
    await expect.poll(() => added()['key']).toBe('Am')
    expect(added()).toMatchObject({ slug: 'blue-lamp', archived_at: null })
    expect(stored()).toBe('s1 s2> s3 s4')
    await page.reload()
    await expect(titles(page)).toHaveText(ALL)
    await page.goto('/funky-monkey')
    await expect(listed(page).filter({ hasText: 'Blue Lamp' })).toBeVisible()
  })

  test('comes back with Undo, and is there once', async ({ page, context }) => {
    const { db, stored } = await open(page, context)
    const asked = await services(context)
    asked.hold = true
    await page.getByRole('button', { name: 'Add song' }).click()
    await page.getByRole('combobox').fill('blue la')
    await expect(page.getByRole('option').first()).toContainText('Blue Lamp')
    await page.keyboard.press('Enter')
    const lamp = rows(page).filter({ hasText: 'Blue Lamp' })
    // At once, so that it meets the song on its way to the database.
    await swipe(page, lamp, LONG)
    await undo(page).tap()
    await expect(lamp).toHaveCount(1)
    asked.hold = false
    await expect(lamp.getByRole('status')).toContainText('Added.')
    const id = () => String(db.tables['songs']!.find((song) => song['title'] === 'Blue Lamp')!['id'])
    await expect.poll(stored).toBe(`s1 s2> s3 s4 ${id()}`)
    // Its own Undo still means: I did not want to add this.
    await lamp.getByRole('button', { name: 'Undo' }).tap()
    await expect(lamp).toHaveCount(0)
    await expect.poll(stored).toBe('s1 s2> s3 s4')
  })
})

test.describe('the songs of the band', () => {
  const row = (page: Page, title: string) => page.locator('main li').filter({ hasText: title })

  test('one that is on no setlist goes with a swipe, and comes back with Undo', async ({ page, context }) => {
    const { song } = await open(page, context, { to: '/funky-monkey', free: 's4' })
    await swipe(page, row(page, 'Fourth Song'), SHORT)
    await button(row(page, 'Fourth Song'), 'Delete').tap()
    await expect(row(page, 'Fourth Song')).toHaveCount(0)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(note(page)).toContainText('Deleted Fourth Song.')
    await expect(page.getByRole('tab', { name: 'Songs' })).toContainText('3')
    // Put away, and not destroyed. Its address is free for another one.
    await expect.poll(() => song('s4')['archived_at']).not.toBeNull()
    expect(song('s4')['slug']).toMatch(/^fourth-./)
    await undo(page).tap()
    await expect(row(page, 'Fourth Song')).toBeVisible()
    await expect.poll(() => song('s4')).toMatchObject({ archived_at: null, slug: 'fourth' })
    await page.reload()
    await expect(listed(page)).toHaveCount(4)
  })

  test('one that is on a setlist is only deleted after asking', async ({ page, context }) => {
    const { stored, song } = await open(page, context, { to: '/funky-monkey' })
    await swipe(page, row(page, 'Third Song'), LONG)
    const question = page.getByRole('dialog', { name: 'Delete Third Song?' })
    await expect(question).toContainText('It is on the setlist of The Gig, and goes from there too.')
    await question.getByRole('button', { name: 'Keep it' }).tap()
    await expect(question).toBeHidden()
    await expect(row(page, 'Third Song')).toBeVisible()
    await expect(button(row(page, 'Third Song'), 'Delete')).toBeHidden()
    expect(song('s3')['archived_at']).toBeNull()

    await swipe(page, row(page, 'Third Song'), LONG)
    await question.getByRole('button', { name: 'Delete song' }).tap()
    await expect(row(page, 'Third Song')).toHaveCount(0)
    await expect.poll(() => song('s3')['archived_at']).not.toBeNull()
    await page.goto(GIG)
    await expect(titles(page)).toHaveText(['First Song', 'Second Song', 'Fourth Song'])
    // Nothing runs into a song that is not there.
    await expect(rows(page).nth(1)).not.toContainText('segue')
    // The setlist remembers it, in case it comes back.
    expect(stored()).toBe('s1 s2> s3 s4')
  })

  test('from its own page, and Undo puts it back where it was played', async ({ page, context }) => {
    const { song } = await open(page, context)
    await page.goto(`${GIG}/${NUMBERS.second}`)
    await page.getByRole('button', { name: 'Edit song' }).click()
    await page.getByRole('button', { name: 'Delete this song' }).click()
    await page.getByRole('dialog', { name: 'Delete Second Song?' }).getByRole('button', { name: 'Delete song' }).click()
    await expect(page).toHaveURL(GIG)
    await expect(titles(page)).toHaveText(['First Song', 'Third Song', 'Fourth Song'])
    await expect(note(page)).toContainText('Deleted Second Song.')
    await expect.poll(() => song('s2')['archived_at']).not.toBeNull()
    await undo(page).click()
    await expect(titles(page)).toHaveText(ALL)
    await expect(rows(page).nth(1)).toContainText('segue')
    await expect.poll(() => song('s2')['archived_at']).toBeNull()
    // Back does not lead to where it was being deleted.
    await rows(page).nth(1).getByRole('link').click()
    await expect(page.getByRole('heading', { name: 'Second Song' })).toBeVisible()
  })

  test('what somebody had begun to change goes with it, and comes back with it', async ({ page, context }) => {
    const { song } = await open(page, context, { to: '/funky-monkey', free: 's4' })
    await page.goto(`/funky-monkey/${NUMBERS.second + 2}`)
    // Somebody had begun to change it, and never saved.
    await page.getByRole('button', { name: 'Edit song' }).click()
    await page.getByLabel('Artist').fill('Nobody at all')
    await page.getByRole('button', { name: 'Delete this song' }).click()
    await expect(page).toHaveURL('/funky-monkey')
    await expect.poll(() => song('s4')['archived_at']).not.toBeNull()
    expect(await page.evaluate(() => localStorage.getItem('soundcheck:edits:v2'))).toBe('{}')
    await undo(page).click()
    // With what was not saved yet.
    await expect.poll(() => page.evaluate(() => localStorage.getItem('soundcheck:edits:v2'))).toContain('Nobody at all')
  })

  test('another song can have its name by the time it comes back', async ({ page, context }) => {
    const { db, song } = await open(page, context, { to: '/funky-monkey', free: 's4' })
    await swipe(page, row(page, 'Fourth Song'), LONG)
    await expect.poll(() => song('s4')['archived_at']).not.toBeNull()
    const away = song('s4')['slug']
    db.tables['songs']!.push({ ...song('s1'), id: 's5', number: 5550088, slug: 'fourth', title: 'Fourth by Somebody Else' })
    await undo(page).tap()
    await expect.poll(() => song('s4')['archived_at']).toBeNull()
    // Each has an address of its own, and both are in the list.
    expect(song('s4')['slug']).toBe(away)
    expect(song('s5')['slug']).toBe('fourth')
    await expect(row(page, 'Fourth Song')).toHaveCount(1)
    await expect(row(page, 'Fourth by Somebody Else')).toHaveCount(1)
    await row(page, 'Fourth Song').getByRole('link').tap()
    await expect(page).toHaveURL(`/funky-monkey/${NUMBERS.second + 2}`)
    await expect(page.getByRole('heading', { name: 'Fourth Song' })).toBeVisible()
  })

  test('without a connection it stays', async ({ page, context }) => {
    const { db, song } = await open(page, context, { to: '/funky-monkey', free: 's4' })
    db.offline = true
    await swipe(page, row(page, 'Fourth Song'), LONG)
    await expect(note(page)).toContainText('Could not delete Fourth Song. No connection.', { timeout: 20_000 })
    await expect(row(page, 'Fourth Song')).toBeVisible()
    expect(song('s4')['archived_at']).toBeNull()
  })

  test('the songs of one person go the same way', async ({ page, context }) => {
    const db = await backend(context, { joined: false, profile: true })
    // Their book is theirs to change, whichever bands they are in.
    db.joined = true
    db.tables['songs']!.push({ ...db.tables['songs']![0]!, id: 'mine', band_id: 'book-1', slug: 'mine', number: 5550077, title: 'Kitchen Song' })
    await signedIn(context)
    await page.goto('/selcuk-demir')
    await swipe(page, row(page, 'Kitchen Song'), LONG)
    await expect(note(page)).toContainText('Deleted Kitchen Song.')
    await expect(row(page, 'Kitchen Song')).toHaveCount(0)
    await expect.poll(() => db.tables['songs']!.find((song) => song['id'] === 'mine')!['archived_at']).not.toBeNull()
  })
})

test.describe('with a mouse and a keyboard', () => {
  test.use({ viewport: { width: 1280, height: 860 }, isMobile: false, hasTouch: false })

  test('a cross shows up next to the song that the mouse is on', async ({ page, context }) => {
    const { stored } = await open(page, context)
    const cross = (title: string) => page.getByRole('button', { name: `Take ${title} off the setlist` })
    await expect(cross('First Song')).toHaveCSS('opacity', '0')
    await rows(page).first().hover()
    await expect(cross('First Song')).toHaveCSS('opacity', '1')
    await expect(cross('Second Song')).toHaveCSS('opacity', '0')
    await expect(page.getByText('Drag a song to move it.')).toBeVisible()
    await cross('First Song').click()
    await expect(titles(page)).toHaveText(ALL.slice(1))
    await expect.poll(stored).toBe('s2> s3 s4')
    await undo(page).click()
    await expect(titles(page)).toHaveText(ALL)
    await expect.poll(stored).toBe('s1 s2> s3 s4')
  })

  test('Delete takes off the song that has the focus, and goes on to the next one', async ({ page, context }) => {
    const { stored } = await open(page, context)
    const link = (title: string) => rows(page).filter({ hasText: title }).getByRole('link')
    await link('Second Song').focus()
    await page.keyboard.press('Delete')
    await expect(link('Third Song')).toBeFocused()
    await page.keyboard.press('Backspace')
    await expect(link('Fourth Song')).toBeFocused()
    await page.keyboard.press('Delete')
    await expect(link('First Song')).toBeFocused()
    await expect(titles(page)).toHaveText(['First Song'])
    await expect.poll(stored).toBe('s1')
    await undo(page).click()
    await expect.poll(stored).toBe('s1 s2> s3 s4')
  })

  test('the same for the songs of the band', async ({ page, context }) => {
    const { song } = await open(page, context, { to: '/funky-monkey' })
    await page.locator('main li').first().hover()
    await page.getByRole('button', { name: 'Delete First Song' }).click()
    const question = page.getByRole('dialog', { name: 'Delete First Song?' })
    await expect(question).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(question).toBeHidden()
    await expect(listed(page)).toHaveCount(4)
    expect(song('s1')['archived_at']).toBeNull()
  })
})
