import type { BrowserContext, Route } from '@playwright/test'
import { loadContent } from '../build/load-content.ts'
import { chartFromSong } from '../src/features/music/chart-doc.ts'
import { expect, test } from './fixtures'

/** A tiny stand-in for the database: one band, two songs, one event. */
async function backend(context: BrowserContext, options: { joined: boolean; conflict?: boolean }) {
  const { songs } = loadContent()
  const band_id = 'band-1'
  const song = (id: string, slug: string, title: string) => ({
    id, band_id, slug, title, artist: 'Somebody', key: 'Am', meter: '4/4', tempo: 119, feel: 'straight',
    style: 'pop', duration_seconds: 200, notes: null, transition_in: null, transition_out: null,
    links: {}, tags: [], version: 3, archived_at: null, chart: chartFromSong(songs['bad-romance']!),
  })
  const tables: Record<string, Record<string, unknown>[]> = {
    bands: [{ id: band_id, slug: 'funky-monkey', name: 'Funky Monkey', tagline: null }],
    band_roles: [{ id: 'r1', band_id, slug: 'keys', label: 'Keys', slots: 1, view: 'musician', position: 0 }],
    band_members: [
      { id: 'm1', band_id, slug: 'seco', name: 'Seço', position: 0 },
      { id: 'm2', band_id, slug: 'misra', name: 'Mısra', position: 1 },
    ],
    member_roles: [{ member_id: 'm1', role_id: 'r1', band_id, position: 0 }],
    songs: [song('s1', 'first', 'First Song'), song('s2', 'second', 'Second Song')],
    song_lyrics: [{ song_id: 's1', band_id, body: '[Verse 1]\nSecret words', version: 1 }],
    events: [{
      id: 'e1', band_id, slug: 'gig', title: 'The Gig', held_on: '2027-02-14', starts_at: '20:30:00',
      venue: 'Club', doors: null, notes: null, setlist_id: 'l1', rsvp_open: true, archived_at: null,
    }],
    setlist_items: ['s1', 's2'].map((song_id, position) => ({
      id: `i${position}`, band_id, setlist_id: 'l1', position, kind: 'song', song_id, segue: false,
      notes: null, break_title: null, break_minutes: null,
    })),
    setlist_lineup: [{ item_id: 'i0', role_id: 'r1', member_id: 'm1', band_id, position: 0 }],
    event_rsvps: [],
  }
  const state = { joined: options.joined, saved: null as Record<string, unknown> | null, rsvp: null as unknown }
  const user = { id: 'user-1', aud: 'authenticated', email: 'guest@example.test', phone: '', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01' }

  await context.route(/\.supabase\.co\//, async (route: Route) => {
    const request = route.request()
    const url = new URL(request.url())
    const json = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        json: body,
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' },
      })
    if (request.method() === 'OPTIONS') return json({})
    const path = url.pathname.replace(/^\/(rest|auth)\/v1\//, '')
    const signedIn = (request.headers()['authorization'] ?? '').includes('token-1')

    if (path === 'otp') return json({})
    if (path === 'verify') {
      if (request.postDataJSON().token !== '123456') {
        return json({ code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' }, 403)
      }
      return json({
        access_token: 'token-1', refresh_token: 'refresh-1', token_type: 'bearer', expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600, user,
      })
    }
    if (path === 'rpc/claim_invites') return json(0)
    if (path === 'rpc/event_headcount') return json(state.rsvp ? 3 : 0)
    if (path === 'rpc/peek_invite') {
      return json({
        band: 'Funky Monkey', band_slug: 'funky-monkey', member: null,
        open_members: [{ id: 'm1', name: 'Seço' }, { id: 'm2', name: 'Mısra' }],
      })
    }
    if (path === 'rpc/accept_invite') {
      state.joined = true
      const { member, ...name } = request.postDataJSON() as Record<string, string>
      tables['member_profiles'] = [{ member_id: member, band_id, ...name }]
      return json('funky-monkey')
    }
    if (path === 'rpc/save_song') {
      if (options.conflict) {
        return json({ code: 'PT409', message: 'Somebody else changed this song while you were editing.' }, 409)
      }
      state.saved = request.postDataJSON()
      Object.assign(tables['songs']![0]!, state.saved!['fields'])
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } })
    }
    if (path === 'band_users') {
      return json(state.joined && signedIn ? [{ access: 'editor', bands: { slug: 'funky-monkey' }, band_members: { id: 'm1', slug: 'seco', name: 'Seço' } }] : [])
    }
    if (path === 'event_rsvps' && request.method() === 'POST') {
      state.rsvp = request.postDataJSON()
      return route.fulfill({ status: 201, headers: { 'access-control-allow-origin': '*' } })
    }
    if (['song_lyrics', 'member_profiles'].includes(path) && !(signedIn && state.joined)) return json([])
    const rows = tables[path] ?? []
    const id = url.searchParams.get('id') ?? url.searchParams.get('song_id')
    const found = id ? rows.filter((r) => `eq.${String(r['id'] ?? r['song_id'])}` === id) : rows
    return json(request.headers()['accept']?.includes('vnd.pgrst.object') ? found[0] : found)
  })
  return state
}

