import { isDeepStrictEqual } from 'node:util'
import type { BrowserContext, Page, Route } from '@playwright/test'
import { loadContent } from '../build/load-content.ts'
import { slugOf } from '../src/features/adding/slug.ts'
import { chartFromSong } from '../src/features/music/chart-doc.ts'
import { backendFor } from '../src/lib/backend.ts'

const user = { id: 'user-1', aud: 'authenticated', email: 'guest@example.test', phone: '', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01' }
const tokens = () => ({
  access_token: 'token-1', refresh_token: 'refresh-1', token_type: 'bearer', expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
})

/** What the guest has said about themselves, for tests that begin after the welcome. */
export const PROFILE = {
  user_id: user.id, slug: 'selcuk-demir', first_name: 'Selçuk', last_name: 'Demir', name: 'Selçuk Demir', photo: null, about: null,
  instruments: ['keys', 'vocals'], city: null as string | null, country: null as string | null, genres: ['funk'], visibility: 'public', followers: 2, following: 0, created_at: '2026-12-30',
  profile_details: { born_on: '1990-05-17', reasons: ['band'] },
}

/** What the event, its setlist and the two songs are shared by. */
export const NUMBERS = { gig: 5550001, setlist: 5550002, first: 5550011, second: 5550012 }

/** A tiny stand-in for the database: one band, two songs, one event, and two other people. */
export async function backend(context: BrowserContext, options: { joined: boolean; /** They have been through the welcome. */ profile?: boolean; invited?: boolean; /** The band is theirs to change. */ owner?: boolean }) {
  const { songs } = loadContent()
  const band_id = 'band-1'
  const song = (id: string, slug: string, title: string, own: object = {}) => ({
    id, band_id, slug, title, artist: 'Somebody', key: 'Am', meter: '4/4', tempo: 119, feel: 'straight',
    style: 'pop', count_in: 1, duration_seconds: 200, notes: null, transition_in: null, transition_out: null,
    links: {}, tags: [], version: 3, archived_at: null, chart: chartFromSong(songs['bad-romance']!),
    ...own,
  })
  const tables: Record<string, Record<string, unknown>[]> = {
    bands: [
      { id: band_id, slug: 'funky-monkey', name: 'Funky Monkey', tagline: null, photo: null, genres: ['funk'], city: null as string | null, country: null as string | null, followers: 4, visibility: 'public', personal_of: null },
      { id: 'band-2', slug: 'night-bus', name: 'Night Bus', tagline: 'The last one home', photo: null, genres: ['soul'], city: 'London', country: 'GB', followers: 9, visibility: 'public', personal_of: null },
    ],
    profiles: [
      { ...PROFILE, user_id: 'user-2', slug: 'doga-simsek', first_name: 'Doğa', last_name: 'Şimşek', name: 'Doğa Şimşek', instruments: ['drums'], about: 'Early, loud.', city: 'Istanbul', country: 'TR' },
      { ...PROFILE, user_id: 'user-3', slug: 'elif-kaya', first_name: 'Elif', last_name: 'Kaya', name: 'Elif Kaya', instruments: ['cello', 'piano'], genres: ['baroque'], city: 'London', country: 'GB' },
    ],
    profile_follows: [],
    band_follows: [],
    setlists: [{ id: 'l1', band_id, slug: 'gig', title: 'The Gig', number: NUMBERS.setlist, visibility: 'public', archived_at: null }],
    band_roles: [{ id: 'r1', band_id, slug: 'keys', label: 'Keys', slots: 1, view: 'musician', position: 0 }],
    band_members: [
      { id: 'm1', band_id, slug: 'selcuk', first_name: 'Selçuk', last_name: null, position: 0 },
      { id: 'm2', band_id, slug: 'misra', first_name: 'Mısra', last_name: 'Taşçı', position: 1 },
    ],
    member_roles: [{ member_id: 'm1', role_id: 'r1', band_id, position: 0 }],
    songs: [
      song('s1', 'first', 'First Song', { number: NUMBERS.first }),
      // Over in two seconds.
      song('s2', 'second', 'Second Song', {
        number: NUMBERS.second,
        tempo: 240,
        chart: chartFromSong({ ...songs['bad-romance']!, structure: [{ id: 'a', label: 'A', chords: '| Am | F |', repeat: 1 }] }),
      }),
    ],
    song_lyrics: [{ song_id: 's1', band_id, body: '[Verse 1]\nSung words', version: 1 }],
    events: [{
      id: 'e1', band_id, slug: 'gig', number: NUMBERS.gig, title: 'The Gig', held_on: '2027-02-14', starts_at: '20:30:00',
      venue: 'Club', doors: null, notes: null, setlist_id: 'l1', rsvp_open: true, archived_at: null,
    }],
    setlist_items: ['s1', 's2'].map((song_id, position) => ({
      id: `i${position}`, band_id, setlist_id: 'l1', position, kind: 'song', song_id, segue: false,
      notes: null, break_title: null, break_minutes: null,
    })),
    setlist_lineup: [{ item_id: 'i0', role_id: 'r1', member_id: 'm1', band_id, position: 0 }],
    event_rsvps: [],
  }
  /** What the end of the welcome does in the database: a profile, and a book for their own songs. */
  const makeProfile = (own: object = {}) => {
    const profile = { ...PROFILE, ...own }
    tables['profiles']!.push(profile)
    tables['bands']!.push({ id: 'book-1', slug: profile.slug, name: profile.name, tagline: null, photo: null, genres: [], followers: 0, visibility: 'private', personal_of: user.id })
    tables['band_members']!.push({ id: 'me-1', band_id: 'book-1', slug: 'me', first_name: profile.first_name, last_name: profile.last_name, position: 0 })
    return profile
  }
  if (options.profile) makeProfile()
  const state = {
    tables,
    joined: options.joined,
    /** Somebody let them in. */
    invited: options.invited ?? (options.joined || Boolean(options.profile)),
    /** Every call of a function, with what came along. */
    calls: [] as { name: string; args: Record<string, unknown> }[],
    photos: [] as string[],
    /** Addresses that somebody has left, and where they lead. */
    moved: {} as Record<string, string>,
    /** The song that the tests edit, as everybody else sees it now. */
    song: tables['songs']![0]!,
    lyrics: tables['song_lyrics']![0]!,
    saves: 0,
    offline: false,
    sound: [] as unknown[],
    rsvp: null as unknown,
  }
  /** Row level security: what somebody who is not in the band does not get to see. */
  const forMembers = (path: string, row: Record<string, unknown>, member: boolean): boolean => {
    if (member || row['band_id'] !== band_id) return true
    const isOpen = (setlist: unknown) => tables['setlists']!.some((l) => l['id'] === setlist && l['visibility'] !== 'private')
    if (path === 'setlists') return isOpen(row['id'])
    if (path === 'setlist_items') return isOpen(row['setlist_id'])
    if (path === 'setlist_lineup') return isOpen(tables['setlist_items']!.find((item) => item['id'] === row['item_id'])?.['setlist_id'])
    return path !== 'songs' || !row['archived_at']
  }
  /** What the database adds to a new row. */
  let last = 7770000
  const numbered = (table: string) => (['events', 'setlists', 'songs'].includes(table) ? { number: ++last } : {})
  /** Who is at this address now. */
  const whose = (address: string) => {
    const person = tables['profiles']!.find((p) => p['slug'] === address)
    if (person) return { kind: 'person', row: person }
    const band = tables['bands']!.find((b) => b['slug'] === address && !b['personal_of'])
    return band && { kind: 'band', row: band }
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
    // Looking something up is a read, whichever way it is asked.
    if (state.offline && (request.method() === 'GET' || path.startsWith('rpc/find_'))) return route.abort()
    const signedIn = (request.headers()['authorization'] ?? '').includes('token-1')
    const member = signedIn && state.joined

    if (url.pathname.startsWith('/storage/v1/object/')) {
      if (request.method() === 'GET') return route.fulfill({ contentType: 'image/png', body: PIXEL })
      if (request.method() === 'POST') state.photos.push(url.pathname.split('/photos/')[1]!)
      return json({ Key: url.pathname })
    }
    if (path.startsWith('rpc/')) state.calls.push({ name: path.slice(4), args: (request.postDataJSON() ?? {}) as Record<string, unknown> })
    if (path === 'otp') {
      // Nobody has invited this address, and they did not come by an invite.
      if (request.postDataJSON().create_user === false && request.postDataJSON().email.startsWith('stranger')) {
        return json({ code: 422, error_code: 'otp_disabled', msg: 'Signups not allowed for otp' }, 422)
      }
      return json({})
    }
    if (path === 'rpc/is_address_invited') return json(false)
    if (path === 'rpc/am_i_invited') return json(state.invited)
    if (path === 'rpc/peek_personal_invite') return json(options.invited === false ? null : { from: 'Doğa Şimşek', first: 'Doğa', photo: null, instruments: ['drums'] })
    if (path === 'rpc/accept_personal_invite') {
      state.invited = true
      return json(null)
    }
    if (path === 'rpc/invite_somebody') return json('secret-2')
    if (path === 'rpc/create_profile') {
      const { born_on, reasons, ...own } = request.postDataJSON() as Record<string, unknown> & { first_name: string; last_name?: string }
      if (own['address'] && whose(own['address'] as string)) {
        return json({ code: 'P0001', hint: 'address', message: `Somebody else has just taken ${String(own['address'])}. Choose another.` }, 400)
      }
      return json(makeProfile({ ...own, slug: own['address'] ?? 'new-here', name: [own.first_name, own.last_name].filter(Boolean).join(' '), followers: 0, profile_details: { born_on, reasons } }).slug)
    }
    if (path === 'rpc/create_band') {
      const { name, address = 'new-band', city = null, country = null, parts } = request.postDataJSON() as { name: string; address?: string; city?: string; country?: string; parts: { slug: string; label: string; mine: boolean }[] }
      const band_id = 'band-3'
      tables['bands']!.push({ id: band_id, slug: address, name, tagline: null, photo: null, genres: [], city, country, followers: 0, visibility: 'private', personal_of: null, owner: true })
      tables['band_roles']!.push(...parts.map((part, position) => ({ id: `n${position}`, band_id, slug: part.slug, label: part.label, slots: 1, view: 'musician', position })))
      tables['band_members']!.push({ id: 'm9', band_id, slug: 'selcuk', first_name: 'Selçuk', last_name: 'Demir', position: 0 })
      tables['member_roles']!.push(...parts.flatMap((part, position) => (part.mine ? [{ member_id: 'm9', role_id: `n${position}`, band_id, position }] : [])))
      return json(address)
    }
    if (path === 'rpc/find_address') {
      const { address } = request.postDataJSON() as { address: string }
      const found = whose(state.moved[address] ?? address)
      return json(found && (found.kind === 'band' || signedIn) ? [{ kind: found.kind, slug: found.row['slug'] }] : [])
    }
    if (path === 'rpc/find_number') {
      const { number } = request.postDataJSON() as { number: number }
      const kinds = { event: 'events', setlist: 'setlists', song: 'songs' }
      return json(Object.entries(kinds).flatMap(([kind, table]) =>
        tables[table]!.filter((row) => row['number'] === number && !row['archived_at'] && forMembers(table, row, member)).map((row) => ({ kind, band: tables['bands']!.find((b) => b['id'] === row['band_id'])!['slug'] })),
      ))
    }
    if (path === 'rpc/check_addresses') {
      const { wanted, band } = request.postDataJSON() as { wanted: string[]; band?: string }
      const mine = (row: Record<string, unknown>) => (band ? row['id'] === band : row['user_id'] === user.id)
      return json(wanted.map((address) => {
        const found = whose(state.moved[address] ?? address)
        return { address, state: found ? (mine(found.row) ? 'yours' : 'taken') : ['discover', 'account'].includes(address) ? 'taken' : 'free' }
      }))
    }
    if (path === 'rpc/choose_address') {
      const { wanted, band } = request.postDataJSON() as { wanted: string; band?: string }
      if (whose(wanted)) return json({ code: '23505', message: 'Somebody else has that address.' }, 409)
      const rows = band ? tables['bands']!.filter((b) => b['id'] === band) : [...tables['profiles']!.filter((p) => p['user_id'] === user.id), ...tables['bands']!.filter((b) => b['personal_of'] === user.id)]
      state.moved[rows[0]!['slug'] as string] = wanted
      for (const row of rows) row['slug'] = wanted
      return json(wanted)
    }
    if (path === 'rpc/band_people') {
      return json(request.postDataJSON().band === band_id ? [{ member_id: 'm2', user_id: 'user-2', slug: 'doga-simsek', photo: null, instruments: ['drums'] }] : [])
    }
    if (path === 'rpc/profile_bands') {
      const { id, slug, name, tagline, photo, genres, followers } = tables['bands']![0]!
      return json([{ id, slug, name, tagline, photo, genres, followers, plays: ['keys'] }])
    }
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
      state.invited = true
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
      if (!signedIn) return json([])
      if (!url.searchParams.get('select')?.includes('bands')) return json([{ member_id: 'm1', user_id: user.id, access: options.owner ? 'owner' : 'editor' }])
      const mine = tables['bands']!.filter((band) => band['personal_of'] === user.id || band['owner'] || (state.joined && band['id'] === band_id))
      return json(mine.map((bands) => ({
        access: bands['id'] === band_id && !options.owner ? 'editor' : 'owner',
        bands,
        band_members: bands['id'] === band_id ? { id: 'm1', slug: 'selcuk' } : tables['band_members']!.find((m) => m['band_id'] === bands['id']),
      })))
    }
    if (request.method() === 'GET' && path === 'bands' && url.searchParams.get('select')?.includes('songs(')) {
      const book = tables['bands']!.filter((band) => url.searchParams.get('personal_of') === `eq.${String(band['personal_of'])}`)
      return json(book.map((band) => ({ ...band, songs: tables['songs']!.filter((s) => s['band_id'] === band['id']) })))
    }
    if (path === 'setlists' && request.method() === 'PATCH') {
      if (state.offline) return route.abort()
      const found = member ? matching(tables[path]!, url) : []
      for (const row of found) Object.assign(row, request.postDataJSON())
      return json(found)
    }
    if (['profiles', 'profile_details', 'bands', 'events'].includes(path) && request.method() === 'PATCH') {
      const found = matching(tables[path === 'profile_details' ? 'profiles' : path]!, url)
      for (const row of found) Object.assign(row, path === 'profile_details' ? { profile_details: { ...(row['profile_details'] as object), ...request.postDataJSON() } } : request.postDataJSON())
      return json(found.map((row) => ({ ...row, name: row['first_name'] ? [row['first_name'], row['last_name']].filter(Boolean).join(' ') : row['name'] })))
    }
    if (path.endsWith('_follows') && request.method() !== 'GET') {
      if (request.method() === 'POST') tables[path]!.push({ follower: user.id, ...request.postDataJSON() })
      else tables[path] = tables[path]!.filter((row) => !matching([row], url).length)
      return route.fulfill({ status: 201, headers: { 'access-control-allow-origin': '*' } })
    }
    if (request.method() === 'POST' && ['events', 'setlists', 'band_members', 'band_roles', 'member_roles', 'song_lyrics'].includes(path)) {
      const rows = [request.postDataJSON()].flat() as Record<string, unknown>[]
      tables[path]!.push(...rows.map((row) => ({ id: `new-${tables[path]!.length}`, archived_at: null, version: 1, ...(path === 'setlists' && { visibility: 'public' }), ...numbered(path), ...row })))
      return route.fulfill({ status: 201, headers: { 'access-control-allow-origin': '*' } })
    }
    if (path === 'songs' && request.method() === 'PATCH') {
      if (state.offline) return route.abort()
      // Row level security: nobody else finds a row to change.
      if (!state.joined || !signedIn) return json([])
      const change = request.postDataJSON() as { slug?: string; archived_at?: string | null }
      if (change.archived_at === undefined) state.sound.push(change)
      const song = tables['songs']!.find((row) => `eq.${String(row['id'])}` === url.searchParams.get('id'))
      if (!song) return json([])
      if (change.slug && tables['songs']!.some((row) => row !== song && row['band_id'] === song['band_id'] && row['slug'] === change.slug)) return json({ code: '23505', message: 'duplicate key value' }, 409)
      Object.assign(song, request.postDataJSON(), { version: Number(song['version']) + 1 })
      return json([song])
    }
    if (request.method() === 'POST' && ['songs', 'setlist_items', 'setlist_lineup'].includes(path)) {
      if (state.offline) return route.abort()
      if (!state.joined || !signedIn) return json({ code: '42501', message: 'new row violates row-level security policy' }, 403)
      const rows = [request.postDataJSON()].flat() as Record<string, unknown>[]
      const made = rows.map((row) => (path === 'songs' ? { ...song('', '', ''), chart: null, version: 1, ...numbered(path), ...row } : { notes: null, segue: false, ...row }))
      const taken = (row: Record<string, unknown>) => tables[path]!.some((old) => old['id'] === row['id'] || (old['setlist_id'] === row['setlist_id'] && old['position'] === row['position']))
      if (path === 'setlist_items' && made.some(taken)) return json({ code: '23505', message: 'duplicate key value' }, 409)
      // As when it arrived the first time, and the phone never heard about it.
      const known = (row: Record<string, unknown>) => tables['songs']!.some((old) => old['id'] === row['id'] || (old['band_id'] === row['band_id'] && old['slug'] === row['slug']))
      if (path === 'songs' && made.some(known)) return json({ code: '23505', message: 'duplicate key value' }, 409)
      tables[path]!.push(...made)
      if (url.searchParams.has('select')) return json(made[0], 201)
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
      if (state.offline) return route.abort()
      const gone = member ? matching(tables[path]!, url) : []
      tables[path] = tables[path]!.filter((row) => !gone.includes(row))
      // Who plays it goes with it.
      tables['setlist_lineup'] = tables['setlist_lineup']!.filter((row) => !gone.some((item) => item['id'] === row['item_id']))
      return json(gone)
    }
    if (path === 'event_rsvps' && request.method() === 'POST') {
      state.rsvp = request.postDataJSON()
      return route.fulfill({ status: 201, headers: { 'access-control-allow-origin': '*' } })
    }
    const found = matching((tables[path] ?? []).filter((row) => forMembers(path, row, member)), url).toSorted((a, b) => {
      const [by, way] = url.searchParams.get('order')?.split('.') ?? []
      return by === 'position' && path === 'setlist_items' ? (way === 'desc' ? -1 : 1) * (Number(a['position']) - Number(b['position'])) : 0
    })
    // Nobody without a profile sees anybody else's.
    if (path === 'profiles' && !(signedIn && tables['profiles']!.some((p) => p['user_id'] === user.id))) return json([])
    const wanted = url.searchParams.get('select') ?? ''
    const rows = found.map((row) => ({
      ...row,
      ...(wanted.includes('band_roles(') && { band_roles: tables['band_roles']!.filter((r) => r['band_id'] === row['id']), band_members: [{ count: tables['band_members']!.filter((m) => m['band_id'] === row['id']).length }] }),
      ...(wanted.includes('bands!inner') && { bands: tables['bands']!.find((band) => band['id'] === row['band_id']) }),
      ...(wanted.includes('profiles!') && { profiles: tables['profiles']!.find((p) => p['user_id'] === (wanted.includes('followed_fkey') ? row['followed'] : row['follower'])) }),
    }))
    return json(request.headers()['accept']?.includes('vnd.pgrst.object') ? rows[0] : rows)
  })
  return state
}

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64')

