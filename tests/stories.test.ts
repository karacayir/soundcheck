import { describe, expect, it } from 'vitest'
import { loadContent } from '../build/load-content.ts'
import { chartFromSong } from '@/features/music/chart-doc'
import type { SongRow } from '@/content/from-database'
import { TURNS, WRITTEN } from '@/features/landing/requests'
import { changesOf } from '@/features/song/changes'
import {
  addSection, clearBars, deleteBars, docFromRow, duplicateSection, insertBars, moveChord, moveSection, readBars, removeSection, setChord, setKey, setNote,
  setRepeat, setWords, toggleSame, transposeDoc, wordsOfSection, type SongDoc,
} from '@/features/song/doc'
import { same } from '@/features/song/merge'
import { sentence, stepsUp, storiesOf, without } from '@/features/song/stories'

const bars = (typed: string) => {
  const read = readBars(typed, '4/4')
  if ('problem' in read) throw new Error(read.problem)
  return read.bars
}
const stories = (after: SongDoc, before = WRITTEN) => storiesOf(changesOf(before, after), after)
const told = (after: SongDoc, before = WRITTEN) =>
  stories(after, before).map((story) => `${sentence(story)}${story.from || story.to ? ` (${[story.from, story.to].filter(Boolean).join(' → ')})` : ''}`)
const words = (doc: SongDoc, id: string, how: (lines: string[]) => string[]) => setWords(doc, id, how(wordsOfSection(doc, id).split('\n')).join('\n'))

