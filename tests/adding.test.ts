import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { asKnown, asMeant, asOthers, asWritten } from '../src/features/adding/answers'
import { byLikeness, guessedFrom, isAnother, versionOf, videosOfRecord } from '../src/features/adding/choose'
import { compose, linesOf, partsFromWords, sheetOf, type Clip, type Evidence } from '../src/features/adding/compose'
import { gather, gatherRecording, type Gathered, type Helpers } from '../src/features/adding/gather'
import { heardUntil, readParts, readSoFar, readStyle } from '../src/features/adding/listening'
import { pulseOf } from '../src/features/adding/pulse'
import { fits, isRequest, rank, videoIn, withoutAsking } from '../src/features/adding/search'
import { openingOf } from '../src/features/talk/opening'
import { slugOf } from '../src/features/adding/slug'
import { barsLike, chordsIn, moved, shiftTo } from '../src/features/adding/known'
import type { HeardChords, HeardPart, Known, SongLines, Video, Words } from '../src/features/adding/types'
import { isUnchecked } from '../src/features/adding/unchecked'
import { wavOf } from '../src/features/adding/sound-file'

/* A song that nobody ever wrote: 120 beats a minute, so a bar takes two seconds. */
const VERSE = ['Paper kites above the harbour', 'Seven boats and none of them mine', 'Somebody painted the lighthouse', 'Yellow as a warning sign']
const CHORUS = ['Turn the lamp around', 'Turn it back again']
const VERSE_2 = ['Gulls are counting all the windows', 'Mondays taste of salt and tin', 'Somebody sold the lighthouse', 'Nobody has moved in']
const FORM: Array<[label: string, bars: number, lines: string[]]> = [
  ['Intro', 4, []], ['Verse 1', 8, VERSE], ['Chorus', 8, CHORUS], ['Verse 2', 8, VERSE_2], ['Chorus', 8, CHORUS], ['Outro', 4, []],
]
const BAR = 2
const SECONDS = 80
const mark = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`

/** The same song played at another speed, from another moment on. */
function played({ pace = 1, from = 0 } = {}): HeardPart[] {
  const lines = linesOf(WORDS)
  let at = from
  return FORM.map(([label, bars, sung]) => {
    const start = at
    at += bars * BAR * pace
    return { label, from: start, note: '', sung: sung.map((line, i) => ({ n: lines.indexOf(line) + 1, at: start + (i * bars * BAR * pace) / sung.length })) }
  })
}
const TIMED = FORM.reduce<{ at: number; out: string[] }>(({ at, out }, [, bars, sung]) => ({
  at: at + bars * BAR, out: [...out, ...sung.map((line, i) => `[${mark(at + (i * bars * BAR) / sung.length)}] ${line}`)],
}), { at: 0, out: [] }).out.join('\n')
const WORDS: Words = { text: [VERSE, CHORUS, VERSE_2, CHORUS].map((s) => s.join('\n')).join('\n\n'), timed: TIMED }

const LOOPS: Record<string, string[]> = { Verse: ['Am', 'F', 'C', 'G'], Chorus: ['F', 'G', 'Am', 'Am'] }
/** What a chord reader hears between two moments of the record. */
function chordsBetween(from: number, to: number, loops = LOOPS): HeardChords {
  const chords: HeardChords['chords'] = []
  let start = 0
  for (const [label, bars] of FORM) {
    for (let i = 0; i < bars; i++, start += BAR) {
      const loop = loops[label.replace(/ \d$/, '')]
      if (start + BAR <= from || start >= to) continue
      chords.push({ from: Math.max(start, from) - from, to: Math.min(start + BAR, to) - from, symbol: loop ? loop[i % loop.length]! : 'Am' })
    }
  }
  const times = (step: number) => Array.from({ length: Math.ceil(SECONDS / step) }, (_, i) => i * step).filter((t) => t >= from && t < to).map((t) => t - from)
  return { chords, beats: times(BAR / 4), downs: times(BAR), key: 'Am' }
}
function clip(from: number, to: number, loops = LOOPS): Clip {
  const sung = played().flatMap((p) => p.sung).filter(({ at }) => at >= from && at < to).map(({ n, at }) => ({ n, at: at - from }))
  return { heard: chordsBetween(from, to, loops), sung }
}
const evidence = (own: Partial<Evidence> = {}): Evidence => ({ seconds: SECONDS, words: WORDS, parts: played(), another: false, clips: [], bpm: 120, ...own })
const shape = (made: ReturnType<typeof compose>) => made!.chart.sections.map((s) => `${s.label} ${s.bars.length}`)
const FORM_SHAPE = FORM.map(([label, bars]) => `${label} ${bars}`)
const symbols = (made: ReturnType<typeof compose>, section: number) => made!.chart.sections[section]!.bars.map((bar) => bar.chords.map((c) => c.symbol).join(' '))

describe('what somebody types', () => {
  it('knows a video by any address it can have', () => {
    for (const address of ['https://www.youtube.com/watch?v=abcdefghij1', 'https://youtu.be/abcdefghij1?si=x&t=4', 'look: https://m.youtube.com/watch?app=desktop&v=abcdefghij1', 'youtube.com/shorts/abcdefghij1', 'https://www.youtube.com/live/abcdefghij1?feature=share', 'https://music.youtube.com/watch?v=abcdefghij1&list=RD'])
      expect(videoIn(address), address).toBe('abcdefghij1')
    for (const other of ['get lucky', 'https://example.com/watch?v=abcdefghij1', 'https://youtube.com/@somebody', 'youtu.be/short']) expect(videoIn(other), other).toBeNull()
  })
  it('tells a title from a wish', () => {
    expect(isRequest('get lucky')).toBe(false)
    expect(isRequest('get lucky daft punk')).toBe(false)
    expect(isRequest('live forever')).toBe(false)
    expect(isRequest('Add the Get Lucky from Grammy awards recording')).toBe(true)
    expect(isRequest('hysteria live at wembley')).toBe(true)
    expect(withoutAsking('please add the song Blue Lamp')).toBe('Blue Lamp')
    expect(withoutAsking('Blue Lamp ekle')).toBe('Blue Lamp')
    expect(withoutAsking('get lucky')).toBe('get lucky')
  })
  it('puts first what begins with what was typed, and every song once', () => {
    const song = (title: string, artist: string, art?: string) => ({ title, artist, seconds: 200, ...(art ? { art } : {}) })
    const found = rank('sop', [[song('Dopamine', 'Purple'), song('Sopa', 'Kum (Karaoke)'), song('Sopa (Remix)', 'Kum')], [song('Sopa', 'Kum', 'picture')]])
    expect(found[0]).toEqual(song('Sopa', 'Kum', 'picture'))
    expect(found.filter((s) => s.title === 'Sopa' && s.artist === 'Kum')).toHaveLength(1)
    expect(found.at(-1)!.title).toBe('Dopamine')
    expect(fits('lamp blu', { title: 'Blue Lamp', artist: '' })).toBe(true)
    expect(fits('tas', { title: 'Taş', artist: 'Birisi' })).toBe(true)
  })
  it('gives a song the address that the database would', () => {
    expect(slugOf('Öpücük (Şimdi)')).toBe('opucuk-simdi')
    expect(slugOf('???')).toBe('song')
  })
})

describe('choosing the video of a record', () => {
  const video = (title: string, seconds: number): Video => ({ id: title, title, channel: '', seconds, art: '' })
  it('takes the same song in the same length, and no live one', () => {
    const videos = [video('Nobody - Blue Lamp (Live at Home)', 201), video('Nobody - Other Song', 200), video('Nobody - Blue Lamp (Official Video)', 204), video('Blue Lamp', 200), video('Blue Lamp', 260)]
    expect(videosOfRecord(videos, { title: 'Blue Lamp', artist: 'Nobody', seconds: 200 }).map((v) => v.seconds)).toEqual([200, 204])
  })
  it('knows another performance by its words, its length, or who plays it', () => {
    expect(versionOf({ artist: 'Nobody', by: 'Nobody & Friends' })).toBe('')
    expect(versionOf({ artist: 'Nobody', by: 'Somebody & Nobody' })).toBe('the one by Somebody & Nobody')
    expect(versionOf({ artist: 'Nobody', by: 'Nobody', version: 'Live at the harbour' })).toBe('Live at the harbour')
    const song = { title: 'Blue Lamp', seconds: 200 }
    expect(isAnother(video('Nobody - Blue Lamp', 201), song, '')).toBe(false)
    expect(isAnother(video('Nobody - Blue Lamp', 201), song, 'the one by Somebody')).toBe(true)
    expect(isAnother(video('Nobody - Blue Lamp (live)', 201), song, '')).toBe(true)
    expect(isAnother(video('Nobody - Blue Lamp', 230), song, '')).toBe(true)
  })
})

describe('the name of a video, when nobody can be asked', () => {
  it('is mostly the artist and the title', () => {
    const named = (title: string, channel = 'NobodyVEVO') => Object.values(guessedFrom({ id: 'x', title, channel, seconds: 1, art: '' })).join(' by ')
    expect(named('Nobody - Blue Lamp (Official Music Video) [HD]')).toBe('Blue Lamp by Nobody')
    expect(named('Nobody & Friends – Blue Lamp | Live at the harbour')).toBe('Blue Lamp by Nobody & Friends')
    expect(named('Blue Lamp (Lyrics)')).toBe('Blue Lamp by Nobody')
    expect(named('Nobody - Blue Lamp, live at the harbour')).toBe('Blue Lamp by Nobody')
    expect(named('Nobody - Learning to Live')).toBe('Learning to Live by Nobody')
    expect(named('(Official Video)')).toBe('(Official Video) by Nobody')
  })
})

describe('choosing a certain performance', () => {
  const titles = ['Nobody - Blue Lamp Harbour Rehearsal', 'Nobody ft Somebody 2014 Harbour', 'Nobody - BLUE LAMP (live at the Harbour 2014)', 'Blue Lamp Harbour 2014 (STUDIO REMAKE)', 'Blue Lamp guitar cover']
  const videos = titles.map((title): Video => ({ id: title, title, channel: 'x', seconds: 300, art: '' }))
  const first = (version: string, typed: string) => byLikeness(videos, { title: 'Blue Lamp', artist: 'Nobody', by: 'Nobody', version }, typed).map((v) => titles.indexOf(v.title))
  it('takes the performance itself, not a rehearsal or a remake of it', () => {
    expect(first('Live at the Harbour 2014', 'blue lamp from the harbour')).toEqual([2, 1, 0, 3, 4])
  })
  it('takes one of those when that is what was asked for', () => {
    expect(first('Harbour rehearsal', 'blue lamp harbour rehearsal')[0]).toBe(0)
    expect(first('Guitar cover', 'blue lamp guitar cover')[0]).toBe(4)
  })
})

/** The song as somebody else wrote it down: a tone lower, with its own mistakes. */
const KNOWN: Known = {
  key: 'Gm', tempo: 120, meter: '4/4',
  sections: [
    { label: 'Intro', bars: ['Gm', '%'], note: '' },
    { label: 'Verse', bars: ['Gm', 'Eb', 'Bb', 'F'], note: '' },
    { label: 'Chorus', bars: ['Eb', 'F', 'Gm', 'Gm'], note: '' },
  ],
}
const empty = (made: ReturnType<typeof compose>) => made!.chart.sections.flatMap((s) => s.bars).filter((bar) => !bar.chords.length).length

describe('an answer that is not what was asked for', () => {
  const nonsense = [null, undefined, '', 'sorry', 7, [], {}, { sections: null }, { sections: 'Verse' }, { sections: [null, 3, {}, { label: 'Verse' }, { label: 'Verse', bars: 'Am' }, { label: 4, bars: ['Am'] }] }]
  it('counts as none', () => {
    for (const answer of nonsense) expect([asKnown(answer), asWritten(answer), asOthers(answer)], JSON.stringify(answer)).toEqual([null, null, []])
    expect(asMeant(null)).toEqual({ title: '', artist: '', by: '', version: '' })
  })
  it('is used as far as it makes sense', () => {
    expect(asKnown({ key: 5, tempo: 'fast', meter: 'waltz', sections: [{ label: 'Verse', bars: ['Am', 4, 'F'] }, { bars: [] }] })).toEqual({ key: '', tempo: 0, meter: '4/4', sections: [{ label: 'Verse', bars: ['Am', 'F'], note: '' }] })
    expect(asWritten({ sections: [{ n: 1, bars: ['Am'] }, { n: 'two', bars: ['F'] }] })).toEqual({ sections: [{ n: 1, bars: ['Am'], known: false }] })
    expect(asOthers([{ title: 'Red Bicycle' }, { artist: 'Nobody' }])).toEqual([{ title: 'Red Bicycle', artist: '' }])
  })
})

describe('what is known about a song', () => {
  it('reads chords the way people write them, and nothing else', () => {
    expect(chordsIn('(Am7)  C/G x2 riff B♭')).toEqual(['Am7', 'C/G', 'Bb'])
    expect(chordsIn('%')).toEqual([])
  })
  it('moves it to the key that was heard, by its chords', () => {
    expect(shiftTo([chordsBetween(20, 50)], KNOWN)).toBe(2)
    expect(moved(KNOWN, 2)).toMatchObject({ key: 'Am', sections: [{ bars: ['Am', 'Am'] }, { bars: ['Am', 'F', 'C', 'G'] }, { bars: ['F', 'G', 'Am', 'Am'] }] })
    // The same notes under another name are no reason to move anything.
    expect(shiftTo([{ ...chordsBetween(20, 50), key: 'C' }], moved(KNOWN, 2))).toBe(0)
    expect(shiftTo([], KNOWN)).toBe(0)
  })
  it('finds the nearest thing to a part that nobody wrote down', () => {
    expect(barsLike('Verse 3', KNOWN)).toEqual(['Gm', 'Eb', 'Bb', 'F'])
    expect(barsLike('Guitar solo', KNOWN)).toEqual(['Gm', 'Eb', 'Bb', 'F'])
    expect(barsLike('Outro', KNOWN)).toEqual(['Gm', '%'])
    expect(barsLike('Verse 1', { ...KNOWN, sections: [] })).toBeNull()
  })
})

describe('reading along while the listener writes', () => {
  const whole = JSON.stringify({ style: 'disco', parts: [{ label: 'Intro', from: '0:00.0', note: '', sung: [] }, { label: 'Verse 1', from: '0:08.0', note: 'drums stop', sung: [{ n: 1, at: '0:08.2' }, { n: 99, at: '0:12.0' }] }] })
  it('understands every beginning of it', () => {
    for (let i = 0; i <= whole.length; i++) expect(() => readParts(whole.slice(0, i), 4)).not.toThrow()
    expect(readSoFar('{"parts":[{"label":"Int')).toEqual({ parts: [] })
    expect(readParts(whole.slice(0, whole.indexOf('{"n":99')), 4).at(-1)).toMatchObject({ label: 'Verse 1', from: 8, sung: [{ n: 1, at: 8.2 }] })
  })
  it('takes a line that it was not given as words that nobody knows', () => {
    expect(readParts(whole, 4)[1]!.sung).toEqual([{ n: 1, at: 8.2 }, { n: 0, at: 12 }])
    expect([readStyle(whole), heardUntil(whole)]).toEqual(['disco', 12])
  })
})

describe('how it is counted', () => {
  it('hears the tempo and the bars', () => {
    const pulse = pulseOf(chordsBetween(10, 40), null)!
    expect(pulse).toMatchObject({ meter: '4/4', beats: 4 })
    expect(pulse.bar).toBeCloseTo(BAR, 2)
  })
  it('believes the shop when it was counted twice as fast', () => {
    const { beats, downs } = chordsBetween(0, 40)
    const fast = { beats: beats.flatMap((t) => [t, t + BAR / 8]), downs: downs.flatMap((t) => [t, t + BAR / 2]) }
    expect(pulseOf(fast, 120)!.bar).toBeCloseTo(BAR, 1)
  })
})

describe('writing the chart', () => {
  it('lays out the parts in whole bars, with the words where they are sung', () => {
    const made = compose(evidence())!
    expect(shape(made)).toEqual(FORM_SHAPE)
    expect(made).toMatchObject({ tempo: 120, meter: '4/4', key: null })
    expect(made.starts.map(Math.round)).toEqual([0, 8, 24, 40, 56, 72])
    expect(made.chart.timing!['verse-1']).toEqual([0, 8, 16, 24])
    expect(made.lyrics.startsWith(`[Verse 1]\n${VERSE[0]}`)).toBe(true)
    // Nobody heard a chord, and nobody knows the song or its key.
    expect(Object.values(made.unheard)).toEqual(FORM.map(() => 'guess'))
  })
  it('works from the words alone, as long as nobody has listened', () => {
    const labels = partsFromWords(WORDS, SECONDS)!.map((p) => p.label)
    expect(labels[0]).toBe('Intro')
    expect(labels.filter((l) => l === 'Chorus')).toHaveLength(2)
    expect(compose(evidence({ parts: null }))).not.toBeNull()
    expect(compose(evidence({ parts: null, words: null }))).toBeNull()
  })
  it('writes what a preview has into every part of the same kind, and says where it had to guess', () => {
    const made = compose(evidence({ clips: [clip(20, 50)] }))!
    expect(shape(made)).toEqual(FORM_SHAPE)
    expect(made.key).toBe('Am')
    expect(symbols(made, 2)).toEqual([...LOOPS['Chorus']!, ...LOOPS['Chorus']!])
    expect(symbols(made, 4)).toEqual(symbols(made, 2))
    expect(symbols(made, 3).slice(0, 5)).toEqual(['Am', 'F', 'C', 'G', 'Am'])
    expect(made.unheard).toEqual({ intro: 'guess', outro: 'guess' })
    expect(empty(made)).toBe(0)
  })
  it('takes what is known where nobody heard anything, in the key that was heard', () => {
    const made = compose(evidence({ clips: [clip(20, 50)], known: [KNOWN] }))!
    expect(symbols(made, 0)).toEqual(['Am', 'Am', 'Am', 'Am'])
    expect(symbols(made, 2).slice(0, 4)).toEqual(['F', 'G', 'Am', 'Am'])
    expect(made.unheard).toEqual({ intro: 'known', outro: 'known' })
    // Without a single preview it is all there is, tempo and key included.
    const unheard = compose(evidence({ known: [{ ...KNOWN, tempo: 100, meter: '6/8' }], bpm: null }))!
    expect(unheard).toMatchObject({ key: 'Gm', meter: '6/8', tempo: 100 })
    expect(empty(unheard)).toBe(0)
  })
  it('believes a chart that somebody filled in, as long as it is this chart', () => {
    const own = { clips: [clip(20, 50)], known: [KNOWN] }
    const { layout, sheet, holes } = sheetOf(evidence(own), { title: 'Blue Lamp', artist: 'Nobody', version: '' })!
    expect(holes).toBe(8)
    expect(sheet.sections[0]).toEqual({ label: 'Intro', bars: ['', '', '', ''], sung: [] })
    expect(sheet.sections[2]!.bars.slice(0, 3)).toEqual(['F', 'G', 'Am'])
    expect(sheet.sections[2]!.sung[1]).toEqual({ bar: 5, words: 'Turn it back again' })
    expect(sheet).toMatchObject({ key: 'Am', known: [{ key: 'Am' }] })
    const by = { sections: [{ n: 1, bars: ['Dm', 'E7 Am'], known: true }, { n: 3, bars: ['Bb'], known: true }] }
    const made = compose(evidence({ ...own, written: { layout, by } }))!
    expect(symbols(made, 0)).toEqual(['Dm', 'E7 Am', 'Dm', 'E7 Am'])
    // What was heard stays.
    expect(symbols(made, 2)[0]).toBe('F')
    expect(symbols(compose(evidence({ ...own, written: { layout: `${layout}, Outro 9`, by } })), 0)[0]).toBe('Am')
  })
  it('keeps the parts of a medley apart, under the name of their song', () => {
    const parts = played()
    parts[3] = { ...parts[3]!, song: 'Red Bicycle' }
    const made = compose(evidence({ parts, another: true, clips: [clip(20, 50)], known: [KNOWN, { ...KNOWN, key: 'E', song: 'Red Bicycle', sections: [{ label: 'Verse', bars: ['E', 'A'], note: '' }] }] }))!
    expect(shape(made)[3]).toBe('Red Bicycle 8')
    expect(symbols(made, 3).slice(0, 2)).toEqual(['E', 'A'])
    expect(made.unheard['red-bicycle']).toBe('known')
    expect(made.lyrics).toContain(`[Red Bicycle]\n${VERSE_2[0]}`)
  })
  it('fills a song that is the same few bars from beginning to end', () => {
    const loop = { Verse: ['Bm', 'D', 'F#m', 'E'], Chorus: ['Bm', 'D', 'F#m', 'E'] }
    const made = compose(evidence({ clips: [clip(20, 50, loop)] }))!
    expect(made.unheard).toEqual({})
    expect(symbols(made, 0)).toEqual(['Bm', 'D', 'F#m', 'E'])
  })
  it('goes by another performance: its order, its speed, the chords of the record', () => {
    const parts = played({ pace: 1.1, from: 12 })
    const made = compose(evidence({ parts: [{ label: 'Talking', from: 0, note: '', sung: [] }, ...parts], seconds: 12 + SECONDS * 1.1, another: true, clips: [clip(20, 50)] }))!
    expect(shape(made)).toEqual(FORM_SHAPE)
    expect(made.tempo).toBe(Math.round(120 / 1.1))
    expect(made.starts[0]).toBeCloseTo(12, 0)
    expect(symbols(made, 2).slice(0, 3)).toEqual(['F', 'G', 'Am'])
  })
  it('has every bar when all of it could be heard', () => {
    const made = compose(evidence({ words: { ...WORDS, timed: null }, bpm: null, clips: [{ heard: chordsBetween(0, SECONDS), sung: [], whole: true }] }))!
    expect(shape(made)).toEqual(FORM_SHAPE)
    expect(made.unheard).toEqual({})
    expect(symbols(made, 1)).toEqual([...LOOPS['Verse']!, ...LOOPS['Verse']!])
  })
})

describe('asking everybody', () => {
  const song = { title: 'Blue Lamp', artist: 'Nobody', seconds: SECONDS }
  const video: Video = { id: 'abcdefghij1', title: 'Nobody - Blue Lamp', channel: 'Nobody', seconds: SECONDS, art: '' }
  const written = JSON.stringify({ style: 'pop', parts: played().map((p) => ({ ...p, from: mark(p.from), sung: p.sung.map((l) => ({ n: l.n, at: mark(l.at) })) })) })
  const helpers = (own: Partial<Helpers> = {}): Helpers => ({
    words: async () => WORDS,
    videos: async () => [video],
    clips: async () => ({ urls: ['https://x.dzcdn.net/a.mp3'], bpm: 120 }),
    listen: async (source, _lines, _clip, onText) => {
      if ('audio' in source) return JSON.stringify({ sung: clip(20, 50).sung.map((l) => ({ n: l.n, at: mark(l.at) })) })
      for (let i = 200; i < written.length; i += 200) onText(written.slice(0, i))
      return written
    },
    chords: async () => 'job',
    chordsAnswer: async () => ({ state: 'done', heard: chordsBetween(20, 50) }),
    others: async () => [],
    known: async () => KNOWN,
    write: async (sheet) => ({ sections: sheet.sections.map((s, i) => ({ n: i + 1, bars: s.bars.map((bar) => bar || 'Dm'), known: true })) }),
    // Whoever takes too long is given up on.
    pause: (ms) => (ms > 4000 ? new Promise(() => {}) : Promise.resolve()),
    ...own,
  })
  const busy = () => Promise.reject(new Error('busy'))

  it('has a song long before everybody has answered, and all of it at the end', async () => {
    const seen: Gathered[] = []
    const all = await gather({ song, video: null }, helpers(), (now) => seen.push(now))
    expect(seen.find((now) => now.song)!.parts).toBe('waiting')
    expect(all).toMatchObject({ words: 'there', parts: 'there', chords: 'there', style: 'pop', heard: 1, video })
    expect(shape(all.song)).toEqual(FORM_SHAPE)
    expect(seen.every((now, i) => now.heard >= (seen[i - 1]?.heard ?? 0))).toBe(true)
  })
  it('asks again when somebody is busy, and not when it was refused for good', async () => {
    const chords = vi.fn(busy).mockImplementationOnce(busy).mockImplementationOnce(async () => 'job' as never)
    expect((await gather({ song, video: null }, helpers({ chords }), () => {})).chords).toBe('there')
    const words = vi.fn(() => Promise.reject(Object.assign(new Error('no'), { final: true })))
    expect((await gather({ song, video: null }, helpers({ words }), () => {})).words).toBe('none')
    expect(words).toHaveBeenCalledTimes(1)
  })
  it('never leaves a bar without a chord, whoever does not answer', async () => {
    const without: Array<Partial<Helpers>> = [{}, { clips: busy }, { write: busy }, { known: busy }, { clips: busy, write: busy }, { known: (_song, _version, thorough) => (thorough ? busy() : Promise.resolve(KNOWN)), write: busy, clips: busy }]
    for (const own of without) {
      const all = await gather({ song, video: null }, helpers(own), () => {})
      expect([all.chords, empty(all.song)], Object.keys(own).join(' and ')).toEqual(['there', 0])
    }
    expect(symbols((await gather({ song, video: null }, helpers(), () => {})).song, 0)).toEqual(['Dm', 'Dm', 'Dm', 'Dm'])
  })
  it('shows chords before anybody has listened to the end', async () => {
    const seen: Gathered[] = []
    await gather({ song, video: null }, helpers(), (now) => now.song && seen.push(now))
    const early = seen.find((now) => now.parts === 'waiting' && empty(now.song) === 0)
    expect(early).toBeDefined()
  })
  it('listens again with the words of a song that it went over into', async () => {
    const RED = ['Red bicycle on the stairs', 'Nobody rides it but the cat']
    const given: SongLines[][] = []
    const medley = (n: number) => JSON.stringify({ style: 'pop', parts: played().map((p, i) => ({ ...p, from: mark(p.from), ...(i === 3 ? { song: 'Red Bicycle (Reprise)' } : i === 1 ? { song: 'Blue Lamp' } : {}), sung: i === 3 ? RED.map((_, k) => ({ n: n && n + k, at: mark(p.from + 4 * k) })) : p.sung.map((l) => ({ n: l.n, at: mark(l.at) })) })) })
    const mine = linesOf(WORDS).length
    const listen: Helpers['listen'] = async (source, songs) => {
      if ('audio' in source) return JSON.stringify({ sung: [] })
      given.push(songs)
      return medley(songs.length > 1 ? mine + 1 : 0)
    }
    const words: Helpers['words'] = async ({ title }) => (title.startsWith('Red') ? { text: RED.join('\n'), timed: null } : WORDS)
    const known: Helpers['known'] = async ({ title }) => (title.startsWith('Red') ? { ...KNOWN, sections: [{ label: 'Chorus', bars: ['E', 'A'], note: '' }] } : KNOWN)
    const live = { ...video, title: 'Blue Lamp live' }
    const surprised = await gather({ song, video: live, version: 'Live' }, helpers({ listen, words, known, write: busy }), () => {})
    expect(given.map((songs) => songs.map((s) => `${s.title} ${s.lines.length}`))).toEqual([[`Blue Lamp ${mine}`], [`Blue Lamp ${mine}`, 'Red Bicycle (Reprise) 2']])
    expect(surprised.song!.lyrics).toContain(RED.join('\n'))
    expect(shape(surprised.song)[1]).toBe('Verse 1 8')
    expect(symbols(surprised.song, 3).slice(0, 2)).toEqual(['E', 'A'])
    // When somebody knows it beforehand, once is enough.
    given.length = 0
    const expected = await gather({ song, video: live, version: 'Live' }, helpers({ listen, words, known, others: async () => [{ title: 'Red Bicycle', artist: 'Nobody' }] }), () => {})
    expect(given).toHaveLength(1)
    expect(expected.song!.lyrics).toContain(`[Red Bicycle]\n${RED[0]}`)
  })
  it('makes the best of what it gets', async () => {
    const noVideo = await gather({ song, video: null }, helpers({ videos: async () => [] }), () => {})
    expect(noVideo).toMatchObject({ parts: 'none', video: null })
    expect(noVideo.song!.chart.sections.length).toBeGreaterThan(3)
    const nothing = await gather({ song, video: null }, helpers({ words: async () => null, videos: busy, clips: busy, known: busy }), () => {})
    expect(nothing).toMatchObject({ song: null, words: 'none', parts: 'none', chords: 'none' })
  })
  it('says what is missing only because somebody did not answer', async () => {
    const failed = async (own: Partial<Helpers>) => (await gather({ song, video: null }, helpers(own), () => {})).failed
    expect(await failed({})).toEqual([])
    // Nobody has them. That is how it is, and no reason to ask again.
    expect(await failed({ words: async () => null, videos: async () => [] })).toEqual([])
    expect(await failed({ listen: busy })).toEqual(['parts'])
    expect(await failed({ videos: busy })).toEqual(['parts'])
    expect(await failed({ clips: busy, write: busy })).toEqual([])
    expect(await failed({ clips: busy, write: busy, known: busy })).toEqual(['chords'])
    expect((await failed({ words: busy, videos: busy, clips: busy, write: busy, known: busy })).toSorted()).toEqual(['parts', 'words'])
  })
  it('makes a whole song also when they answer nonsense', async () => {
    const nonsense = async () => ({ sections: [{ label: null, bars: 3 }], others: 5 }) as never
    const live = { ...video, title: 'Blue Lamp live' }
    for (const own of [{ known: nonsense }, { write: nonsense }, { others: nonsense }, { known: nonsense, write: nonsense, others: nonsense }, { listen: async () => '{"parts":{"label":[1]},"sung":7}' }, { listen: async () => 'I am sorry' }, { clips: nonsense }, { videos: nonsense }] as Array<Partial<Helpers>>) {
      const all = await gather({ song, video: live, version: 'Live' }, helpers(own), () => {})
      expect([all.chords, empty(all.song), all.words], Object.keys(own).join(' and ')).toEqual(['there', 0, 'there'])
    }
  })
  describe('and somebody never answers at all', () => {
    beforeEach(() => void vi.useFakeTimers())
    afterEach(() => void vi.useRealTimers())
    const never = () => new Promise<never>(() => {})
    const patient = (own: Partial<Helpers>) => helpers({ pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)), ...own })
    const timed = async (own: Partial<Helpers>, wish: Parameters<typeof gather>[0] = { song, video: null }) => {
      const started = Date.now()
      let all: Gathered | null = null
      const seen: Gathered[] = []
      void gather(wish, patient(own), (now) => seen.push(now)).then((done) => (all = done))
      while (!all && Date.now() - started < 300_000) await vi.advanceTimersByTimeAsync(500)
      const count = seen.length
      await vi.advanceTimersByTimeAsync(200_000)
      expect(seen.length, 'it is quiet afterwards').toBe(count)
      return { all: all as Gathered | null, took: (Date.now() - started - 200_000) / 1000 }
    }
    it('does not wait for them for long, whoever it is', async () => {
      const wanted = { song, video: { ...video, title: 'Blue Lamp live' }, version: 'Live' }
      for (const what of ['words', 'videos', 'clips', 'listen', 'chords', 'chordsAnswer', 'known', 'write', 'others'] as const) {
        const { all, took } = await timed({ [what]: never }, what === 'others' ? wanted : undefined)
        expect(took, what).toBeLessThan(80)
        expect(all!.song, what).not.toBeNull()
        expect(empty(all!.song), what).toBe(0)
      }
    })
    it('is through in a minute and a half when all of them are gone', async () => {
      const gone = { words: never, videos: never, clips: never, listen: never, known: never, write: never, others: never }
      const { all, took } = await timed(gone)
      expect(took).toBeLessThan(100)
      expect(all).toMatchObject({ song: null, words: 'none', parts: 'none' })
      expect(all!.failed.toSorted()).toEqual(['parts', 'words'])
    })
    it('keeps listening for as long as something comes, and starts over when nothing does', async () => {
      const slowly: Helpers['listen'] = async (source, _songs, clip, onText) => {
        if ('audio' in source || clip) return '{"sung":[]}'
        for (let i = 1; i <= 5; i++) {
          await new Promise((resolve) => setTimeout(resolve, 9000))
          onText(written.slice(0, (written.length * i) / 5))
        }
        return written
      }
      expect((await timed({ listen: slowly })).all!.parts).toBe('there')
      const listen = vi.fn(slowly).mockImplementationOnce(never)
      expect((await timed({ listen, clips: async () => ({ urls: [], bpm: 120 }) })).all!.parts).toBe('there')
      expect(listen).toHaveBeenCalledTimes(2)
    })
  })
  it('hears a whole recording', async () => {
    const said: Array<[number, boolean]> = []
    const listen: Helpers['listen'] = async (_source, _lines, _clip, onText) => (onText(written.slice(0, 600)), written)
    const got = await gatherRecording('https://x/a.wav', SECONDS, 'Blue Lamp', { ...WORDS, timed: null }, helpers({ listen, chordsAnswer: async () => ({ state: 'done', heard: chordsBetween(0, SECONDS) }) }), (...now) => said.push(now))
    expect(got!.song.unheard).toEqual({})
    expect(said.length).toBeGreaterThan(1)
    // Better nothing than a draft that takes the chords out of the song.
    await expect(gatherRecording('https://x/a.wav', SECONDS, 'Blue Lamp', WORDS, helpers({ listen, chords: busy }), () => {})).rejects.toThrow('Nobody could read the chords')
    expect(await gatherRecording('https://x/a.wav', SECONDS, 'Blue Lamp', null, helpers({ listen: async () => '{}' }), () => {})).toBeNull()
  })
})

describe('what nobody has checked', () => {
  it('says where it comes from and where to look first', () => {
    const song = (links: object, tags = ['unchecked']) => openingOf({ title: 'Blue Lamp', tags, links, structure: ['Intro', 'Verse 1', 'Chorus', 'Verse 2'].map((label) => ({ id: slugOf(label), label, chords: 'Am' })) } as never)
    expect(song({})).toBe('I wrote this down from the record. Nobody has checked it yet. I heard the chords of every part in it.')
    expect(song({ version: 'Live at the harbour', unheard: { 'verse-1': 'known', 'verse-2': 'known', intro: 'guess' } })).toBe(
      'I wrote this down from the performance you picked, Live at the harbour. Nobody has checked it yet. The chords of the verses are looked up, not heard. For the intro I had to guess, so look there first.',
    )
    expect(song({}, [])).toContain('Tell me what to change')
    expect(openingOf({ title: 'Blue Lamp', tags: ['unchecked'], links: {}, structure: [{ id: 'a', label: 'Verse 1' }] } as never)).toContain('Nobody could look up the chords')
    // A song of a medley keeps its name, and every kind of part comes up once.
    const medley = openingOf({ title: 'Blue Lamp', tags: ['unchecked'], links: { unheard: { a: 'known', b: 'known', c: 'guess', d: 'guess' } }, structure: [['a', 'Red Bicycle'], ['b', 'Intro'], ['c', 'Verse 1'], ['d', 'Red Bicycle'], ['e', 'Chorus']].map(([id, label]) => ({ id, label, chords: 'Am' })) } as never)
    expect(medley).toContain('The chords of the intro are looked up, not heard. For the verse and Red Bicycle I had to guess')
    expect(isUnchecked({ tags: ['unchecked'] })).toBe(true)
    expect(isUnchecked({ tags: [] })).toBe(false)
  })
})

describe('making a recording smaller', () => {
  it('writes a file that any player knows', () => {
    const bytes = new Uint8Array(wavOf(new Float32Array([0, 1, -1, 2]), 16_000))
    expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe('RIFF')
    expect(bytes.length).toBe(44 + 8)
    expect([...new Int16Array(bytes.buffer, 44)]).toEqual([0, 32767, -32767, 32767])
  })
})
