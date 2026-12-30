import { backend, NUMBERS, signedIn } from './backend'
import { expect, test, type Page } from './fixtures'

const heading = (page: Page) => page.getByRole('heading', { level: 1 })

test('links from before lead to where things are now', async ({ page, context }) => {
  await backend(context, { joined: true, profile: true })
  await signedIn(context)
  const links = [
    ['/bands/funky-monkey?tab=members', '/funky-monkey?tab=members', 'Funky Monkey'],
    ['/bands/funky-monkey/gig', `/funky-monkey/${NUMBERS.gig}`, 'The Gig'],
    ['/bands/funky-monkey/gig/first', `/funky-monkey/${NUMBERS.gig}/${NUMBERS.first}`, 'First Song'],
    // Editing starts there, and is not in the address any more.
    ['/bands/funky-monkey/songs/first/edit', `/funky-monkey/${NUMBERS.first}`, 'First Song'],
    ['/people/doga-simsek', '/doga-simsek', 'Doğa Şimşek'],
    ['/Doga-Simsek', '/doga-simsek', 'Doğa Şimşek'],
    ['/Funky-Monkey/gig', `/funky-monkey/${NUMBERS.gig}`, 'The Gig'],
  ]
  for (const [from, to, title] of links) {
    await page.goto(from!)
    await expect(heading(page), from).toHaveText(title!)
    await expect(page, from).toHaveURL(to!)
  }
  await page.goto('/nobody-at-all')
  await expect(heading(page)).toHaveText("We couldn't find that.")
})

test('a person is not shown to somebody who is not here, and a public band is', async ({ page, context }) => {
  await backend(context, { joined: false })
  await page.goto('/doga-simsek')
  await expect(heading(page)).toHaveText("We couldn't find that.")
  await expect(page.getByRole('link', { name: 'Sign in' }).last()).toHaveAttribute('href', '/account?next=%2Fdoga-simsek')
  await page.goto('/night-bus')
  await expect(heading(page)).toHaveText('Night Bus')
})

test('a username is changed in the settings, and the old one still leads there', async ({ page, context }) => {
  const db = await backend(context, { joined: true, profile: true })
  await signedIn(context)
  await page.goto('/account')
  const username = page.getByLabel('Username')
  await expect(username).toHaveValue('selcuk-demir')
  await expect(page.getByRole('button', { name: /^Change to/ })).toHaveCount(0)

  await username.fill('elif kaya')
  await expect(page.getByText('/elif-kaya is taken.')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Change to/ })).toHaveCount(0)
  await page.getByRole('button', { name: '/selcuk-keys' }).click()
  await expect(page.getByText('Free.')).toBeVisible()
  // Not with every letter: only when they say so.
  expect(db.calls.some((c) => c.name === 'choose_address')).toBe(false)
  await page.getByRole('button', { name: 'Change to /selcuk-keys' }).click()
  await expect(page.getByRole('button', { name: /^Change to/ })).toHaveCount(0)
  await expect(page.getByText(/selcuk-keys is yours/)).toBeVisible()

  await page.getByRole('link', { name: 'Your profile' }).click()
  await expect(page).toHaveURL(/\/selcuk-keys$/)
  await expect(page.getByRole('heading', { name: 'Your songs' })).toBeVisible()
  await page.goto('/selcuk-demir')
  await expect(page).toHaveURL(/\/selcuk-keys$/)
  await expect(heading(page)).toHaveText('Selçuk Demir')
})

test('a band moves while its page is open, and for everybody who has the old link', async ({ page, context, browser }) => {
  const db = await backend(context, { joined: true, profile: true, owner: true })
  await signedIn(context)
  await page.goto('/funky-monkey')
  await page.getByRole('button', { name: 'Edit band' }).click()
  const sheet = page.getByRole('dialog', { name: 'Edit band' })
  await sheet.getByLabel('Address').fill('funky')
  await sheet.getByRole('button', { name: 'Change to /funky' }).click()
  await expect(page).toHaveURL(/\/funky$/)
  // They were in the middle of something.
  await expect(sheet).toBeVisible()
  await expect(sheet.getByLabel('Name', { exact: true })).toHaveValue('Funky Monkey')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Edit band' })).toBeVisible()
  await expect(page.getByRole('link', { name: /First Song/ })).toHaveAttribute('href', `/funky/${NUMBERS.first}`)

  // Without a connection as well.
  db.offline = true
  await page.goto('/funky-monkey/gig')
  await expect(page).toHaveURL(`/funky/${NUMBERS.gig}`)
  await expect(heading(page)).toHaveText('The Gig')

  // Somebody else's phone does not know yet, and has the copy from before.
  const other = await browser.newContext()
  const theirs = await backend(other, { joined: false })
  const phone = await other.newPage()
  await phone.goto('/funky-monkey/gig')
  await expect(heading(phone)).toHaveText('The Gig')
  theirs.tables['bands']![0]!['slug'] = 'funky'
  theirs.moved['funky-monkey'] = 'funky'
  await phone.goto('/funky-monkey/gig/first')
  await expect(phone).toHaveURL(new RegExp(`/funky/${NUMBERS.gig}/${NUMBERS.first}$`))
  await expect(heading(phone)).toHaveText('First Song')
  await other.close()
})

