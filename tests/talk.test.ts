import { describe, expect, it } from 'vitest'
import { barsFromString } from '../src/features/music/chart-doc'
import { wordsOfSection, type SongDoc } from '../src/features/song/doc'
import { canDo, carryOut } from '../src/features/talk/do'
import { barsOf, sheetOf } from '../src/features/talk/sheet'
import { TOOLS } from '../src/features/talk/tools'

const part = (id: string, label: string, chords: string, repeat = 1) => ({ id, label, repeat, bars: barsFromString(chords, '4/4') })
const LAMP = ['The lamp is blue tonight', 'The street is full of rain', 'I leave it on for you', 'And wait for you again']
const SONG: SongDoc = {
  title: 'Blue Lamp', artist: 'Nobody', key: 'Am', meter: '4/4', tempo: 100, feel: 'straight', style: 'pop', countIn: 1, seconds: 180, notes: '', transitionIn: '', transitionOut: '',
  sections: [part('intro', 'Intro', 'Am | F'), part('verse-1', 'Verse 1', 'Am | F | C | G'), part('chorus', 'Chorus', 'F | G', 2), part('verse-2', 'Verse 2', 'Am | F | C | G'), part('chorus-2', 'Chorus', 'F | G', 2)],
  cues: [{ at: 'verse-1', bar: 1, text: 'guitar comes in' }],
  timing: { 'verse-1': [0, 4, 8, 12] },
  lyrics: `[Verse 1]\n${LAMP.join('\n')}\n\n[Chorus]\nBlue lamp burning\n\n[Verse 2]\nThe kettle sings along\n\n[Chorus]\nBlue lamp turning`,
}
const doing = (name: string, args: object, doc = SONG) => {
  const done = carryOut(doc, { name, arguments: args as Record<string, unknown> })
  if ('problem' in done) throw new Error(done.problem)
  return done.doc
}
const failing = (name: string, args: object) => {
  const done = carryOut(SONG, { name, arguments: args as Record<string, unknown> })
  return 'problem' in done ? done.problem : null
}
const order = (doc: SongDoc) => doc.sections.map((s) => s.id).join(' ')