/** The few filters that the app uses, for columns that the rows have. */
function matching(rows: Record<string, unknown>[], url: URL) {
  return rows.filter((row) =>
    [...url.searchParams].every(([column, filter]) => {
      if (column !== 'or') return fits(row, column, filter)
      // What is between brackets has commas of its own.
      const either = filter.slice(1, -1).match(/(?:[^,({]|\([^)]*\)|\{[^}]*\})+/g) ?? []
      return either.some((one) => fits(row, one.slice(0, one.indexOf('.')), one.slice(one.indexOf('.') + 1)))
    }),
  )
}
function fits(all: Record<string, unknown>, column: string, filter: string): boolean {
  const row = { search: searchOf(all), ...all }
  if (!(column in row)) return true
  const value = (row as Record<string, unknown>)[column]
  const [how = '', ...rest] = filter.split('.')
  const wanted = rest.join('.')
  if (how === 'eq') return String(value) === wanted
  if (how === 'is') return value === null
  if (how === 'in') return wanted.slice(1, -1).split(',').includes(String(value))
  if (how === 'like') return new RegExp(`^${wanted.replaceAll('%', '.*')}$`).test(String(value))
  if (how === 'ov') return wanted.slice(1, -1).split(',').some((word) => (value as string[]).includes(word))
  if (how === 'cs') return wanted.slice(1, -1).split(',').every((word) => (value as string[]).includes(word))
  return true
}
/** Worked out by the database. */
const searchOf = ({ name, slug, city, country }: Record<string, unknown>) =>
  [slugOf(String(name)), slug, city && `${slugOf(String(city))}-${country === 'GB' ? 'uk' : String(country).toLowerCase()}`].filter(Boolean).join(' ')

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
