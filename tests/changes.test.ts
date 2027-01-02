import { describe, expect, it } from 'vitest'
import { loadContent } from '../build/load-content.ts'
import { chartFromSong } from '@/features/music/chart-doc'
import type { SongRow } from '@/content/from-database'
import { changesOf, marksOf, respell } from '@/features/song/changes'
import {
  addSection, deleteBars, docFromRow, duplicateSection, insertBars, moveSection, placeLine, readBars, removeSection, renameSection, setChord,
  setKey, setMeter, setNote, setRepeat, setWords, transposeDoc, wordsOfSection, type SongDoc,
} from '@/features/song/doc'
import { align, mergeDocs, runs, same } from '@/features/song/merge'

const bars = (typed: string) => {
  const read = readBars(typed, '4/4')
  if ('problem' in read) throw new Error(read.problem)
  return read.bars
}
const doc: SongDoc = {
  title: 'Grey Boats', artist: '', key: 'Am', meter: '4/4', tempo: 100, feel: 'straight', style: 'pop', countIn: 1, seconds: 200,
  notes: '', transitionIn: '', transitionOut: '',
  sections: [
    { id: 'intro', label: 'Intro', repeat: 1, bars: bars('| Am | G |') },
    { id: 'verse', label: 'Verse', repeat: 2, bars: bars('| Am | F | C | E/Ab |') },
    { id: 'chorus', label: 'Chorus', repeat: 1, bars: bars('| F | G | Am | % |') },
  ],
  cues: [{ at: 'verse', bar: 2, text: 'Hold' }],
  timing: {},
  lyrics: '[Verse]\ngrey boats wait\nnobody rows them home\n\n[Chorus]\nrow away',
}
const said = (after: SongDoc, before = doc) => changesOf(before, after).map((c) => `${c.what}: ${c.before} → ${c.after}`)

describe('lists', () => {
  it('finds what they have in common, and what became of the rest', () => {
    expect(align(['a', 'b', 'c'], ['x', 'b', 'c', 'd'])).toEqual([[1, 1], [2, 2]])
    expect(runs(['a', 'b', 'c'], ['x', 'b', 'c', 'd'])).toEqual([{ a: 0, b: 0, gone: 1, come: 1 }, { a: 3, b: 3, gone: 0, come: 1 }])
    // The database gives fields back in its own order.
    expect(same({ a: 1, b: [2] }, { b: [2], a: 1 })).toBe(true)
  })
})

