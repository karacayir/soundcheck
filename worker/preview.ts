/**
 * What a chat app shows under a link. WhatsApp, iMessage, Telegram and the rest
 * read it from the page's <head> without running any of its scripts, so it has
 * to be in the HTML already when that leaves the server.
 */

import { isNumber, OWN } from '../src/lib/paths.ts'

/** The pictures in public/previews/, and what is written on each (see scripts/previews/). */
export const CARDS = {
  site: 'The whole band, on the same page.',
  invite: 'You’re invited.',
  show: 'The whole set, in one link.',
  song: 'Words if you sing. The chart if you play.',
} as const

export type Card = keyof typeof CARDS

export interface Preview {
  title: string
  description: string
  card: Card
}

/** Reads rows from the database as somebody who is not signed in: only what is public comes back. */
export type Ask = <Row>(table: string, query: Record<string, string>) => Promise<Row[]>

/** For every address without a preview of its own, and whenever the database does not answer. */
export const SITE: Preview = {
  title: 'Soundcheck',
  description: 'Every song your band plays, the way each of you reads it. With a band to practise with at home, and a page that moves by itself on stage.',
  card: 'site',
}

/** From one person to another. Who sent it is part of the secret, and stays in the app. */
const INVITE: Preview = {
  title: 'You’re invited to Soundcheck',
  description: 'Setlists, lyrics and charts for the songs you play, alone or with your band. Invite only, and this is your invite.',
  card: 'invite',
}

export async function previewFor(url: URL, ask: Ask): Promise<Preview> {
  const path = url.pathname.split('/').filter(Boolean).map(decodeURIComponent)
  if (path[0] === 'join') return url.searchParams.has('band') ? invitePreview(url.searchParams.get('band'), ask) : INVITE
  // Links from before had /bands in front.
  const [at, show, last] = path[0] === 'bands' ? path.slice(1) : path
  if (!at || !ADDRESS.test(at) || (OWN as readonly string[]).includes(at)) return SITE
  const song = last === 'print' ? undefined : last
  // A number is the same wherever its band is by now.
  if (isNumber(song)) return (await songPreview({ number: `eq.${song}` }, ask)) || SITE
  if (isNumber(show) && !song) {
    const found = await Promise.all([
      showPreview({ number: `eq.${show}` }, ask),
      setlistPreview(show, ask),
      songPreview({ number: `eq.${show}` }, ask),
    ])
    return found.find((preview) => preview !== null) ?? SITE
  }
  const below = (band: string) => {
    if (!show) return bandPreview(band, ask)
    // From before there were numbers.
    const named = { slug: `eq.${song ?? show}`, 'bands.slug': `eq.${band}` }
    return song ? songPreview(named, ask) : showPreview(named, ask)
  }

  const band = at.toLowerCase()
  const preview = await below(band)
  if (preview) return preview
  // It can have moved since somebody sent the link. A person is never told about: only bands show themselves to everybody.
  const [found] = await ask<{ kind: string; slug: string }>('rpc/find_address', { address: band })
  return (found?.kind === 'band' && found.slug !== band && (await below(found.slug))) || SITE
}
const ADDRESS = /^[a-z0-9]+(-[a-z0-9]+)*$/i

/** The invite itself comes after the #, which never gets here. The band's name is all there is to tell. */
async function invitePreview(slug: string | null, ask: Ask): Promise<Preview> {
  const name = slug && (await bandName(slug, ask).catch(() => null))
  return {
    title: `Join ${name || 'your band'} on Soundcheck`,
    description:
      'There is a place for you in the band. Every song opens the way you need it: words if you sing, the chart if you play.',
    card: 'invite',
  }
}

/** These are null when there is no such thing, or not for everybody. */
async function bandPreview(slug: string, ask: Ask): Promise<Preview | null> {
  const name = await bandName(slug, ask)
  if (!name) return null
  return { title: name, description: 'Songs, members, setlists and events.', card: 'site' }
}

async function bandName(slug: string, ask: Ask): Promise<string | undefined> {
  const [band] = await ask<{ name: string }>('bands', { select: 'name', slug: `eq.${slug}`, personal_of: 'is.null' })
  return band?.name
}

interface ShowRow {
  title: string
  held_on: string | null
  starts_at: string | null
  venue: string | null
  rsvp_open: boolean
  setlist_id?: string | null
  bands: { name: string }
  /** Null when there is none, and when the band keeps it to itself. */
  setlists: { setlist_items: { songs: { archived_at: string | null } | null }[] } | null
}