test('a new band can choose, and gets a number when it does not', async ({ page, context }) => {
  const db = await backend(context, { joined: true, profile: true })
  await signedIn(context)
  await page.goto('/selcuk-demir')
  await page.getByRole('button', { name: 'New band' }).click()
  const sheet = page.getByRole('dialog', { name: 'New band' })
  await sheet.getByLabel('What are you called?').fill('Funky Monkey')
  await expect(sheet.getByText(/Left empty, it will be .*\/funky-monkey-2$/)).toBeVisible()

  await sheet.getByLabel('Address').fill('night bus')
  await expect(sheet.getByText('/night-bus is taken.')).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Make the band' })).toBeDisabled()
  await sheet.getByRole('button', { name: '/the-funky-monkey' }).click()
  await sheet.getByRole('button', { name: 'Make the band' }).click()
  await expect(page).toHaveURL(/\/the-funky-monkey\?tab=members$/)
  expect(db.calls.find((c) => c.name === 'create_band')?.args).toMatchObject({ address: 'the-funky-monkey' })
})

test('somebody else was faster with a username', async ({ page, context }) => {
  const db = await backend(context, { joined: true })
  await signedIn(context)
  await page.goto('/welcome')
  const next = page.getByRole('button', { name: 'Next', exact: true })
  await next.click()
  await page.getByRole('button', { name: 'Drums' }).click()
  await next.click()
  await page.getByRole('button', { name: 'Go by the drums' }).click()
  await expect(page.getByText('Free.')).toBeVisible()
  await next.click()
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Skip', exact: true }).click()
  db.tables['profiles']!.push({ ...db.tables['profiles']![0], user_id: 'user-9', slug: 'selcuk-ener' })
  await page.getByRole('button', { name: 'Come in' }).click()

  await expect(heading(page)).toHaveText('Pick a username.')
  await expect(page.getByRole('alert')).toHaveText('Somebody else has just taken selcuk-ener. Choose another.')
  // The next best one is there already, and nothing else has to be answered again.
  await expect(page.getByLabel('Username')).toHaveValue('selcuk')
  await next.click()
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Skip', exact: true }).click()
  await page.getByRole('button', { name: 'Come in' }).click()
  await expect(heading(page)).toHaveText('Funky Monkey')
})

test('musicians are found by where they play', async ({ page, context }) => {
  const db = await backend(context, { joined: true, profile: true })
  await signedIn(context)
  await page.goto('/discover')
  const doga = page.getByRole('link', { name: /Doğa Şimşek/ })
  const elif = page.getByRole('link', { name: /Elif Kaya/ })
  await expect(doga).toContainText('Istanbul, TR')
  await expect(elif).toContainText('London, UK')

  const search = page.getByRole('searchbox')
  for (const [typed, found, not] of [
    ['istanbul', doga, elif],
    ['cellist in london', elif, doga],
    ['Turkey', doga, elif],
    ['United Kingdom', elif, doga],
  ] as const) {
    await search.fill(typed)
    await expect(not, typed).toHaveCount(0)
    await expect(found, typed).toBeVisible()
  }
  await search.fill('cellist in istanbul')
  await expect(page.getByText('Nobody here for that yet. Know somebody?')).toBeVisible()

  // From somebody to everybody else in the same city.
  await page.goto('/elif-kaya')
  await page.getByRole('link', { name: 'London, UK' }).click()
  await expect(search).toHaveValue('London, UK')
  await expect(elif).toBeVisible()
  await expect(doga).toHaveCount(0)

  // Their own is in the settings, and saves itself.
  await page.goto('/account')
  await page.getByLabel('Your city').fill('Ankara')
  await page.getByRole('option').first().click()
  await expect.poll(() => db.tables['profiles']!.find((p) => p['user_id'] === 'user-1')).toMatchObject({ city: 'Ankara', country: 'TR' })
  await page.getByRole('button', { name: 'Take the city away' }).click()
  await expect.poll(() => db.tables['profiles']!.find((p) => p['user_id'] === 'user-1')).toMatchObject({ city: null, country: null })
})
