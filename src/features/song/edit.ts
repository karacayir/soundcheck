import { clock, type SongRow } from '@/content/from-database'
import { barsFromString, barsToString, isBlank } from '@/features/music/chart-doc'
import type { ChartBar, ChartDoc } from '@/features/music/chart-schema'

/** What the form holds: everything as text, the way it is typed. */
export interface SongDraft {
  title: string
  artist: string
  key: string
  meter: string
  tempo: string
  feel: string
  style: string
  countIn: string
  duration: string
  notes: string
  transitionIn: string
  transitionOut: string
  lyrics: string
  sections: SectionDraft[]
}

export interface SectionDraft {
  id: string
  label: string
  repeat: string
  cue: string
  /** The bar string, or null when the bars say more than one can. */
  chords: string | null
  /** As loaded, so that whatever the form cannot show survives a save. */
  bars: ChartBar[]
}

export function draftFromRow(row: SongRow, lyrics: string): SongDraft {
  const chart = row.chart as unknown as ChartDoc
  return {
    title: row.title,
    artist: row.artist ?? '',
    key: row.key ?? '',
    meter: row.meter,
    tempo: row.tempo === null ? '' : String(row.tempo),
    feel: row.feel,
    style: row.style,
    countIn: String(row.count_in),
    duration: clock(row.duration_seconds) ?? '',
    notes: row.notes ?? '',
    transitionIn: row.transition_in ?? '',
    transitionOut: row.transition_out ?? '',
    lyrics,
    sections: chart.sections.map((section) => ({
      id: section.id,
      label: section.label,
      repeat: String(section.repeat),
      cue: section.cue ?? '',
      chords: isBlank(section.bars) ? '' : barsToString(section.bars, row.meter),
      bars: section.bars,
    })),
  }
}

/** The first thing that cannot be saved, in words, or null. */
export function problemWith(draft: SongDraft): string | null {
  if (!draft.title.trim()) return 'The song needs a title.'
  if (!/^[1-9]\d?\/(1|2|4|8|16|32)$/.test(draft.meter.trim())) return 'Time must look like 4/4, 6/8 or 7/8.'
  const tempo = Number(draft.tempo)
  if (draft.tempo.trim() && !(Number.isInteger(tempo) && tempo >= 20 && tempo <= 400)) {
    return 'Tempo must be a whole number from 20 to 400.'
  }
  if (draft.duration.trim() && !/^\d{1,2}:[0-5]\d$/.test(draft.duration.trim())) {
    return 'Length must look like 3:45.'
  }
  for (const section of draft.sections) {
    if (!section.label.trim()) return 'Every section needs a name.'
    const repeat = Number(section.repeat)
    if (!(Number.isInteger(repeat) && repeat >= 1 && repeat <= 99)) {
      return `"${section.label}" must be played between 1 and 99 times.`
    }
  }
  return null
}

const orNull = (text: string) => text.trim() || null

/** The draft as database columns. `original` supplies what the form does not show. */
export function rowFromDraft(draft: SongDraft, original: SongRow) {
  const meter = draft.meter.trim()
  const chart = original.chart as unknown as ChartDoc
  const [m, s] = draft.duration.trim().split(':').map(Number)
  const kept = new Set(draft.sections.map((section) => section.id))
  return {
    title: draft.title.trim(),
    artist: orNull(draft.artist),
    key: orNull(draft.key),
    meter,
    tempo: draft.tempo.trim() ? Number(draft.tempo) : null,
    feel: draft.feel,
    style: draft.style,
    count_in: Number(draft.countIn),
    duration_seconds: draft.duration.trim() ? m! * 60 + s! : null,
    notes: orNull(draft.notes),
    transition_in: orNull(draft.transitionIn),
    transition_out: orNull(draft.transitionOut),
    chart: {
      ...chart,
      sections: draft.sections.map((section) => ({
        id: section.id,
        label: section.label.trim(),
        repeat: Number(section.repeat),
        ...(section.cue.trim() ? { cue: section.cue.trim() } : {}),
        bars:
          section.chords === null || (section.chords.trim() === '' && isBlank(section.bars))
            ? section.bars
            : barsFromString(section.chords, meter),
      })),
      // A cue for a section that was removed belongs to the whole song now.
      cues: chart.cues.map((cue) => (cue.at && !kept.has(cue.at) ? { text: cue.text } : cue)),
    } satisfies ChartDoc,
  }
}

export function newSection(existing: SectionDraft[]): SectionDraft {
  let n = existing.length + 1
  while (existing.some((section) => section.id === `section-${n}`)) n += 1
  return { id: `section-${n}`, label: '', repeat: '1', cue: '', chords: '', bars: [] }
}