async function signIn(page: import('@playwright/test').Page) {
  await page.getByLabel('Email').fill('Guest@Example.test')
  await page.getByRole('button', { name: 'Send code' }).click()
  await page.getByLabel(/Code sent to guest@example.test/).fill('123456')
}

test('shows what is in the database, and keeps it when the connection goes', async ({ page, context }) => {
  await backend(context, { joined: false })
  await page.goto('/bands/funky-monkey/gig')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The Gig')
  await expect(page.getByText('2027-02-14, 20:30')).toBeVisible()

  await context.unrouteAll()
  await context.route(/\.supabase\.co\//, (route) => route.abort())
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The Gig')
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
  await expect(page.getByRole('link', { name: 'Edit song' })).toHaveCount(0)
})

test('an invited member picks their name, sees lyrics, and loses them on signing out', async ({ page, context }) => {
  await backend(context, { joined: false })
  await page.goto('/join#secret')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Join Funky Monkey')
  await signIn(page)
  await page.getByRole('button', { name: 'Seço' }).click()
  await expect(page.getByRole('button', { name: 'Join as Seço' })).toBeDisabled()
  await page.getByLabel('First name').fill('Seço')
  await page.getByLabel('Last name').fill('Example')
  await page.getByRole('button', { name: 'Join as Seço' }).click()
  await expect(page).toHaveURL(/\/bands\/funky-monkey$/)
  await expect(page.getByText('Seço Example')).toBeVisible()

  await page.goto('/bands/funky-monkey/gig/first')
  await page.getByRole('tab', { name: 'Lyrics' }).click()
  await expect(page.getByText('Secret words')).toBeVisible()
  await page.getByRole('tab', { name: 'Chords' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Seço Example' })).toBeVisible()

  await page.goto('/account')
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in')
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toMatch(/Secret words|Seço Example/)
})

test('a band member edits a song', async ({ page, context }) => {
  const state = await backend(context, { joined: true })
  await page.goto('/account')
  await signIn(page)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Seço')
  await page.goto('/bands/funky-monkey/gig/first')
  await page.getByRole('link', { name: 'Edit song' }).click()

  await page.getByLabel('Title').fill('Better Title')
  await page.getByLabel('Tempo').fill('9000')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('alert')).toContainText('Tempo must be')
  await page.getByLabel('Tempo').fill('96')
  await page.getByLabel('Chords for Intro').fill('| Dm | G C |')
  await page.getByRole('button', { name: 'Save' }).click()

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Better Title')
  expect(state.saved).toMatchObject({ base_version: 3, base_lyrics_version: 1, fields: { tempo: 96 } })
})

test('somebody else saving first is not overwritten', async ({ page, context }) => {
  await backend(context, { joined: true, conflict: true })
  await page.goto('/account')
  await signIn(page)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Seço')
  await page.goto('/bands/funky-monkey/gig/first/edit')
  await page.getByLabel('Title').fill('Mine')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('alert')).toContainText('Somebody else changed this song')
  // What they typed is still there.
  await expect(page.getByLabel('Title')).toHaveValue('Mine')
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
