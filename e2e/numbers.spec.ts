import { backend, NUMBERS, signedIn } from './backend'
import { expect, test, type Page } from './fixtures'
import { services } from './services'

const { gig, setlist, first, second } = NUMBERS
const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const coming = (page: Page) => page.getByText('Are you coming?')

test('an event, a setlist and a song each have a link of their own', async ({ page, context }) => {
  await backend(context, { joined: false })
  await page.goto(`/funky-monkey/${gig}`)
  await expect(heading(page)).toHaveText('The Gig')
  await expect(coming(page)).toBeVisible()

  // Only what is played, for whoever is not meant to answer.
  await page.goto(`/funky-monkey/${setlist}`)
  await expect(heading(page)).toHaveText('The Gig')
  await expect(page.locator('[data-row]')).toHaveCount(2)
  await expect(coming(page)).toHaveCount(0)
  await page.getByRole('link', { name: /First Song/ }).click()
  await expect(page).toHaveURL(`/funky-monkey/${setlist}/${first}`)
  await page.getByRole('button', { name: 'Next song' }).click()
  await expect(page).toHaveURL(`/funky-monkey/${setlist}/${second}`)
  await page.getByRole('link', { name: 'The Gig' }).click()
  await page.getByRole('link', { name: /Setlist/ }).click()
  await expect(page).toHaveURL(`/funky-monkey/${gig}`)
  await expect(coming(page)).toBeVisible()

  await page.goto(`/funky-monkey/${first}`)
  await expect(heading(page)).toHaveText('First Song')
  await page.getByRole('link', { name: 'Funky Monkey' }).click()
  await expect(page.getByRole('link', { name: /First Song/ })).toHaveAttribute('href', `/funky-monkey/${first}`)
  await page.getByRole('tab', { name: /Setlists/ }).click()
  await expect(page.getByRole('tabpanel').getByRole('link', { name: /The Gig/ })).toHaveAttribute('href', `/funky-monkey/${setlist}`)
  await page.getByRole('tab', { name: /Events/ }).click()
  await expect(page.getByRole('tabpanel').getByRole('link', { name: /The Gig/ })).toHaveAttribute('href', `/funky-monkey/${gig}`)

  await page.goto('/funky-monkey/gig/print')
  await expect(page).toHaveURL(`/funky-monkey/${gig}/print`)
  await expect(page.getByRole('cell', { name: /First Song/ })).toBeVisible()
})

test('a number leads to its band, whatever is in front of it', async ({ page, context }) => {
  const db = await backend(context, { joined: false })
  for (const [from, to] of [
    [`/night-bus/${gig}`, `/funky-monkey/${gig}`],
    [`/long-gone/${setlist}/${second}`, `/funky-monkey/${setlist}/${second}`],
    // The event was put away, and the song is still played.
    [`/funky-monkey/1111111/${second}`, `/funky-monkey/${second}`],
  ]) {
    await page.goto(from!)
    await expect(page, from).toHaveURL(to!)
    await expect(heading(page)).toHaveText(to!.endsWith(String(second)) ? 'Second Song' : 'The Gig')
  }
  await page.goto('/funky-monkey/1111111')
  await expect(heading(page)).toHaveText("We couldn't find that.")

  // Not knowing is not the same as knowing that there is nothing.
  db.offline = true
  await page.goto('/funky-monkey/2222222')
  await expect(heading(page)).toHaveText('Not right now.')
})

test('an event from a minute ago opens, also when this phone has an older copy', async ({ page, context }) => {
  const db = await backend(context, { joined: false })
  await page.goto('/funky-monkey')
  await expect(heading(page)).toHaveText('Funky Monkey')
  await expect(page.getByRole('link', { name: /Next up/ })).toHaveAttribute('href', `/funky-monkey/${gig}`)
  db.tables['events']!.push({ ...db.tables['events']![0]!, id: 'e2', slug: 'encore', number: 5550003, title: 'Encore' })
  // In the same visit: nothing is fetched again within a minute unless somebody asks for what is not here.
  await page.evaluate(() => {
    history.pushState({}, '', '/funky-monkey/5550003')
    dispatchEvent(new PopStateEvent('popstate'))
  })
  await expect(heading(page)).toHaveText('Encore')
})

test('whoever is reading stays where they are when the address becomes a number', async ({ page, context }) => {
  const db = await backend(context, { joined: false })
  db.offline = true
  // The copy that comes with the app knows no numbers.
  await page.goto('/funky-monkey/february/bad-romance')
  await expect(heading(page)).toHaveText('Bad Romance')
  await page.evaluate(() => window.scrollTo(0, 500))
  const [song, event] = [db.tables['songs']![0]!, db.tables['events']![0]!]
  Object.assign(song, { slug: 'bad-romance', title: 'Bad Romance' })
  Object.assign(event, { slug: 'february', title: 'February Show' })
  db.offline = false
  await page.evaluate(() => dispatchEvent(new Event('online')))
  await expect(page).toHaveURL(`/funky-monkey/${gig}/${first}`)
  await expect(heading(page)).toHaveText('Bad Romance')
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(300)
})