/** Breaks have no song, and the app leaves out archived ones. */
const songsOf = ({ setlists }: Pick<ShowRow, 'setlists'>): string => {
  const songs = setlists?.setlist_items.filter((item) => item.songs && !item.songs.archived_at).length ?? 0
  return songs > 0 ? `${songs} song${songs === 1 ? '' : 's'}` : ''
}
const FOR_THE_BAND = 'Running order, lyrics and charts.'

async function showPreview(which: Record<string, string>, ask: Ask): Promise<Preview | null> {
  const [show] = await ask<ShowRow>('events', {
    select:
      'title,held_on,starts_at,venue,rsvp_open,setlist_id,bands!inner(name),setlists(setlist_items(songs(archived_at)))',
    ...which,
    archived_at: 'is.null',
  })
  if (!show) return null

  const when = [show.held_on && day(show.held_on), show.starts_at?.slice(0, 5)].filter(Boolean).join(', ')
  const facts = [when, show.venue, songsOf(show)].filter(Boolean)
  // No running order is promised to somebody who will not see one.
  const secret = Boolean(show.setlist_id) && !show.setlists
  return {
    title: `${show.title} · ${show.bands.name}`,
    description:
      [facts.join(' · '), show.rsvp_open ? 'Are you coming?' : secret ? '' : FOR_THE_BAND].filter(Boolean).join('. ') || `An event of ${show.bands.name}.`,
    card: show.rsvp_open ? 'invite' : secret ? 'site' : 'show',
  }
}

/** By its event, which has the name that people know it by. When and where is not what was passed on. */
async function setlistPreview(number: string, ask: Ask): Promise<Preview | null> {
  const [show] = await ask<Pick<ShowRow, 'title' | 'bands' | 'setlists'>>('events', {
    select: 'title,bands!inner(name),setlists!inner(setlist_items(songs(archived_at)))',
    'setlists.number': `eq.${number}`,
    archived_at: 'is.null',
  })
  if (!show) return null
  return {
    title: `${show.title} · ${show.bands.name}`,
    description: ['Setlist', songsOf(show)].filter(Boolean).join(' · ') + `. ${FOR_THE_BAND}`,
    card: 'show',
  }
}

interface SongRow {
  title: string
  artist: string | null
  key: string | null
  tempo: number | null
  bands: { name: string }
}

async function songPreview(which: Record<string, string>, ask: Ask): Promise<Preview | null> {
  const [song] = await ask<SongRow>('songs', {
    select: 'title,artist,key,tempo,bands!inner(name)',
    ...which,
    archived_at: 'is.null',
  })
  if (!song) return null
  const facts = [song.key, song.tempo && `${song.tempo} BPM`, 'lyrics and chart'].filter(Boolean)
  return {
    title: [song.title, song.artist].filter(Boolean).join(' · '),
    description: `How ${song.bands.name} plays it: ${facts.join(', ')}.`,
    card: 'song',
  }
}

/** `Sun 14 February 2027`. Whether a comma follows the weekday depends on the runtime, so none does. */
function day(date: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
    .format(new Date(date))
    .replace(',', '')
}

const START = '<!-- preview -->'
const END = '<!-- /preview -->'

/**
 * Puts a preview in the page, in place of the one between the two comments in
 * index.html. No og:url: some apps open that address instead of the one that
 * was shared, and an invite would arrive without its secret.
 */
export function withPreview(html: string, preview: Preview, origin: string): string {
  const from = html.indexOf(START)
  const to = html.indexOf(END)
  if (from < 0 || to < from) return html

  const tags = {
    'og:type': 'website',
    'og:site_name': 'Soundcheck',
    'og:title': preview.title,
    'og:description': preview.description,
    // Has to be a full address: WhatsApp does not look up relative ones.
    'og:image': `${origin}/previews/${preview.card}.jpg`,
    'og:image:type': 'image/jpeg',
    'og:image:width': '1200',
    'og:image:height': '630',
    'og:image:alt': CARDS[preview.card],
  }
  const lines = Object.entries(tags).map(([name, value]) => `<meta property="${name}" content="${escape(value)}" />`)
  // X reads the rest from the tags above.
  lines.push('<meta name="twitter:card" content="summary_large_image" />')
  return html.slice(0, from) + [START, ...lines, END].join('\n    ') + html.slice(to + END.length)
}

/** Titles are typed by people, and end up inside an attribute. */
function escape(text: string): string {
  return text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
}
