import type { Song } from '@/content/types'
import { beatsPerBar } from '../music/chart'
import { sungLines } from '../music/words'
import { beatIn, resolved, wordsBySection, type SongDoc } from '../song/doc'

/** The song as the model reads it. Whatever can be changed is in it, with the names that the tools take. */

/** Bars as the model reads and writes them. Where the chords are not spread evenly, a dot holds on to the one before: `| Am . . C |`. */
export function barsOf(doc: SongDoc, id: string): string {
  const { bars } = doc.sections.find((s) => s.id === id)!
  const perBar = beatsPerBar(doc.meter)
  return `| ${bars
    .map((_, i) => {
      const chords = resolved(bars, i).map((chord) => ({ symbol: chord.symbol, beat: beatIn(chord.at, doc.meter) }))
      if (!chords.length) return '?'
      if (chords.every(({ beat }, k) => Math.abs(beat - (k * perBar) / chords.length) < 0.01)) return chords.map((chord) => chord.symbol).join(' ')
      const slots = perBar * (chords.some(({ beat }) => beat % 1) ? 2 : 1)
      return Array.from({ length: slots }, (_, slot) => chords.find(({ beat }) => Math.round((beat * slots) / perBar) === slot)?.symbol ?? '.').join(' ')
    })
    .join(' | ')} |`
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

export function sheetOf(doc: SongDoc, links: Song['links'] = {}): string {
  const words = wordsBySection(doc)
  const perBar = beatsPerBar(doc.meter)
  const facts = [
    `"${doc.title}"${doc.artist ? `, ${doc.artist}` : ''}${links.version ? `, ${links.version}` : ''}`,
    `key ${doc.key ?? 'unknown'}, tempo ${doc.tempo ?? 'unknown'}, ${doc.meter}, feel ${doc.feel}, groove ${doc.style}, count-in ${doc.countIn}${doc.seconds ? `, length ${clock(doc.seconds)}` : ''}`,
    ...(doc.notes ? [`notes: ${doc.notes}`] : []),
  ]
  const sections = doc.sections.map((s) => {
    const from = links.starts?.[s.id]
    const lines = sungLines(words.get(s.id) ?? '')
    const timing = doc.timing[s.id]
    const barOf = (i: number) => {
      const beat = timing?.length === lines.length ? timing[i] : null
      return beat === null || beat === undefined ? '' : `bar ${Math.max(1, Math.floor(beat / perBar + 0.26) + 1)}: `
    }
    return [
      `[${s.id}] ${s.label}, ${s.bars.length} bars${s.repeat > 1 ? `, played ${s.repeat} times` : ''}${from === undefined ? '' : `, at ${clock(from)}`}${links.unheard?.[s.id] ? `, chords ${links.unheard[s.id] === 'known' ? 'looked up, not heard' : 'a guess'}` : ''}`,
      `  chords: ${barsOf(doc, s.id)}`,
      ...(s.cue ? [`  note: ${s.cue}`] : []),
      ...doc.cues.filter((cue) => cue.at === s.id).map((cue) => `  note on bar ${(cue.bar ?? 0) + 1}: ${cue.text}`),
      ...(lines.length ? [`  words:\n${lines.map((line, i) => `    ${barOf(i)}${line}`).join('\n')}`] : []),
    ].join('\n')
  })
  return [...facts, '', ...(sections.length ? sections : ['There are no sections yet.'])].join('\n')
}
