import { clock } from '@/content/from-database'
import { beatsPerBar } from '@/features/music/chart'
import type { ChartBar } from '@/features/music/chart-schema'
import { transposeChord, transposeKey } from '@/features/music/transpose'
import { sungLines } from '@/features/music/words'
import {
  beatIn, deleteBars, insertBars, moveSection, removeSection, renameSection, resolved, setKey, setMeter, setNote, setWords, wordsBySection,
  type SongDoc,
} from './doc'
import { align, between, runs, same } from './merge'

/** Where on the page a change is marked, and where a tap on it leads. */
export type Where =
  | { kind: 'field'; field: keyof SongDoc }
  | { kind: 'section'; section: string }
  /** Where a section was, behind this one. Null: at the beginning. */
  | { kind: 'gone'; section: string; behind: string | null }
  | { kind: 'bar'; section: string; bar: number }
  | { kind: 'line'; section: string; line: number }
  | { kind: 'note'; cue: number; section?: string | undefined; bar?: number | undefined }

export interface Change {
  id: string
  /** `along`: another key, and all chords with it. */
  kind: 'field' | 'along' | 'order' | 'new' | 'gone' | 'name' | 'times' | 'cue' | 'bar' | 'line' | 'timing' | 'note' | 'rest'
  where: Where
  what: string
  before: string
  after: string
  /** The chords of a bar, or the words of a line. Null if there was none, or is none now. */
  was?: string[] | null
  is?: string[] | null
  /** Which bar or line it is. Of one that was taken out: which one it was, and before which one of now. */
  place?: number
  gap?: number
  /** All sections that are somewhere else, or all lines that are. */
  moved?: string[]
  lines?: number[]
  /** Takes back this one and leaves the others. For the document it was found in. */
  undo: (doc: SongDoc) => SongDoc
}

const FIELDS: Array<[keyof SongDoc, string]> = [
  ['title', 'Title'], ['artist', 'Artist'], ['key', 'Key'], ['tempo', 'Tempo'], ['meter', 'Time'], ['feel', 'Feel'], ['style', 'Groove'],
  ['countIn', 'Count-in'], ['seconds', 'Length'], ['transitionIn', 'Coming in'], ['transitionOut', 'Going out'], ['notes', 'Notes'],
]
const show = (field: keyof SongDoc, doc: SongDoc) => (field === 'seconds' ? (clock(doc.seconds) ?? '') : String(doc[field] ?? ''))

/* --------------------------------------------- chords, whatever they are called -- */

const sound = (symbol: string) => transposeChord(transposeChord(symbol, 1, 'sharp'), -1, 'sharp')
const sounds = (bar: ChartBar) => ({ ...bar, chords: bar.chords.map((chord) => ({ ...chord, symbol: sound(chord.symbol) })) })

/** Up and down again leaves other names behind: Ab comes back as G#. Where it sounds the same, the band's own names stay. */
export function respell(doc: SongDoc, like: SongDoc): SongDoc {
  const next = take(doc, like, like, sounds)
  return doc.key && like.key && transposeKey(doc.key, 0) === transposeKey(like.key, 0) ? { ...next, key: like.key } : next
}

/** Bars that are the same as those of `base` become the ones of `from` that are in their place. */
function take(doc: SongDoc, base: SongDoc, from: SongDoc, as: (bar: ChartBar) => ChartBar = (bar) => bar): SongDoc {
  const bars = (of: SongDoc, id: string) => of.sections.find((s) => s.id === id)?.bars ?? []
  return {
    ...doc,
    sections: doc.sections.map((s) => {
      const places = new Map(align(s.bars.map(as), bars(base, s.id).map(as)))
      return { ...s, bars: s.bars.map((bar, i) => bars(from, s.id)[places.get(i) ?? -1] ?? bar) }
    }),
  }
}

/** With `%` as the bar that it repeats. */
const meant = (bars: ChartBar[]) => bars.map(({ simile: _simile, ...bar }, i) => ({ ...bar, chords: resolved(bars, i) }))