describe('what was changed, as somebody in a band would say it', () => {
  it('is one thing, however many bars it is', () => {
    expect(told(TURNS[0]!.steps.at(-1)!)).toEqual(['Last chorus and outro: up a half step (Gm7 → A♭m7)'])
    expect(told(setKey(WRITTEN, 'Em', true))).toEqual(['The whole song: up a whole step (Dm → Em)'])
    // Every second bar of a part is no part that went up.
    const some = TURNS[0]!.steps[2]!
    expect(told(some)[0]).toMatch(/^Last chorus, bars 1–3: other chords/)
  })

  it('says what became of a single bar, and where', () => {
    expect(told(setChord(WRITTEN, 'verse-1', 2, 0, 'F/A'))).toEqual(['Verse 1, bar 3: another chord (F → F/A)'])
    expect(told(clearBars(WRITTEN, { section: 'verse-1', from: 2, to: 2 }))).toEqual(['Verse 1, bar 3: empty now (F → empty)'])
    const [first] = WRITTEN.sections[0]!.bars[0]!.chords
    const later = moveChord(WRITTEN, { section: 'intro', bar: 0, beat: 0 }, { section: 'intro', bar: 0, beat: 2 }, false)
    expect(told(later)).toEqual([`Intro, bar 1: on another beat (${first!.symbol} → ${first!.symbol} on 3)`])
  })

  it('keeps what came, what went and what is another one apart', () => {
    expect(told(insertBars(WRITTEN, 'bridge', 8, bars('| A7sus4 | A7 |')))).toEqual(['Bridge: 2 bars added (A7sus4  A7)'])
    expect(told(deleteBars(WRITTEN, { section: 'bridge', from: 4, to: 5 }))[0]).toMatch(/^Bridge: 2 bars taken out \(.+\)$/)
    expect(told(removeSection(WRITTEN, 'verse-2'))).toEqual(['Verse 2: taken out'])
    expect(told(moveSection(WRITTEN, 'bridge', 4))).toEqual(['Bridge: now after Verse 2'])
    expect(told(moveSection(WRITTEN, 'bridge', 0))).toEqual(['Bridge: now at the beginning'])
    expect(told(addSection(WRITTEN, 'Solo', 'chorus-2').doc)[0]).toMatch(/^Solo: new/)
  })

  it('tells numbers, words and notes', () => {
    expect(told({ ...setRepeat(WRITTEN, 'intro', 2), tempo: 104 })).toEqual(['Tempo: slower (112 → 104)', 'Intro: played twice (×1 → ×2)'])
    expect(told({ ...WRITTEN, title: 'Another Song', notes: 'Loud' })).toEqual([`Title: changed (${WRITTEN.title} → Another Song)`, 'Notes: new (Loud)'])
    expect(told(words(WRITTEN, 'verse-2', (lines) => [...lines, 'And nobody is going home']))).toEqual(['Verse 2: a new line (And nobody is going home)'])
    expect(told(words(WRITTEN, 'verse-2', ([, ...lines]) => lines))[0]).toMatch(/^Verse 2: a line taken out/)
    expect(told(setNote(WRITTEN, { at: 'chorus-1', bar: 7 }, 'Everybody stops'))).toEqual(['Chorus, bar 8: a note (Everybody stops)'])
  })

  it('goes from the top of the page to the bottom', () => {
    const all = [
      (doc: SongDoc) => setNote(doc, { at: 'outro' }, 'Slow down'),
      (doc: SongDoc) => removeSection(doc, 'verse-2'),
      (doc: SongDoc) => setChord(doc, 'verse-1', 0, 0, 'Bb'),
      (doc: SongDoc) => setRepeat(doc, 'intro', 2),
      (doc: SongDoc) => ({ ...doc, tempo: 100 }),
    ].reduce((doc, how) => how(doc), WRITTEN)
    expect(stories(all).map((story) => story.title)).toEqual(['Tempo', 'Intro', 'Verse 1, bar 1', 'Verse 2', 'Outro'])
  })

  it('goes the short way', () => {
    expect([stepsUp('C', 'D'), stepsUp('C', 'Bb'), stepsUp('Gm7', 'Abm7'), stepsUp('N.C.', 'C')]).toEqual([2, -2, 1, 0])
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
    const how: Array<() => SongDoc> = [
      () => setChord(next, id, bar, roll(4), ['Dm', 'G7', 'Bb', 'F#m'][roll(4)]!),
      () => insertBars(next, id, bar, bars('| Em | C |')),
      () => (section.bars.length > 2 ? deleteBars(next, { section: id, from: bar, to: Math.min(section.bars.length - 1, bar + roll(2)) }) : next),
      () => moveSection(next, id, roll(next.sections.length)),
      () => (next.sections.length > 2 ? removeSection(next, id) : next),
      () => addSection(next, ['Bridge', 'Verse', 'Solo'][roll(3)]!, id).doc,
      () => duplicateSection(next, id).doc,
      () => setRepeat(next, id, 1 + roll(3)),
      () => toggleSame(next, { section: id, from: bar, to: bar }),
      () => setNote(next, { at: id, bar }, `note ${roll(99)}`),
      () => setWords(next, id, `${roll(2) ? wordsOfSection(next, id) : 'first'}\nline ${roll(999)}`),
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

// A test for each song: a machine with a lot to do needs its time for all of them together.
describe.each(songs.map((song, i) => ({ title: song.title, song, i })))('whatever somebody does to $title', ({ song, i }) => {
  it('no change is left out, and none is told twice', () => {
    for (let n = 0; n < 16; n++) {
      const after = scribble(song, dice(i * 100 + n), 1 + (n % 6))
      const changes = changesOf(song, after)
      const stories = storiesOf(changes, after)
      expect(stories.flatMap((story) => story.changes.map((change) => change.id)).sort(), `${n}`).toEqual(changes.map((change) => change.id).sort())
      expect(new Set(stories.map((story) => story.id)).size, `${n}`).toBe(stories.length)
    }
  })

  it('taking back one story leaves the others, and the last one ends where it began', () => {
    for (let n = 0; n < 16; n++) {
      let now = scribble(song, dice(i * 100 + n), 1 + (n % 6))
      const done: string[] = []
      // In a row of nothing but % it is anybody's guess which one was taken out, so it may take a step more.
      let steps = stories(now, song).length * 2
      for (let left = stories(now, song); left.length && steps > 0; left = stories(now, song), steps--) {
        const story = left[(n + steps) % left.length]!
        done.push(sentence(story))
        now = without(now, story)
      }
      expect(told(now, song), `${n}\n${done.join('\n')}`).toEqual([])
      expect(same(now, song)).toBe(true)
    }
  })
})
