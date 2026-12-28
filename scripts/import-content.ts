#!/usr/bin/env tsx
/**
 * Turns everything under `content/` into one SQL transaction on stdout.
 *
 *   npm run -s db:import-sql > import.sql
 *
 * It refuses to touch a band that is already in the database: once people edit
 * songs in the app, the YAML is the older copy.
 */
import { loadContent } from '../build/load-content.ts'
import { chartFromSong } from '../src/features/music/chart-doc.ts'
import { ChartDocSchema } from '../src/features/music/chart-schema.ts'

const { band, concerts, songs } = loadContent()

const seconds = (duration: string) => {
  const [m, s] = duration.split(':').map(Number)
  return m! * 60 + s!
}

const payload = {
  band: { slug: band.slug, name: band.name, tagline: band.tagline },
  roles: band.roles.map((role, position) => ({ ...role, slug: role.id, id: undefined, position })),
  members: band.members.map((m, position) => ({ slug: m.id, first_name: m.first, last_name: m.last, position })),
  member_roles: band.members.flatMap((m) =>
    m.roles.map((role, position) => ({ member: m.id, role, position })),
  ),
  songs: Object.values(songs).map((song) => ({
    slug: song.id,
    title: song.title,
    artist: song.artist,
    key: song.key,
    meter: song.meter,
    tempo: song.tempo,
    feel: song.feel,
    style: song.style,
    duration_seconds: song.duration === undefined ? undefined : seconds(song.duration),
    notes: song.notes,
    transition_in: song.transitions.in,
    transition_out: song.transitions.out,
    links: song.links,
    tags: song.tags,
    chart: ChartDocSchema.parse(chartFromSong(song)),
    lyrics: song.lyrics,
  })),
  concerts: concerts.map((c) => ({
    slug: c.slug,
    title: c.title,
    held_on: c.date,
    venue: c.venue,
    doors: c.doors,
    notes: c.notes,
  })),
  items: concerts.flatMap((c) =>
    c.setlist.map((entry, position) =>
      entry.kind === 'song'
        ? { concert: c.slug, position, kind: 'song', song: entry.song, notes: entry.notes, segue: entry.segue }
        : { concert: c.slug, position, kind: 'break', segue: false, break_title: entry.title, break_minutes: entry.minutes },
    ),
  ),
  lineup: concerts.flatMap((c) =>
    c.setlist.flatMap((entry, item) =>
      entry.kind === 'song'
        ? Object.entries(entry.lineup).flatMap(([role, people]) =>
            people.map((member, position) => ({ concert: c.slug, item, role, member, position })),
          )
        : [],
    ),
  ),
}

const json = JSON.stringify(payload)
if (json.includes('$content$')) throw new Error('content contains the SQL quoting tag')

console.log(`do $import$
declare
  p jsonb := $content$${json}$content$;
  b uuid;
begin
  if exists (select 1 from public.bands where slug = p #>> '{band,slug}') then
    raise exception 'band "%" is already in this database; not importing over it', p #>> '{band,slug}';
  end if;

  insert into public.bands (slug, name, tagline, visibility)
  values (p #>> '{band,slug}', p #>> '{band,name}', p #>> '{band,tagline}', 'public')
  returning id into b;

  insert into public.band_roles (band_id, slug, label, slots, view, position)
  select b, slug, label, slots, view, position
  from jsonb_to_recordset(p -> 'roles')
    as x(slug text, label text, slots smallint, view text, position integer);

  insert into public.band_members (band_id, slug, first_name, last_name, position)
  select b, slug, first_name, last_name, position
  from jsonb_to_recordset(p -> 'members')
    as x(slug text, first_name text, last_name text, position integer);

  insert into public.member_roles (member_id, role_id, band_id, position)
  select m.id, r.id, b, x.position
  from jsonb_to_recordset(p -> 'member_roles') as x(member text, role text, position integer)
  left join public.band_members m on m.band_id = b and m.slug = x.member
  left join public.band_roles r on r.band_id = b and r.slug = x.role;

  insert into public.songs (band_id, slug, title, artist, key, meter, tempo, feel, style,
    duration_seconds, notes, transition_in, transition_out, links, tags, chart)
  select b, slug, title, artist, key, meter, tempo, feel, style, duration_seconds, notes,
    transition_in, transition_out, links, tags, chart
  from jsonb_to_recordset(p -> 'songs') as x(slug text, title text, artist text, key text,
    meter text, tempo smallint, feel text, style text, duration_seconds integer, notes text,
    transition_in text, transition_out text, links jsonb, tags text[], chart jsonb);

  insert into public.song_lyrics (song_id, band_id, body)
  select s.id, b, x.lyrics
  from jsonb_to_recordset(p -> 'songs') as x(slug text, lyrics text)
  join public.songs s on s.band_id = b and s.slug = x.slug
  where x.lyrics is not null;

  insert into public.setlists (band_id, slug, title)
  select b, slug, title from jsonb_to_recordset(p -> 'concerts') as x(slug text, title text);

  insert into public.events (band_id, slug, title, held_on, venue, doors, notes, setlist_id)
  select b, x.slug, x.title, x.held_on, x.venue, x.doors, x.notes, l.id
  from jsonb_to_recordset(p -> 'concerts')
    as x(slug text, title text, held_on date, venue text, doors text, notes text)
  join public.setlists l on l.band_id = b and l.slug = x.slug;

  -- Left joins on purpose: an unknown name becomes a null and fails a
  -- constraint, where an inner join would quietly drop the row.
  insert into public.setlist_items (setlist_id, band_id, position, kind, song_id, notes, segue,
    break_title, break_minutes)
  select c.id, b, x.position, x.kind, s.id, x.notes, x.segue, x.break_title, x.break_minutes
  from jsonb_to_recordset(p -> 'items') as x(concert text, position integer, kind text, song text,
    notes text, segue boolean, break_title text, break_minutes smallint)
  left join public.setlists c on c.band_id = b and c.slug = x.concert
  left join public.songs s on s.band_id = b and s.slug = x.song;

  insert into public.setlist_lineup (item_id, role_id, member_id, band_id, position)
  select i.id, r.id, m.id, b, x.position
  from jsonb_to_recordset(p -> 'lineup')
    as x(concert text, item integer, role text, member text, position smallint)
  left join public.setlists c on c.band_id = b and c.slug = x.concert
  left join public.setlist_items i on i.setlist_id = c.id and i.position = x.item
  left join public.band_roles r on r.band_id = b and r.slug = x.role
  left join public.band_members m on m.band_id = b and m.slug = x.member;
end
$import$;`)