/** Which bar is which: those that mean the same, and between them those that are written the same. */
function stayed(old: ChartBar[], now: ChartBar[]): Array<[number, number]> {
  const pairs = align(meant(old), meant(now))
  const more = between(pairs, old.length, now.length).flatMap((run) =>
    align(old.slice(run.a, run.a + run.gone), now.slice(run.b, run.b + run.come)).map(([a, b]): [number, number] => [run.a + a, run.b + b]),
  )
  return [...pairs, ...more].sort((a, b) => a[0] - b[0])
}
const barRuns = (old: ChartBar[], now: ChartBar[]) => between(stayed(old, now), old.length, now.length)

/** Bars that mean the same but are written differently, where that is not just because the bar before them changed. */
function rewritten(old: ChartBar[], now: ChartBar[]): Array<[number, number]> {
  const places = new Map(stayed(old, now))
  return [...places].filter(([a, b]) => a > 0 && b > 0 && places.get(a - 1) === b - 1 && !same(old[a], now[b]))
}

/** Counts the bars that are the same, in the same place. */
const alike = (a: SongDoc, b: SongDoc) => {
  const bars = new Map(b.sections.map((s) => [s.id, s.bars]))
  return a.sections.reduce((sum, s) => sum + s.bars.filter((bar, i) => same(bar, bars.get(s.id)?.[i])).length, 0)
}

/** `C G`, or `C, G on 4` when it is not simply shared out. */
function barText(bars: ChartBar[], at: number, meter: string): string {
  if (bars[at]!.simile) return '%'
  const chords = bars[at]!.chords.map((chord) => ({ symbol: chord.symbol, beat: beatIn(chord.at, meter) }))
  const even = chords.every(({ beat }, i) => Math.abs(beat - (i * beatsPerBar(meter)) / chords.length) < 0.01)
  return chords.map(({ symbol, beat }) => (even || beat === 0 ? symbol : `${symbol} on ${Math.floor(beat) + 1}`)).join(even ? ' ' : ', ') || 'empty'
}

const symbolsOf = (bars: ChartBar[], at: number) => (bars[at]!.simile ? resolved(bars, at) : bars[at]!.chords).map((chord) => chord.symbol)

/** What is somewhere else now. Of two that changed places it is the one that came later: the other one did not go anywhere. */
function movedIn(before: string[], after: string[]): string[] {
  const at = after.map((id) => before.indexOf(id))
  const early = (run: number[]) => run.reduce((sum, n) => sum + at[n]!, 0)
  const better = (a: number[], b: number[]) => (b.length > a.length || (b.length === a.length && early(b) < early(a)) ? b : a)
  // The longest run that kept its order stays. All others moved around it.
  const best: number[][] = []
  at.forEach((place, i) => best.push([...best.filter((run) => at[run.at(-1)!]! < place).reduce(better, []), i]))
  const stays = new Set(best.reduce(better, []))
  return after.filter((_, i) => !stays.has(i))
}

/* ---------------------------------------------------------------- all of them -- */

