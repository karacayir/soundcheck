import { existsSync, readFileSync, statSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import worker from '../worker/index.ts'
import { CARDS, previewFor, SITE, withPreview, type Ask } from '../worker/preview.ts'

const LIVE = 'https://soundcheck-live.pages.dev'
const page = readFileSync('index.html', 'utf8')

/** A database with one row in every table. */
const rows: Record<string, object> = {
  bands: { name: 'Funky Monkey' },
  events: {
    title: 'The Gig',
    held_on: '2027-02-14',
    starts_at: '20:30:00',
    venue: 'Club',
    rsvp_open: false,
    bands: { name: 'Funky Monkey' },
    setlists: {
      setlist_items: [
        { songs: { archived_at: null } },
        { songs: { archived_at: null } },
        { songs: { archived_at: '2026-12-01' } },
        { songs: null },
      ],
    },
  },
  songs: { title: 'Taş', artist: 'Gökhan Türkmen', key: 'Am', tempo: 90, bands: { name: 'Funky Monkey' } },
}
const ask = (own: Record<string, object | null> = {}) =>
  vi.fn(async (table: string) => [{ ...rows, ...own }[table]].filter(Boolean)) as unknown as Ask
/** Only the table that has something with this number. */
const numbered = (table: string, filter = 'number'): Ask =>
  (async (asked: string, query: Record<string, string>) => (asked === table && query[filter] === 'eq.7654321' ? [rows[asked]] : [])) as unknown as Ask
const down: Ask = () => Promise.reject(new Error('down'))
const at = (path: string, from: Ask = ask()) => previewFor(new URL(path, LIVE), from)

describe('what a link says', () => {
  it('names the band somebody is invited to', async () => {
    expect(await at('/join?band=funky-monkey')).toMatchObject({
      title: 'Join Funky Monkey on Soundcheck',
      card: 'invite',
    })
  })

  it('still looks like an invite without the name', async () => {
    const plain = { title: 'Join your band on Soundcheck', card: 'invite' }
    expect(await at('/join?band=gone', ask({ bands: null }))).toMatchObject(plain)
    expect(await at('/join?band=funky-monkey', down)).toMatchObject(plain)
  })

  it('invites somebody who is in no band yet, without asking who sent it', async () => {
    const asked = ask()
    expect(await at('/join', asked)).toMatchObject({ title: 'You’re invited to Soundcheck', card: 'invite' })
    expect(asked).not.toHaveBeenCalled()
  })

  it('names a song that is on no setlist', async () => {
    expect(await at('/funky-monkey/songs/tas')).toMatchObject({ title: 'Taş · Gökhan Türkmen', card: 'song' })
  })

  it('keeps people to people who are here', async () => {
    // The database says nothing about them to somebody who is not signed in. If it ever did, this would not pass it on.
    for (const found of [null, { kind: 'person', slug: 'doga-simsek' }, { kind: 'person', slug: 'doga' }]) {
      expect(await at('/doga-simsek', ask({ bands: null, 'rpc/find_address': found }))).toBe(SITE)
    }
    const asked = ask()
    expect(await at('/people/doga-simsek', asked)).toBe(SITE)
    expect(asked).not.toHaveBeenCalled()
  })

  it('finds a band where it is now', async () => {
    const moved: Ask = async <Row,>(table: string, query: Record<string, string>) => {
      if (table === 'rpc/find_address') return [{ kind: 'band', slug: 'funky' }] as Row[]
      return (Object.values(query).includes('eq.funky') ? [rows[table]] : []) as Row[]
    }
    expect(await at('/funky-monkey', moved)).toMatchObject({ title: 'Funky Monkey' })
    expect(await at('/bands/funky-monkey/gig/tas', moved)).toMatchObject({ title: 'Taş · Gökhan Türkmen' })
    expect(await at('/funky-monkey/nothing', ask({ events: null }))).toBe(SITE)
  })

  it('knows an event, a setlist and a song by their number, whatever is in front of it', async () => {
    expect(await at('/funky-monkey/7654321', numbered('events'))).toEqual(await at('/funky-monkey/gig'))
    expect(await at('/funky-monkey/7654321/print', numbered('events'))).toEqual(await at('/funky-monkey/gig'))
    expect(await at('/funky-monkey/7654321', numbered('songs'))).toEqual(await at('/funky-monkey/gig/tas'))
    expect(await at('/an-old-name/1234567/7654321', numbered('songs'))).toEqual(await at('/funky-monkey/gig/tas'))
    // Whoever passes on a setlist does not invite to the show.
    const setlist = await at('/funky-monkey/7654321', numbered('events', 'setlists.number'))
    expect(setlist).toEqual({ title: 'The Gig · Funky Monkey', description: 'Setlist · 2 songs. Running order, lyrics and charts.', card: 'show' })
    expect(await at('/funky-monkey/7654321', numbered('nothing'))).toBe(SITE)
  })

  it('still knows the links from when every band was below /bands', async () => {
    expect(await at('/bands/funky-monkey/gig')).toEqual(await at('/funky-monkey/gig'))
    expect(await at('/bands/funky-monkey')).toMatchObject({ title: 'Funky Monkey', card: 'site' })
  })

  it('tells when and where a show is, and counts what is really played', async () => {
    const show = {
      title: 'The Gig · Funky Monkey',
      description: 'Sun 14 February 2027, 20:30 · Club · 2 songs. Running order, lyrics and charts.',
      card: 'show',
    }
    expect(await at('/funky-monkey/gig')).toEqual(show)
    expect(await at('/funky-monkey/gig/print')).toEqual(show)
  })

  it('leaves out what is not known yet', async () => {
    const events = { ...rows['events'], held_on: null, starts_at: null, venue: null, setlists: null }
    expect((await at('/funky-monkey/gig', ask({ events }))).description).toBe('Running order, lyrics and charts.')
  })

  it('promises no songs where the band keeps them to itself', async () => {
    const secret = { ...rows['events'], setlist_id: 'l', setlists: null }
    expect(await at('/funky-monkey/gig', ask({ events: secret }))).toEqual({ title: 'The Gig · Funky Monkey', description: 'Sun 14 February 2027, 20:30 · Club', card: 'site' })
    expect((await at('/funky-monkey/gig', ask({ events: { ...secret, rsvp_open: true } }))).description).toBe('Sun 14 February 2027, 20:30 · Club. Are you coming?')
    expect((await at('/funky-monkey/gig', ask({ events: { ...secret, held_on: null, starts_at: null, venue: null } }))).description).toBe('An event of Funky Monkey.')
  })

  it('invites guests to a show that takes answers', async () => {
    const preview = await at('/funky-monkey/gig', ask({ events: { ...rows['events'], rsvp_open: true } }))
    expect(preview.card).toBe('invite')
    expect(preview.description).toMatch(/Are you coming\?$/)
  })

  it('names a song', async () => {
    expect(await at('/funky-monkey/gig/tas')).toEqual({
      title: 'Taş · Gökhan Türkmen',
      description: 'How Funky Monkey plays it: Am, 90 BPM, lyrics and chart.',
      card: 'song',
    })
  })

  it('is about the site everywhere else, without asking the database', async () => {
    const asked = ask()
    for (const path of ['/', '/bands', '/account', '/discover', '/people', '/not%20an%20address/here']) expect(await at(path, asked)).toBe(SITE)
    expect(asked).not.toHaveBeenCalled()
  })
})

describe('the page', () => {
  it('has the preview of the site to begin with', () => {
    expect(withPreview(page, SITE, LIVE)).toBe(page)
  })

  it('takes any title without breaking', () => {
    const html = withPreview(page, { ...SITE, title: '"><script>$& R&B' }, LIVE)
    expect(html).toContain('content="&#34;&#62;&#60;script&#62;$&#38; R&#38;B"')
  })

  // An app that opens og:url instead of the link would lose the invite's secret.
  it('names no other address to open', () => {
    expect(page).not.toMatch(/og:url|rel="canonical"/)
  })

  it.each(Object.keys(CARDS))('has a picture that WhatsApp accepts: %s', (card) => {
    const file = `public/previews/${card}.jpg`
    expect(existsSync(file)).toBe(true)
    expect(statSync(file).size).toBeLessThan(600_000)
  })
})

describe('on Cloudflare', () => {
  afterEach(() => vi.unstubAllGlobals())

  const files = { fetch: vi.fn(async () => new Response(page, { headers: { etag: '"file"', 'x-kept': 'yes' } })) }
  const open = (address: string) => worker.fetch(new Request(address), { ASSETS: files })

  it('puts the preview of the address in the page, with the picture from the same site', async () => {
    const database = vi.fn(async (_url: string) => Response.json([rows['bands']]))
    vi.stubGlobal('fetch', database)
    const response = await open('https://dev.soundcheck-live.pages.dev/join?band=funky-monkey')
    const html = await response.text()
    expect(html).toContain('content="Join Funky Monkey on Soundcheck"')
    expect(html).toContain('content="https://dev.soundcheck-live.pages.dev/previews/invite.jpg"')
    expect(html).toContain('<div id="root"></div>')

    // Dev reads its own database, like the app does there.
    await open(`${LIVE}/join?band=funky-monkey`)
    const [dev, live] = database.mock.calls.map(([url]) => new URL(url).host)
    expect(dev).not.toBe(live)

    // The file's own etag would make every address look like the same page.
    expect(response.headers.get('etag')).toBeNull()
    expect(response.headers.get('x-kept')).toBe('yes')
  })

  it('leaves files alone', async () => {
    const database = vi.fn()
    vi.stubGlobal('fetch', database)
    const answer = await open(`${LIVE}/workbox-835c8c05.js`)
    expect(answer.headers.get('etag')).toBe('"file"')
    expect(database).not.toHaveBeenCalled()
  })

  it('opens the app all the same when the database is down', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('down')))
    for (const path of ['/funky-monkey/gig', '/%E0%A4%A']) {
      const response = await open(LIVE + path)
      expect(response.status).toBe(200)
      expect(await response.text()).toBe(page)
    }
  })

  it('hands over the plain page when putting a preview in it goes wrong', async () => {
    const failures = [() => Promise.reject(new Error('no file')), async () => new Response('', { status: 500 })]
    for (const failure of failures) {
      const fetch = vi.fn(async () => new Response(page)).mockImplementationOnce(failure)
      const response = await worker.fetch(new Request(LIVE), { ASSETS: { fetch } })
      expect(response.status).toBe(200)
      expect(await response.text()).toBe(page)
    }
  })
})
