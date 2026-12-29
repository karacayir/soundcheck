import type { Json } from '../../src/lib/database.types.ts'
import type { Song } from '../../src/content/types.ts'
import { chartFromSong } from '../../src/features/music/chart-doc.ts'
import { ChartDocSchema } from '../../src/features/music/chart-schema.ts'

/** A song file as the columns of `songs`. The words are left out: they have a table of their own. */
export function columnsFromSong(song: Song) {
  const [m, s] = (song.duration ?? '').split(':').map(Number)
  return {
    title: song.title,
    artist: song.artist ?? null,
    key: song.key ?? null,
    meter: song.meter,
    tempo: song.tempo ?? null,
    feel: song.feel,
    style: song.style,
    count_in: song.countIn,
    duration_seconds: song.duration === undefined ? null : m! * 60 + s!,
    notes: song.notes ?? null,
    transition_in: song.transitions.in ?? null,
    transition_out: song.transitions.out ?? null,
    links: song.links as NonNullable<Json>,
    tags: song.tags,
    chart: ChartDocSchema.parse(chartFromSong(song)) as unknown as NonNullable<Json>,
  }
}

export type SongColumns = ReturnType<typeof columnsFromSong>
