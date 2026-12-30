import { isDeepStrictEqual } from 'node:util'
import type { BrowserContext, Page, Route } from '@playwright/test'
import { loadContent } from '../build/load-content.ts'
import { chartFromSong } from '../src/features/music/chart-doc.ts'
import { backendFor } from '../src/lib/backend.ts'

const user = { id: 'user-1', aud: 'authenticated', email: 'guest@example.test', phone: '', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01' }
const tokens = () => ({
  access_token: 'token-1', refresh_token: 'refresh-1', token_type: 'bearer', expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
})

/** A tiny stand-in for the database: one band, two songs, one event. */
export async function backend(context: BrowserContext, options: { joined: boolean }) {
  const { songs } = loadContent()
  const band_id = 'band-1'
  const song = (id: string, slug: string, title: string, own: object = {}) => ({
    id, band_id, slug, title, artist: 'Somebody', key: 'Am', meter: '4/4', tempo: 119, feel: 'straight',
    style: 'pop', count_in: 1, duration_seconds: 200, notes: null, transition_in: null, transition_out: null,
    links: {}, tags: [], version: 3, archived_at: null, chart: chartFromSong(songs['bad-romance']!),
    ...own,
  })
  const tables: Record<string, Record<string, unknown>[]> = {
    bands: [{ id: band_id, slug: 'funky-monkey', name: 'Funky Monkey', tagline: null }],
    band_roles: [{ id: 'r1', band_id, slug: 'keys', label: 'Keys', slots: 1, view: 'musician', position: 0 }],
    band_members: [
      { id: 'm1', band_id, slug: 'selcuk', first_name: 'Selçuk', last_name: null, position: 0 },
      { id: 'm2', band_id, slug: 'misra', first_name: 'Mısra', last_name: 'Taşçı', position: 1 },
    ],
    member_roles: [{ member_id: 'm1', role_id: 'r1', band_id, position: 0 }],
    songs: [
      song('s1', 'first', 'First Song'),
      // Over in two seconds.
      song('s2', 'second', 'Second Song', {
        tempo: 240,
        chart: chartFromSong({ ...songs['bad-romance']!, structure: [{ id: 'a', label: 'A', chords: '| Am | F |', repeat: 1 }] }),
      }),
    ],
    song_lyrics: [{ song_id: 's1', band_id, body: '[Verse 1]\nSung words', version: 1 }],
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
  const state = {
    tables,
    joined: options.joined,
    /** The song that the tests edit, as everybody else sees it now. */
    song: tables['songs']![0]!,
    lyrics: tables['song_lyrics']![0]!,
    saves: 0,
    offline: false,
    sound: [] as unknown[],
    rsvp: null as unknown,
  }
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
    if (state.offline && request.method() === 'GET') return route.abort()
    const signedIn = (request.headers()['authorization'] ?? '').includes('token-1')

    if (path === 'otp') return json({})
    if (path === 'verify') {
      if (request.postDataJSON().token !== '123456') {
        return json({ code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' }, 403)
      }
      return json({ ...tokens(), user })
    }
    if (path === 'rpc/claim_invites') return json(0)
    if (path === 'rpc/event_headcount') return json(state.rsvp ? 3 : 0)
    if (path === 'rpc/peek_invite') {
      return json({
        band: 'Funky Monkey', band_slug: 'funky-monkey', member: null,
        open_members: [
          { id: 'm1', name: 'Selçuk', first: 'Selçuk', last: null },
          { id: 'm2', name: 'Mısra Taşçı', first: 'Mısra', last: 'Taşçı' },
        ],
      })
    }
    if (path === 'rpc/accept_invite') {
      state.joined = true
      const { member, first_name, last_name } = request.postDataJSON() as Record<string, string>
      Object.assign(tables['band_members']!.find((m) => m['id'] === member)!, { first_name, last_name })
      return json('funky-monkey')
    }
    if (path === 'rpc/save_song') {
      const { song: id, base_version, base_lyrics_version, fields, lyrics } = request.postDataJSON() as {
        song: string; base_version: number; base_lyrics_version?: number; fields: object; lyrics: string
      }
      if (state.offline) return route.abort()
      const song = tables['songs']!.find((row) => row['id'] === id)!
      const words = tables['song_lyrics']!.find((row) => row['song_id'] === id)
      if (base_version !== song['version'] || (base_lyrics_version ?? 0) !== (words?.['version'] ?? 0)) {
        return json({ code: 'PT409', message: 'Somebody else changed this song while you were editing.' }, 409)
      }
      state.saves += 1
      // The version goes up only for what is really different, as in the database.
      if (Object.entries(fields).some(([key, value]) => !isDeepStrictEqual(value, song[key]))) {
        Object.assign(song, fields, { version: base_version + 1 })
      }
      if (!words) {
        if (lyrics) tables['song_lyrics']!.push({ song_id: id, band_id, body: lyrics, version: 1 })
      } else if (lyrics !== words['body']) Object.assign(words, { body: lyrics, version: (base_lyrics_version ?? 0) + 1 })
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } })
    }
    if (path === 'band_users') {
      return json(state.joined && signedIn ? [{ access: 'editor', bands: { slug: 'funky-monkey' }, band_members: { id: 'm1', slug: 'selcuk' } }] : [])
    }
    if (path === 'songs' && request.method() === 'PATCH') {
      // Row level security: nobody else finds a row to change.
      if (!state.joined || !signedIn) return json([])
      state.sound.push(request.postDataJSON())
      const song = tables['songs']!.find((row) => `eq.${String(row['id'])}` === url.searchParams.get('id'))
      if (!song) return json([])
      Object.assign(song, request.postDataJSON(), { version: Number(song['version']) + 1 })
      return json([song])
    }
    if (request.method() === 'POST' && ['songs', 'setlist_items', 'setlist_lineup'].includes(path)) {
      if (state.offline) return route.abort()
      if (!state.joined || !signedIn) return json({ code: '42501', message: 'new row violates row-level security policy' }, 403)
      const rows = [request.postDataJSON()].flat() as Record<string, unknown>[]
      tables[path]!.push(...rows.map((row) => (path === 'songs' ? { ...song('', '', ''), chart: null, version: 1, ...row } : { notes: null, segue: false, ...row })))
      return route.fulfill({ status: 201, headers: { 'access-control-allow-origin': '*' } })
    }
    if (path === 'setlist_items' && request.method() === 'PATCH') {
      if (state.offline) return route.abort()
      if (!state.joined || !signedIn) return json([])
      const item = tables[path]!.find((row) => `eq.${String(row['id'])}` === url.searchParams.get('id'))
      const change = request.postDataJSON() as { position?: number }
      // Two entries are never in the same place.
      if (tables[path]!.some((row) => row !== item && row['position'] === change.position)) return json({ code: '23505', message: 'duplicate key value' }, 409)
      return json(item ? [Object.assign(item, change)] : [])
    }
    if (path === 'setlist_items' && request.method() === 'DELETE') {
      tables[path] = tables[path]!.filter((row) => `eq.${String(row['id'])}` !== url.searchParams.get('id'))
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } })
    }
    if (path === 'event_rsvps' && request.method() === 'POST') {
      state.rsvp = request.postDataJSON()
      return route.fulfill({ status: 201, headers: { 'access-control-allow-origin': '*' } })
    }
    const rows = (tables[path] ?? []).toSorted((a, b) => {
      const [by, way] = url.searchParams.get('order')?.split('.') ?? []
      return by === 'position' && path === 'setlist_items' ? (way === 'desc' ? -1 : 1) * (Number(a['position']) - Number(b['position'])) : 0
    })
    const id = url.searchParams.get('id') ?? url.searchParams.get('song_id')
    const found = id ? rows.filter((r) => `eq.${String(r['id'] ?? r['song_id'])}` === id) : rows
    return json(request.headers()['accept']?.includes('vnd.pgrst.object') ? found[0] : found)
  })
  return state
}

/** Signed in from the start, for tests about what comes after that. */
export async function signedIn(context: BrowserContext) {
  const key = `sb-${new URL(backendFor('localhost').url).hostname.split('.')[0]}-auth-token`
  const session = { ...tokens(), user }
  await context.addInitScript(([key, session]) => localStorage.setItem(key!, session!), [key, JSON.stringify(session)])
}

export async function signIn(page: Page) {
  await page.getByLabel('Email').fill('Guest@Example.test')
  await page.getByRole('button', { name: 'Send code' }).click()
  await page.getByLabel(/Code sent to guest@example.test/).fill('123456')
}