describe('what was changed', () => {
  it('says it the way somebody would', () => {
    expect(said(doc)).toEqual([])
    expect(said({ ...doc, tempo: 96, seconds: null })).toEqual(['Tempo: 100 → 96', 'Length: 3:20 → '])
    expect(said(setChord(doc, 'verse', 1, 0, 'Dm'))).toEqual(['Verse, bar 2: F → Dm'])
    // Now it is the same as the bar next to it, and still only this one changed.
    expect(said(setChord(doc, 'chorus', 0, 0, 'G'))).toEqual(['Chorus, bar 1: F → G'])
    expect(said(setChord(doc, 'verse', 1, 3, 'G'))).toEqual(['Verse, bar 2: F → F, G on 4'])
    expect(said(setRepeat(doc, 'verse', 3))).toEqual(['Verse: ×2 → ×3'])
    expect(said(moveSection(doc, 'chorus', 0))).toEqual(['Chorus:  → moved'])
    expect(said(addSection(doc, 'Bridge', 'verse').doc)).toEqual(['Bridge:  → new'])
    expect(said(removeSection(doc, 'intro'))).toEqual(['Intro:  → taken out'])
    expect(said(setWords(doc, 'verse', 'grey boats sleep\nnobody rows them home'))).toEqual(['Words of Verse: grey boats wait → grey boats sleep'])
    expect(said(placeLine(doc, 'chorus', 0, 2))).toEqual(['Words of Chorus:  → begin on other beats'])
    expect(said(setNote(doc, { at: 'intro' }, 'Quiet'))).toEqual(['Note on Intro:  → Quiet'])
  })

  it('calls another key one change, however many chords go along', () => {
    const higher = transposeDoc(doc, 2)
    expect(said(higher)).toEqual(['Key, with all chords: Am → Bm'])
    expect(said(setChord(higher, 'intro', 1, 0, 'D'))).toEqual(['Key, with all chords: Am → Bm', 'Intro, bar 2: A → D'])
    expect(said(setKey(doc, 'C', false))).toEqual(['Key: Am → C'])
    expect(said(setMeter(doc, '3/4'))).toEqual(['Time: 4/4 → 3/4'])
    // Up and down again is no change, although it would spell Ab another way.
    expect(respell(transposeDoc(higher, -2), doc)).toEqual(doc)
  })

  it('does not blame anybody for a note that moved along with its bar', () => {
    expect(said(insertBars(doc, 'verse', 0, bars('| D |')))).toEqual(['Verse, bar 1: new → D'])
    expect(said(deleteBars(doc, { section: 'verse', from: 2, to: 2 }))).toEqual(['Verse, bar 3: C → taken out'])
  })

  it('marks the places on the page', () => {
    const after = setNote(setChord({ ...doc, tempo: 96 }, 'verse', 1, 0, 'Dm'), { at: 'verse', bar: 0 }, 'Watch')
    const marked = (after: SongDoc) => marksOf(changesOf(doc, after), after)
    const marks = marked(setWords(after, 'chorus', 'row away\nrow home'))
    expect(marks.was).toEqual({ tempo: '100' })
    expect([...marks.sections.get('verse')!.bars]).toEqual([[1, [true]]])
    expect([...marks.sections.get('chorus')!.lines]).toEqual([1])
    expect([...marks.sections.get('verse')!.cues]).toEqual([1])

    // All that is in a new part is new, and in another key every bar that has a chord is another one.
    const more = addSection(doc, 'Chorus', 'verse')
    const added = marked(setWords(more.doc, more.id, 'one\ntwo')).sections.get(more.id)!
    expect([added.heading, added.bars.size, added.lines.size]).toEqual([true, 4, 2])
    // Of two chords only the other one.
    const two = setChord(doc, 'verse', 1, 2, 'G')
    expect([...marksOf(changesOf(two, setChord(two, 'verse', 1, 2, 'C')), setChord(two, 'verse', 1, 2, 'C')).sections.get('verse')!.bars]).toEqual([[1, [false, true]]])
    const higher = marked(setChord(transposeDoc(doc, 2), 'intro', 0, 0, 'N.C.'))
    expect([[...higher.sections.get('intro')!.bars.keys()], higher.sections.get('chorus')!.bars.size, higher.sections.get('intro')!.heading]).toEqual([[1, 0], 4, false])
  })

  it('remembers where something was taken out', () => {
    const marked = (after: SongDoc) => marksOf(changesOf(doc, after), after)
    const gaps = (after: SongDoc, id: string) => marked(after).sections.get(id)!.gaps
    expect([...gaps(deleteBars(doc, { section: 'verse', from: 1, to: 2 }), 'verse').bars]).toEqual([1])
    expect([...gaps(deleteBars(doc, { section: 'verse', from: 3, to: 3 }), 'verse').bars]).toEqual([3])
    expect([...gaps(setWords(doc, 'verse', 'nobody rows them home'), 'verse').lines]).toEqual([0])
    expect(marked(removeSection(doc, 'verse')).gone).toEqual([{ id: 'verse', label: 'Verse', after: 'intro' }])
    // Two next to each other, from the beginning.
    expect(marked(removeSection(removeSection(doc, 'intro'), 'verse')).gone.map(({ label, after }) => [label, after])).toEqual([['Intro', null], ['Verse', null]])
  })
})

/** The same numbers every time. */
function dice(seed: number) {
  return (sides: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    return Math.floor(((seed >>> 8) / 0x1000000) * sides)
  }
}
function scribble(start: SongDoc, roll: (sides: number) => number, steps: number): SongDoc {
  let next = start
  for (let i = 0; i < steps; i++) {
    const section = next.sections[roll(next.sections.length)]
    if (!section) return next
    const { id } = section
    const bar = roll(Math.max(1, section.bars.length))
    const words = wordsOfSection(next, id)
    const how: Array<() => SongDoc> = [
      () => setChord(next, id, bar, roll(4), ['Dm', 'G7', 'Bb', 'F#m'][roll(4)]!),
      () => insertBars(next, id, bar, bars('| Em |')),
      () => (section.bars.length > 1 ? deleteBars(next, { section: id, from: bar, to: bar }) : next),
      () => moveSection(next, id, roll(next.sections.length)),
      () => (next.sections.length > 2 ? removeSection(next, id) : next),
      () => addSection(next, ['Bridge', 'Verse', 'Solo'][roll(3)]!, id).doc,
      () => duplicateSection(next, id).doc,
      () => renameSection(next, id, `Part ${roll(50)}`),
      () => setRepeat(next, id, 1 + roll(3)),
      () => setNote(next, { at: id, bar }, `note ${roll(99)}`),
      () => setWords(next, id, `${words}\nline ${roll(999)}`),
      () => ({ ...next, tempo: 80 + roll(60) }),
      () => transposeDoc(next, 1 + roll(5)),
    ]
    next = how[roll(how.length)]!()
  }
  return next
}
const songs = Object.values(loadContent().songs).map((s) => docFromRow({
  title: s.title, artist: null, key: s.key ?? null, meter: s.meter, tempo: s.tempo ?? null, feel: s.feel, style: s.style, count_in: 1,
  duration_seconds: null, notes: null, transition_in: null, transition_out: null, chart: chartFromSong(s),
} as unknown as SongRow, s.structure.slice(0, 5).map((p, i) => `[${p.label}]\nfirst ${i}\nsecond ${i}`).join('\n\n')))

