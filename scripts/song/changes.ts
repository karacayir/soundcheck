import type { SongRow } from '../../src/content/from-database.ts'
import { barsToString } from '../../src/features/music/chart-doc.ts'
import type { ChartDoc } from '../../src/features/music/chart-schema.ts'
import type { SongColumns } from './columns.ts'

const LABEL: Partial<Record<keyof SongColumns, string>> = {
  duration_seconds: 'length',
  style: 'groove',
  count_in: 'count-in',
  transition_in: 'way in',
  transition_out: 'way out',
}

const show = (value: unknown) => (value === null || value === undefined || value === '' ? 'nothing' : String(value).trim().replace(/\s*\n\s*/g, ' '))

function sections(chart: ChartDoc, meter: string): Map<string, string> {
  return new Map(
    chart.sections.map((s) => [
      s.id,
      `${s.label}: ${barsToString(s.bars, meter) ?? `${s.bars.length} bars`}${s.repeat > 1 ? ` ×${s.repeat}` : ''}${s.cue ? ` (${s.cue})` : ''}`,
    ]),
  )
}

/** What saving would change about a song, one line each, in words. Empty when it is all the same. */
export function songChanges(row: SongRow | undefined, next: SongColumns): string[] {
  const out: string[] = []
  // save_song leaves these two alone, so a difference in them would never go away.
  const { chart, links: _links, tags: _tags, ...plain } = next
  for (const [name, value] of Object.entries(plain) as Array<[keyof typeof plain, unknown]>) {
    const before = row?.[name] ?? null
    if (before !== (value ?? null)) out.push(`${LABEL[name] ?? name}: ${row ? `${show(before)} → ` : ''}${show(value)}`)
  }

  const now = chart as unknown as ChartDoc
  const was = row ? (row.chart as unknown as ChartDoc) : { schema: 1 as const, sections: [], cues: [] }
  const [a, b] = [sections(was, row?.meter ?? next.meter), sections(now, next.meter)]
  for (const [id, text] of b) if (a.get(id) !== text) out.push(a.has(id) ? `chart  ${a.get(id)}  →  ${text}` : `chart  + ${text}`)
  for (const [id, text] of a) if (!b.has(id)) out.push(`chart  − ${text}`)
  if (!out.some((line) => line.startsWith('chart')) && [...a.keys()].join() !== [...b.keys()].join()) {
    out.push('chart  sections in another order')
  }
  const cues = (chart: ChartDoc) => chart.cues.map((cue) => `${cue.at ?? ''}:${cue.bar ?? ''}:${cue.text}`)
  const added = cues(now).filter((cue) => !cues(was).includes(cue)).length
  const gone = cues(was).filter((cue) => !cues(now).includes(cue)).length
  if (added || gone) out.push(`cues  ${added} added, ${gone} taken out`)
  const lines = (chart: ChartDoc) => Object.entries(chart.timing ?? {}).flatMap(([id, beats]) => beats.flatMap((beat, i) => (beat === null ? [] : [`${id}:${i}:${beat}`])))
  const [timed, wasTimed] = [lines(now), lines(was)]
  if (timed.length !== wasTimed.length || timed.some((line) => !wasTimed.includes(line))) {
    out.push(`timing  ${timed.length} lines have their beat, ${wasTimed.length} had`)
  }
  return out
}

/** The same for the words. It counts lines and never prints them. */
export function wordChanges(saved: string | undefined, next: string): string[] {
  if (next.trim() === (saved ?? '').trim()) return []
  const lines = (text: string) => text.split('\n').filter((line) => line.trim() && !/^\s*\[[^\]]+\]\s*$/.test(line))
  const [before, after] = [lines(saved ?? ''), lines(next)]
  if (!before.length) return [`words  ${after.length} lines`]
  const fresh = after.filter((line) => !before.includes(line)).length
  const lost = before.filter((line) => !after.includes(line)).length
  const what = fresh || lost ? `${fresh} new, ${lost} gone` : 'the same lines, with other headings, gaps or order'
  return [`words  ${before.length} lines → ${after.length}: ${what}`]
}

export type Fate = 'same' | 'save' | 'theirs'

/** What somebody typed in the app since this computer last saw it stays theirs, unless told otherwise. */
export function fateOf(changes: string[], version: number | undefined, seen: number, over: boolean): Fate {
  if (!changes.length) return 'same'
  return !over && (version ?? 0) > seen ? 'theirs' : 'save'
}