describe('what the chat can do', () => {
  it('has a function for everything that the model is told about', () => {
    // The app itself does these: they need the page, or the server.
    const elsewhere = ['undo', 'listen', 'look_up']
    for (const { name } of TOOLS) expect(canDo(name) || elsewhere.includes(name), name).toBe(true)
  })
  it('takes sections out, puts them in and moves them, with their words', () => {
    const without = doing('remove_sections', { sections: ['intro', 'verse-2'] })
    expect(order(without)).toBe('verse-1 chorus chorus-2')
    expect(wordsOfSection(without, 'chorus-2')).toBe('Blue lamp turning')
    const added = doing('add_section', { label: 'Drum break', after: 'verse-2', chords: '| Am | % |', note: 'only drums', repeat: 4 })
    expect(added.sections[4]).toMatchObject({ label: 'Drum break', repeat: 4, cue: 'only drums' })
    expect(wordsOfSection(added, 'chorus-2')).toBe('Blue lamp turning')
    expect(order(doing('add_section', { label: 'Count', after: 'start' }))).toMatch(/^count intro/)
    expect(order(doing('move_section', { section: 'chorus-2', after: 'start' }))).toBe('chorus-2 intro verse-1 chorus verse-2')
    expect(order(doing('move_section', { section: 'intro', after: 'chorus' }))).toBe('verse-1 chorus intro verse-2 chorus-2')
    const copied = doing('copy_section', { section: 'verse-1', after: 'chorus-2', label: 'Verse 3' })
    expect(copied.sections.at(-1)!.label).toBe('Verse 3')
    expect(wordsOfSection(copied, copied.sections.at(-1)!.id)).toBe(LAMP.join('\n'))
  })
  it('makes two sections of one and one of two, and every line stays over its bar', () => {
    const split = doing('split_section', { section: 'verse-1', bar: 3, label: 'Pre-chorus' })
    expect(split.sections.map((s) => `${s.label} ${s.bars.length}`).slice(1, 3)).toEqual(['Verse 1 2', 'Pre-chorus 2'])
    const second = split.sections[2]!.id
    expect([wordsOfSection(split, 'verse-1'), wordsOfSection(split, second)]).toEqual([LAMP.slice(0, 2).join('\n'), LAMP.slice(2).join('\n')])
    expect([split.timing['verse-1'], split.timing[second]]).toEqual([[0, 4], [0, 4]])
    const again = doing('join_sections', { sections: ['verse-1', second], label: 'Verse 1' }, split)
    expect(barsOf(again, 'verse-1')).toBe('| Am | F | C | G |')
    expect(wordsOfSection(again, 'verse-1')).toBe(LAMP.join('\n'))
    expect(again.timing['verse-1']).toEqual([0, 4, 8, 12])
    expect(again.cues).toEqual(SONG.cues)
  })
  it('writes bars, also fewer or more than there were', () => {
    const bars = (args: object) => barsOf(doing('change_bars', { section: 'verse-1', ...args }), 'verse-1')
    expect(bars({ from: 4, to: 4, chords: '| E7 |' })).toBe('| Am | F | C | E7 |')
    expect(bars({ from: 2, to: 3, chords: '| Dm |' })).toBe('| Am | Dm | G |')
    expect(bars({ from: 2, to: 2, chords: '| Dm | Dm/C | F |' })).toBe('| Am | Dm | Dm/C | F | C | G |')
    expect(bars({ from: 1, to: 2, chords: '' })).toBe('| C | G |')
    expect(barsOf(doing('insert_bars', { section: 'intro', before: 3, chords: 'E7' }), 'intro')).toBe('| Am | F | E7 |')
    const whole = doing('change_section', { section: 'verse-1', chords: '| Am . . G | % | F |', label: 'Opening' })
    // Where a chord comes in between beats, it is written so that it can be read back.
    expect(barsOf(whole, 'verse-1')).toBe('| Am . . G | Am . . G | F |')
    expect(whole.sections[1]!.label).toBe('Opening')
  })
  it('moves the key of all of it, or of one chorus', () => {
    expect(doing('transpose', { to_key: 'Gm' })).toMatchObject({ key: 'Gm' })
    expect(barsOf(doing('transpose', { to_key: 'Gm' }), 'intro')).toBe('| Gm | Eb |')
    const last = doing('transpose', { semitones: 1, sections: ['chorus-2'] })
    expect([last.key, barsOf(last, 'chorus'), barsOf(last, 'chorus-2')]).toEqual(['Am', '| F | G |', '| Gb | Ab |'])
    expect(barsOf(doing('replace_chord', { from: 'F', to: 'Fmaj7', sections: ['verse-1'] }), 'chorus')).toBe('| F | G |')
  })
  it('says what is wrong instead of doing half of it', () => {
    expect(failing('remove_sections', { sections: ['intro', 'bridge'] })).toContain('There are: intro, verse-1')
    // "Chorus" could be either of them.
    expect(failing('change_section', { section: 'Chorus', label: 'x' })).toContain('no section')
    expect(failing('change_bars', { section: 'intro', from: 2, to: 5, chords: 'Am' })).toContain('bars 1 to 2')
    expect(failing('change_section', { section: 'intro', chords: '| Am | hello |' })).toBe('"hello" is no chord.')
    expect(failing('set_song', { tempo: 900 })).toContain('tempo')
    expect(failing('replace_chord', { from: 'B7', to: 'E7' })).toBe('B7 is not played there.')
    expect(failing('join_sections', { sections: ['intro', 'chorus'] })).toContain('follow each other')
  })
  it('shows the model everything that it can change', () => {
    const sheet = sheetOf(SONG, { version: 'Live at the harbour', starts: { intro: 0, 'verse-1': 65 }, unheard: { intro: 'guess' } })
    for (const piece of ['"Blue Lamp", Nobody, Live at the harbour', 'key Am, tempo 100, 4/4', '[intro] Intro, 2 bars, at 0:00, chords a guess', '[chorus] Chorus, 2 bars, played 2 times', '[verse-1] Verse 1, 4 bars, at 1:05', 'note on bar 2: guitar comes in', 'bar 2: The street is full of rain'])
      expect(sheet).toContain(piece)
  })
})
