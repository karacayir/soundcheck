import { loadContent } from '../build/load-content.ts'
import { backend, signIn } from './backend'
import { expect, test } from './fixtures'

test('shows what is in the database without signing in, and keeps it when the connection goes', async ({ page, context }) => {
  await backend(context, { joined: false })
  await page.goto('/bands/funky-monkey/gig')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The Gig')
  await expect(page.getByText('2027-02-14, 20:30')).toBeVisible()
  const words = async () => {
    await page.goto('/bands/funky-monkey/gig/first')
    await page.getByRole('tab', { name: 'Lyrics' }).click()
    await expect(page.getByRole('button', { name: 'Sung words' })).toBeVisible()
  }
  await words()

  await context.unrouteAll()
  await context.route(/\.supabase\.co\//, (route) => route.abort())
  await words()
  await page.goto('/bands/funky-monkey/gig')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The Gig')
})

test('a copy kept by an earlier version keeps its lyrics and gets its names', async ({ page }) => {
  const { band, songs, concerts } = loadContent()
  const old = {
    band: { ...band, members: band.members.map(({ first, last: _last, ...m }) => ({ ...m, name: first })) },
    songs: { ...songs, 'bad-romance': { ...songs['bad-romance'], lyrics: '[Verse 1]\nKept words' } },
    concerts,
    todos: [],
    names: { misra: { first: 'Mısra', last: 'Kept' } },
  }
  await page.addInitScript((copy) => localStorage.setItem('soundcheck:content:v1', copy), JSON.stringify(old))
  await page.goto('/bands/funky-monkey')
  await expect(page.getByText('Mısra Kept')).toBeVisible()
  await expect(page.getByText('Doğa', { exact: true })).toBeVisible()
  await page.goto('/bands/funky-monkey/february/bad-romance')
  await page.getByRole('tab', { name: 'Lyrics' }).click()
  await expect(page.getByRole('button', { name: 'Kept words' })).toBeVisible()
})

test('a wrong code is explained, the right one signs in', async ({ page, context }) => {
  await backend(context, { joined: false })
  await page.goto('/account')
  await page.getByLabel('Email').fill('guest@example.test')
  await page.getByRole('button', { name: 'Send code' }).click()
  const code = page.getByLabel(/Code sent to/)
  await expect(page.locator('[data-box]')).toHaveCount(6)
  await code.pressSequentially('000000')
  await expect(page.getByRole('alert')).toHaveText('That code is wrong or has expired.')

  // Cleared for another go, and a pasted code may have a space in it.
  await expect(code).toHaveValue('')
  await code.fill('123 456')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Signed in')
  // An outsider gets no way in to editing.
  await page.goto('/bands/funky-monkey/gig/first')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('First Song')
  await expect(page.getByRole('button', { name: 'Edit song' })).toHaveCount(0)
})

test('an invited member picks their name, and can sign out', async ({ page, context }) => {
  await backend(context, { joined: false })
  await page.goto('/join?band=funky-monkey#secret')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Join Funky Monkey')
  await signIn(page)
  // The name the band has for them is filled in, ready to be corrected.
  await page.getByRole('button', { name: 'Mısra Taşçı' }).click()
  await expect(page.getByLabel('Last name')).toHaveValue('Taşçı')
  await page.getByRole('button', { name: 'Not me' }).click()
  await page.getByRole('button', { name: 'Selçuk' }).click()
  await expect(page.getByLabel('First name')).toHaveValue('Selçuk')
  await page.getByLabel('Last name').fill('Example')
  await page.getByRole('button', { name: 'Join', exact: true }).click()
  await expect(page).toHaveURL(/\/bands\/funky-monkey$/)
  await expect(page.getByText('Selçuk Example')).toBeVisible()

  await page.goto('/bands/funky-monkey/gig/first')
  await expect(page.getByRole('listitem').filter({ hasText: 'Selçuk Example' })).toBeVisible()

  await page.goto('/account')
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in')
})

test('a groove picked by the band is saved for everybody', async ({ page, context }) => {
  const state = await backend(context, { joined: true })
  await page.goto('/account')
  await signIn(page)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Selçuk')
  await page.goto('/bands/funky-monkey/gig/first')
  await expect(page.getByRole('button', { name: 'Edit song' })).toBeVisible()
  await expect(page.getByLabel('Groove')).toHaveValue('pop')

  await page.getByLabel('Groove').selectOption('Reggae')
  await expect(page.getByRole('status')).toHaveText('Saved for the whole band.')
  await page.getByLabel('Count-in').selectOption('2 bars')
  await expect(page.getByRole('status')).toHaveText('Saved for the whole band.')
  await expect.poll(() => state.sound).toEqual([{ style: 'reggae' }, { count_in: 2 }])

  await page.goto('/bands/funky-monkey/gig/first')
  await expect(page.getByLabel('Groove')).toHaveValue('reggae')
  await expect(page.getByLabel('Count-in')).toHaveValue('2')
})

test('a groove picked by anybody else stays on their phone, until they leave the song', async ({ page, context }) => {
  const state = await backend(context, { joined: false })
  await page.goto('/bands/funky-monkey/gig/first')
  await page.getByLabel('Groove').selectOption('Funk')
  await expect(page.getByRole('status')).toHaveText('Only on this phone, until you leave this song.')
  await page.getByRole('button', { name: 'Next song' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Second Song')
  await page.getByRole('button', { name: 'Previous song' }).click()
  await expect(page.getByLabel('Groove')).toHaveValue('pop')
  expect(state.sound).toEqual([])
})

test('the band stops after the last bar', async ({ page, context }) => {
  await backend(context, { joined: false })
  await page.goto('/bands/funky-monkey/gig/second')
  await page.getByLabel('Count-in').selectOption('None')
  await page.getByRole('button', { name: 'Play' }).click()
  await expect(page.getByText('bar 2/2')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible()
  await expect(page.getByText(/bar \d/)).toBeHidden()
})

test('a guest says they are coming', async ({ page, context }) => {
  const state = await backend(context, { joined: false })
  await page.goto('/bands/funky-monkey/gig')
  await page.getByRole('button', { name: 'RSVP' }).click()
  await signIn(page)
  await page.getByLabel('Your name').fill('Deniz')
  await page.getByRole('button', { name: 'One guest more' }).click()
  await page.getByRole('button', { name: 'Send answer' }).click()
  await expect(page.getByRole('button', { name: 'Answer saved' })).toBeVisible()
  expect(state.rsvp).toMatchObject({ event_id: 'e1', name: 'Deniz', status: 'going', guests: 1 })
})