/** What is different, one entry for each thing that somebody did, as they would say it. */
export function changesOf(before: SongDoc, after: SongDoc): Change[] {
  if (same(before, after)) return []
  const out: Change[] = []
  const labelOf = (id: string | undefined) => after.sections.find((s) => s.id === id)?.label || 'Section'

  // Another key or time signature changes every bar. That is one change, not a hundred.
  let base = before.meter === after.meter ? before : setMeter(before, after.meter)
  let along = false
  if (before.key && after.key && before.key !== after.key) {
    const moved = respell(setKey(base, after.key, true), after)
    along = alike(moved, after) > alike(base, after)
    if (along) base = moved
  }
  /** What was only carried along becomes exactly what it was, and the rest goes back by the same way. */
  const back = (doc: SongDoc, how: (doc: SongDoc) => SongDoc) => {
    const changed = how(doc)
    const old = take(doc, base, before)
    return { ...changed, sections: changed.sections.map((s, i) => ({ ...s, bars: s.bars.map((bar, n) => (old.sections[i]!.bars[n] === doc.sections[i]!.bars[n] ? bar : old.sections[i]!.bars[n]!)) })) }
  }

  for (const [field, what] of FIELDS) {
    if (same(before[field], after[field])) continue
    out.push({
      id: field,
      kind: field === 'key' && along ? 'along' : 'field',
      where: { kind: 'field', field },
      what: field === 'key' && along ? 'Key, with all chords' : what,
      before: show(field, before),
      after: show(field, after),
      undo: (doc) =>
        field === 'meter' ? back(doc, (d) => setMeter(d, before.meter))
        : field === 'key' && along ? back(doc, (d) => setKey(d, before.key!, true))
        : { ...doc, [field]: before[field] },
    })
  }

  const olds = new Map(base.sections.map((s) => [s.id, s]))
  const news = new Map(after.sections.map((s) => [s.id, s]))
  const [oldWords, newWords] = [wordsBySection(base), wordsBySection(after)]

  const order = (doc: SongDoc) => doc.sections.map((s) => s.id).filter((id) => olds.has(id) && news.has(id))
  const moved = movedIn(order(before), order(after))
  if (moved.length) {
    out.push({
      id: 'order',
      kind: 'order',
      moved,
      where: { kind: 'section', section: moved[0]! },
      what: moved.map(labelOf).join(', '),
      before: '',
      after: 'moved',
      undo: (doc) => {
        const want = order(before)
        return want.reduce((next, id) => {
          const places = next.sections.flatMap((s, i) => (want.includes(s.id) ? [i] : []))
          return moveSection(next, id, places[want.indexOf(id)]!)
        }, doc)
      },
    })
  }

  for (const section of after.sections) {
    const { id } = section
    const old = olds.get(id)
    const where = { kind: 'section', section: id } as const
    if (!old) {
      out.push({ id: `${id} new`, kind: 'new', where, what: labelOf(id), before: '', after: 'new', undo: (doc) => removeSection(doc, id) })
      continue
    }
    const put = (patch: Partial<typeof old>) => (doc: SongDoc) => ({ ...doc, sections: doc.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)) })
    if (old.label !== section.label) out.push({ id: `${id} name`, kind: 'name', where, what: 'Name', before: old.label, after: section.label, undo: (doc) => renameSection(doc, id, old.label) })
    if (old.repeat !== section.repeat) out.push({ id: `${id} times`, kind: 'times', where, what: labelOf(id), before: `×${old.repeat}`, after: `×${section.repeat}`, undo: put({ repeat: old.repeat }) })
    if ((old.cue ?? '') !== (section.cue ?? '')) {
      out.push({
        id: `${id} cue`, kind: 'cue', where, what: `${labelOf(id)}, how to play it`, before: old.cue ?? '', after: section.cue ?? '',
        undo: (doc) => ({ ...doc, sections: doc.sections.map(({ cue: _cue, ...s }) => (s.id !== id ? { ...s, ...(_cue === undefined ? {} : { cue: _cue }) } : { ...s, ...(old.cue ? { cue: old.cue } : {}) })) }),
      })
    }

    // Whatever had to be written out because of this one can be a `%` again.
    const bars = (doc: SongDoc): SongDoc => ({
      ...doc,
      sections: doc.sections.map((s) => {
        if (s.id !== id) return s
        const again = new Map(rewritten(old.bars, s.bars).flatMap(([a, b]) => (old.bars[a]!.simile ? [[b, old.bars[a]!]] : [])))
        return { ...s, bars: s.bars.map((bar, n) => again.get(n) ?? bar) }
      }),
    })
    /** A `%` that comes back behind another bar than before is written out. */
    const was = (a: number, now: ChartBar[], at: number): ChartBar => {
      const before = at > 0 && a > 0 && same(resolved(now, at - 1), resolved(old.bars, a - 1))
      return before ? old.bars[a]! : meant(old.bars)[a]!
    }
    const swap = (a: number, b: number) => (doc: SongDoc) =>
      bars({ ...doc, sections: doc.sections.map((s) => (s.id === id ? { ...s, bars: s.bars.map((bar, n) => (n === b ? was(a, s.bars, b) : bar)) } : s)) })
    for (const [a, b] of rewritten(old.bars, section.bars)) {
      out.push({
        id: `${id} bar ${b}`, kind: 'bar', where: { kind: 'bar', section: id, bar: b }, what: `${labelOf(id)}, bar ${b + 1}`,
        was: symbolsOf(old.bars, a), is: symbolsOf(section.bars, b), place: b,
        before: barText(old.bars, a, base.meter), after: barText(section.bars, b, after.meter), undo: swap(a, b),
      })
    }
    for (const run of barRuns(old.bars, section.bars)) {
      for (let i = 0; i < Math.max(run.gone, run.come); i++) {
        const [a, b] = [run.a + i, run.b + i]
        const what = `${labelOf(id)}, bar ${(i < run.come ? b : a) + 1}`
        const chords = { was: i < run.gone ? symbolsOf(old.bars, a) : null, is: i < run.come ? symbolsOf(section.bars, b) : null }
        const text = { ...chords, before: i < run.gone ? barText(old.bars, a, base.meter) : '', after: i < run.come ? barText(section.bars, b, after.meter) : 'taken out' }
        if (i < run.come && i < run.gone) {
          out.push({
            id: `${id} bar ${b}`, kind: 'bar', where: { kind: 'bar', section: id, bar: b }, what, ...text, place: b,
            undo: swap(a, b),
          })
        } else if (i < run.come) {
          out.push({ id: `${id} bar ${b}`, kind: 'bar', where: { kind: 'bar', section: id, bar: b }, what, ...text, before: 'new', place: b, undo: (doc) => bars(deleteBars(doc, { section: id, from: b, to: b })) })
        } else {
          const to = run.b + run.come
          out.push({
            id: `${id} gone ${a}`, kind: 'bar', where, what, ...text, gap: to, place: a,
            undo: (doc) => {
              const next = bars(insertBars(doc, id, to, [was(a, doc.sections.find((s) => s.id === id)?.bars ?? [], to)]))
              // Its notes went with it.
              const cues = base.cues.filter((cue) => cue.at === id && cue.bar === a)
              return { ...next, cues: cues.reduce((all, cue) => putBack(all, base.cues, cue, to), next.cues) }
            },
          })
        }
      }
    }

    const [a, b] = [sungLines(oldWords.get(id) ?? ''), sungLines(newWords.get(id) ?? '')]
    for (const run of runs(a, b)) {
      for (let i = 0; i < Math.max(run.gone, run.come); i++) {
        const [before, after] = [i < run.gone ? a[run.a + i]! : null, i < run.come ? b[run.b + i]! : null]
        const line = run.b + Math.min(i, run.come)
        out.push({
          id: `${id} line ${run.a + i} ${run.b + i}`,
          kind: 'line',
          was: before === null ? null : [before],
          is: after === null ? null : [after],
          ...(after === null ? { gap: line, place: run.a + i } : { place: line }),
          where: after === null ? where : { kind: 'line', section: id, line },
          what: `Words of ${labelOf(id)}`,
          before: before ?? '',
          after: after ?? 'taken out',
          undo: (doc) => setWords(doc, id, withLine(wordsBySection(doc).get(id) ?? '', line, after === null ? 0 : 1, before)),
        })
      }
    }
    // Words that changed bring their beats with them.
    if (same(a, b) && old.bars.length === section.bars.length && !same(base.timing[id] ?? [], after.timing[id] ?? [])) {
      out.push({
        id: `${id} timing`, kind: 'timing', where, what: `Words of ${labelOf(id)}`, before: '', after: 'begin on other beats',
        lines: b.flatMap((_, i) => (same(base.timing[id]?.[i], after.timing[id]?.[i]) ? [] : [i])),
        undo: (doc) => {
          const { [id]: _now, ...timing } = doc.timing
          return { ...doc, timing: base.timing[id] ? { ...timing, [id]: base.timing[id] } : timing }
        },
      })
    }
  }

  for (const [i, section] of base.sections.entries()) {
    if (news.has(section.id)) continue
    out.push({
      id: `${section.id} gone`,
      kind: 'gone',
      // Those before it can be gone as well.
      where: { kind: 'gone', section: section.id, behind: base.sections.slice(0, i).findLast((s) => news.has(s.id))?.id ?? null },
      what: section.label,
      before: '',
      after: 'taken out',
      undo: (doc) => {
        const at = base.sections[i - 1] ? doc.sections.findIndex((s) => s.id === base.sections[i - 1]!.id) + 1 : 0
        const next: SongDoc = {
          ...doc,
          sections: [...doc.sections.slice(0, at), section, ...doc.sections.slice(at)],
          cues: base.cues.filter((cue) => cue.at === section.id).reduce((cues, cue) => putBack(cues, base.cues, cue), doc.cues),
        }
        const words = setWords(next, section.id, oldWords.get(section.id) ?? '')
        return base.timing[section.id] ? { ...words, timing: { ...words.timing, [section.id]: base.timing[section.id]! } } : words
      },
    })
  }

  out.push(...notes(base, after, labelOf))
  // Something that none of these say. It must not be impossible to save, or to take back.
  return out.length ? out : [{ id: 'rest', kind: 'rest', where: { kind: 'field', field: 'lyrics' }, what: 'Words', before: '', after: 'changed', undo: () => before }]
}