test('a song has its number as soon as it is in the book', async ({ page, context }) => {
  const db = await backend(context, { joined: true, profile: true })
  // Nobody has listened to it yet, and it can already be passed on.
  const asked = await services(context)
  asked.hold = true
  await signedIn(context)
  await page.goto('/funky-monkey')
  await page.getByRole('button', { name: 'Add song' }).click()
  await page.getByRole('combobox').fill('blue la')
  await expect(page.getByRole('option').first()).toContainText('Blue Lamp')
  await page.keyboard.press('Enter')
  await expect(heading(page)).toHaveText('Blue Lamp')
  await expect(page).toHaveURL(/\/funky-monkey\/\d{7}$/)
  const song = db.tables['songs']!.find((s) => s['title'] === 'Blue Lamp')!
  expect(page.url()).toContain(String(song['number']))
  asked.hold = false
})

test('everything can be passed on', async ({ page, context }) => {
  await backend(context, { joined: true, profile: true })
  await signedIn(context)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const copied = () => page.evaluate(async () => new URL(await navigator.clipboard.readText()).pathname)
  await page.goto(`/funky-monkey/${gig}`)
  await page.getByRole('button', { name: 'Share this event' }).click()
  await expect(page.getByText('Link copied')).toBeVisible()
  expect(await copied()).toBe(`/funky-monkey/${gig}`)
  await page.getByRole('button', { name: 'Share this setlist' }).click()
  await expect.poll(copied).toBe(`/funky-monkey/${setlist}`)
  await page.getByRole('link', { name: /First Song/ }).click()
  await page.getByRole('button', { name: 'Share this song' }).click()
  await expect.poll(copied).toBe(`/funky-monkey/${first}`)

  // A phone has a menu for this.
  await page.evaluate(() => {
    Object.assign(navigator, { share: (what: ShareData) => Promise.resolve(Object.assign(window, { shared: what })) })
  })
  await page.getByRole('button', { name: 'Share this song' }).click()
  await expect.poll(() => page.evaluate(() => (window as unknown as { shared?: ShareData }).shared)).toEqual({
    title: 'First Song · Funky Monkey',
    url: new URL(`/funky-monkey/${first}`, page.url()).href,
  })
})

test('a private band says who can open its links', async ({ page, context }) => {
  const db = await backend(context, { joined: true, profile: true })
  db.tables['bands']![0]!['visibility'] = 'private'
  await signedIn(context)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto(`/funky-monkey/${gig}`)
  await page.getByRole('button', { name: 'Share this event' }).click()
  await expect(page.getByText('Link copied. Only for the band')).toBeVisible()
})

test('a band says where it is from, and "funk bands in london" finds it', async ({ page, context }) => {
  const db = await backend(context, { joined: true, profile: true, owner: true })
  await signedIn(context)
  const funky = page.getByRole('link', { name: /Funky Monkey/ })
  const bus = page.getByRole('link', { name: /Night Bus/ })
  const search = page.getByRole('searchbox')
  await page.goto('/discover?q=funk+bands+in+london')
  await expect(page.getByText('Nobody here for that yet. Know somebody?')).toBeVisible()

  await page.goto('/funky-monkey')
  await page.getByRole('button', { name: 'Edit band' }).click()
  const sheet = page.getByRole('dialog', { name: 'Edit band' })
  await sheet.getByLabel('City of the band').fill('lond')
  await sheet.getByRole('option').first().click()
  await expect.poll(() => db.tables['bands']![0]).toMatchObject({ city: 'London', country: 'GB' })
  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: 'London, UK' }).click()
  await expect(search).toHaveValue('London, UK')
  await expect(funky).toContainText('London, UK')
  await expect(bus).toBeVisible()

  for (const said of ['funk bands in london', 'London funk band', 'funk bands in London, UK', 'funk groups in the UK', 'funk ban']) {
    await search.fill(said)
    await expect(bus, said).toHaveCount(0)
    await expect(funky, said).toBeVisible()
    // Elif lives in London, and is not a band.
    await expect(page.getByRole('heading', { name: 'Musicians' }), said).toHaveCount(0)
  }
  await search.fill('soul bands in london')
  await expect(funky).toHaveCount(0)
  await expect(bus).toBeVisible()
  await search.fill('bands in istanbul')
  await expect(bus).toHaveCount(0)
  await expect(funky).toHaveCount(0)
})

test('a new band can say where it is, and does not have to', async ({ page, context }) => {
  const db = await backend(context, { joined: true, profile: true })
  Object.assign(db.tables['profiles']!.find((p) => p['user_id'] === 'user-1')!, { city: 'Izmir', country: 'TR' })
  await signedIn(context)
  await page.goto('/selcuk-demir')
  const make = async (city: boolean) => {
    await page.getByRole('button', { name: 'New band' }).click()
    const sheet = page.getByRole('dialog', { name: 'New band' })
    await sheet.getByLabel('What are you called?').fill('Fogbound')
    // Offered, and not filled in: the band can be from somewhere else.
    if (city) await sheet.getByRole('button', { name: 'Izmir, TR' }).click()
    await sheet.getByRole('button', { name: 'Make the band' }).click()
    await expect(heading(page)).toHaveText('Fogbound')
  }
  await make(true)
  // On its page, and not in the form that may still be on its way out.
  await expect(page.getByRole('link', { name: 'Izmir, TR' })).toBeVisible()
  expect(db.calls.find((c) => c.name === 'create_band')?.args).toMatchObject({ city: 'Izmir', country: 'TR' })
  db.tables['bands']!.pop()
  db.calls.length = 0
  await page.goto('/selcuk-demir')
  await make(false)
  expect(db.calls.find((c) => c.name === 'create_band')?.args).not.toHaveProperty('city')
})