describe('whatever somebody does', () => {
  it('every difference is a change with a name of its own, and a single step can be taken back exactly', () => {
    for (const [i, song] of songs.entries()) {
      for (let n = 0; n < 16; n++) {
        const after = scribble(song, dice(i * 100 + n), 1 + (n % 5))
        const changes = changesOf(song, after)
        expect(changes.length > 0, `${song.title} ${n}`).toBe(!same(song, after))
        expect(new Set(changes.map((c) => c.id)).size, `${song.title} ${n}`).toBe(changes.length)
        const [only] = changes
        if (changes.length === 1) expect(said(only!.undo(after), song), `${song.title} ${n}: ${only!.what} ${only!.before} → ${only!.after}`).toEqual([])
      }
    }
  })

  it('taking back one after the other ends where it began', () => {
    for (const [i, song] of songs.entries()) {
      for (let n = 0; n < 12; n++) {
        let now = scribble(song, dice(i * 100 + n), 1 + (n % 5))
        // In a row of nothing but % it is anybody's guess which one was taken out, so it may take a step more.
        let steps = changesOf(song, now).length * 2
        const done: string[] = []
        for (let left = changesOf(song, now); left.length && steps > 0; left = changesOf(song, now), steps--) {
          const last = left.at(-1)!
          done.push(`${last.what}: ${last.before} → ${last.after}`)
          now = last.undo(now)
        }
        expect(said(now, song), `${song.title} ${n}\n${done.join('\n')}`).toEqual([])
        expect(same(now, song)).toBe(true)
      }
    }
  })
})

describe('two people at once', () => {
  it('keeps both when they were busy with different things, down to one bar and one line', () => {
    const mine = setWords(setChord(doc, 'verse', 1, 0, 'Dm'), 'verse', 'grey boats sleep\nnobody rows them home')
    const theirs = setWords({ ...setChord(doc, 'verse', 2, 0, 'Em'), tempo: 96 }, 'chorus', 'row home')
    const { doc: both, clash } = mergeDocs(doc, mine, theirs)
    expect(clash).toBe(false)
    expect(said(both)).toEqual(['Tempo: 100 → 96', 'Verse, bar 2: F → Dm', 'Verse, bar 3: C → Em', 'Words of Verse: grey boats wait → grey boats sleep', 'Words of Chorus: row away → row home'])
  })

  it('lets one move, add and take out sections while the other changes chords', () => {
    const mine = addSection(moveSection(doc, 'chorus', 0), 'Bridge', 'verse').doc
    const theirs = insertBars(setNote(doc, { at: 'verse' }, 'Quiet'), 'verse', 4, bars('| D |'))
    const { doc: both, clash } = mergeDocs(doc, mine, theirs)
    expect(clash).toBe(false)
    expect(both.sections.map((s) => `${s.label} ${s.bars.length}`)).toEqual(['Chorus 4', 'Intro 2', 'Verse 5', 'Bridge 4'])
    expect(both.cues).toHaveLength(2)
    expect(mergeDocs(doc, removeSection(doc, 'intro'), theirs).doc.sections.map((s) => s.id)).toEqual(['verse', 'chorus'])
  })

  it('asks about the same bar, and only about that one', () => {
    const mine = setChord(setChord(doc, 'verse', 1, 0, 'Dm'), 'intro', 0, 0, 'C')
    const theirs = { ...setChord(doc, 'verse', 1, 0, 'Bb'), tempo: 96 }
    const merged = mergeDocs(doc, mine, theirs)
    expect(merged.clash).toBe(true)
    expect(said(merged.doc, merged.theirs)).toEqual(['Verse, bar 2: Bb → Dm'])
    expect(said(merged.theirs)).toEqual(['Tempo: 100 → 96', 'Intro, bar 1: Am → C', 'Verse, bar 2: F → Bb'])
    // One took out what the other was working on.
    expect(mergeDocs(doc, removeSection(doc, 'verse'), theirs).clash).toBe(true)
    // Both had the same idea.
    expect(mergeDocs(doc, mine, mine)).toMatchObject({ clash: false, doc: mine })
  })

  it('changes nothing when the other did nothing', () => {
    for (const [i, song] of songs.entries()) {
      const after = scribble(song, dice(i), 4)
      expect(same(mergeDocs(song, after, song).doc, after), song.title).toBe(true)
      expect(same(mergeDocs(song, song, after).doc, after), song.title).toBe(true)
    }
  })
})