/** Lines that are sung, counted without the empty ones between them. */
function withLine(words: string, line: number, take: number, put: string | null): string {
  const lines = words.split('\n')
  const sung = lines.flatMap((text, i) => (text.trim() ? [i] : []))
  lines.splice(sung[line] ?? lines.length, take, ...(put === null ? [] : [put]))
  return lines.join('\n')
}

/** A note goes back behind the one that it came after. */
function putBack(cues: SongDoc['cues'], old: SongDoc['cues'], cue: SongDoc['cues'][number], bar = cue.bar): SongDoc['cues'] {
  const put = bar === undefined ? cue : { ...cue, bar }
  const like = (a: typeof cue) => (b: typeof cue) => a.at === b.at && a.text === b.text
  for (let i = old.indexOf(cue) - 1; i >= 0; i--) {
    const at = cues.findIndex(like(old[i]!))
    if (at >= 0) return [...cues.slice(0, at + 1), put, ...cues.slice(at + 1)]
  }
  return [put, ...cues]
}

function notes(base: SongDoc, after: SongDoc, labelOf: (id: string | undefined) => string): Change[] {
  // A note that only went along with its bar, or that went with its section, is no change of its own.
  const places = new Map(
    after.sections.map((s) => [s.id, new Map(runsToPlaces(base.sections.find((b) => b.id === s.id)?.bars ?? [], s.bars))]),
  )
  const old = base.cues.flatMap((cue) => {
    if (!cue.at) return [cue]
    const bars = places.get(cue.at)
    if (!bars) return []
    if (cue.bar === undefined) return [cue]
    const bar = bars.get(cue.bar)
    return bar === undefined ? [] : [{ ...cue, bar }]
  })
  const known = new Set(base.sections.map((s) => s.id))
  const now = after.cues.map((cue, index) => ({ cue, index })).filter(({ cue }) => !cue.at || known.has(cue.at))
  const out: Change[] = []
  for (const run of runs(old, now.map(({ cue }) => cue))) {
    for (let i = 0; i < Math.max(run.gone, run.come); i++) {
      const was = i < run.gone ? old[run.a + i]! : null
      const is = i < run.come ? now[run.b + i]! : null
      const { at, bar } = (is?.cue ?? was)!
      const index = is?.index ?? after.cues.length
      out.push({
        id: `note ${run.a + i} ${run.b + i}`,
        kind: 'note',
        was: was && [was.text],
        is: is && [is.cue.text],
        where: is ? { kind: 'note', cue: index, section: at, bar } : at ? { kind: 'section', section: at } : { kind: 'field', field: 'cues' },
        what: at ? `Note on ${labelOf(at)}${bar === undefined ? '' : `, bar ${bar + 1}`}` : 'Note for the song',
        before: was?.text ?? '',
        after: is?.cue.text ?? 'taken out',
        undo: (doc) =>
          is && was ? { ...doc, cues: doc.cues.map((cue, n) => (n === index ? was : cue)) } : is ? setNote(doc, {}, '', index) : { ...doc, cues: putBack(doc.cues, old, was!) },
      })
    }
  }
  return out
}

/** Which bar went where. One that was only changed is still the same bar. */
function runsToPlaces(a: ChartBar[], b: ChartBar[]): Array<[number, number]> {
  return [...stayed(a, b), ...barRuns(a, b).flatMap((run) => Array.from({ length: Math.min(run.gone, run.come) }, (_, i): [number, number] => [run.a + i, run.b + i]))]
}

/* ---------------------------------------------------------------- on the page -- */

export interface SectionMarks {
  /** What it is called, or where it stands. */
  heading: boolean
  times: boolean
  cue: boolean
  /** Which of the chords in each bar. */
  bars: Map<number, readonly boolean[]>
  lines: Set<number>
  /** Notes, by their place in the list. */
  cues: Set<number>
  /** Something was taken out before this bar, before this line, or from the notes. */
  gaps: { bars: Set<number>; lines: Set<number>; cues: boolean }
}

export interface Marks {
  /** What each value was. */
  was: Partial<Record<keyof SongDoc, string>>
  sections: Map<string, SectionMarks>
  /** Notes for the whole song. */
  cues: Set<number>
  /** Sections that are not there any more, and which one they came after. */
  gone: Array<{ id: string; label: string; after: string | null }>
}

/** Where all of that is on the page. `after` is the song that it is found in. */
export function marksOf(changes: Change[], after: SongDoc): Marks {
  const marks: Marks = { was: {}, sections: new Map(), cues: new Set(), gone: [] }
  const of = (id: string) => {
    if (!marks.sections.has(id)) marks.sections.set(id, { heading: false, times: false, cue: false, bars: new Map(), lines: new Set(), cues: new Set(), gaps: { bars: new Set(), lines: new Set(), cues: false } })
    return marks.sections.get(id)!
  }
  /** Every bar where a chord is written. An empty one is not another one in another key. */
  const allBars = (section: SongDoc['sections'][number], where = (_symbols: string[]) => true) => {
    section.bars.forEach((_, i) => {
      const symbols = symbolsOf(section.bars, i)
      if (where(symbols)) of(section.id).bars.set(i, symbols.map(() => true))
    })
  }
  const words = wordsBySection(after)
  for (const { kind, where, what, before, gap, moved, lines, was, is } of changes) {
    if (where.kind === 'field') marks.was[where.field] = before || 'nothing'
    if (where.kind === 'bar') {
      // `F G` that became `F Am`: only the second one is another. The same ones on other beats are all somewhere else.
      const other = (is ?? []).map((symbol, i) => was?.length !== is?.length || symbol !== was?.[i])
      of(where.section).bars.set(where.bar, other.some(Boolean) ? other : other.map(() => true))
    }
    if (where.kind === 'line') of(where.section).lines.add(where.line)
    if (where.kind === 'note') (where.section ? of(where.section) : marks).cues.add(where.cue)
    if (kind === 'along') for (const section of after.sections) allBars(section, (symbols) => symbols.some((symbol) => /^[A-G]/.test(symbol)))
    if (kind === 'order') for (const section of moved!) of(section).heading = true
    if (where.kind === 'gone') marks.gone.push({ id: where.section, label: what, after: where.behind })
    if (where.kind !== 'section') continue
    const section = of(where.section)
    if (kind === 'name' || kind === 'new') section.heading = true
    if (kind === 'times') section.times = true
    if (kind === 'cue') section.cue = true
    if (kind === 'bar') section.gaps.bars.add(gap!)
    if (kind === 'line') section.gaps.lines.add(gap!)
    if (kind === 'note') section.gaps.cues = true
    for (const line of lines ?? []) section.lines.add(line)
    if (kind === 'new') {
      allBars(after.sections.find((s) => s.id === where.section)!)
      sungLines(words.get(where.section) ?? '').forEach((_, i) => section.lines.add(i))
    }
  }
  return marks
}
