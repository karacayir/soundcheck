import { describe, expect, it } from 'vitest'
import { readSongText, wordsOfParts } from '../src/features/music/song-text'

const read = (text: string, meter = '4/4') =>
  readSongText(text, meter).map(({ label, lines, bars }) => `${label}: ${bars.map((bar) => (bar.simile ? '%' : bar.chords.map((c) => c.symbol).join(' ') || '-')).join(' | ')} / ${lines.join(', ')}`)

describe('a song that somebody pastes', () => {
  it('has the chords on the line above the words', () => {
    expect(
      read(`[Intro]
Am  F  C  G

[Verse 1]
Am               F
Paper kites above the harbour
C                G/B
Seven boats and none of them mine

[Chorus]
F       G      Am
Turn the lamp around

[Verse 2]
Gulls are counting all the windows

[Chorus]
`),
    ).toEqual([
      'Intro: Am | F | C | G / ',
      'Verse 1: Am | F | C | G/B / Paper kites above the harbour, Seven boats and none of them mine',
      'Chorus: F | G | Am / Turn the lamp around',
      // Written over the first one only.
      'Verse 2: Am | F | C | G/B / Gulls are counting all the windows',
      // Nothing but its name: the same one again.
      'Chorus: F | G | Am / Turn the lamp around',
    ])
  })

  it('has them between the words, or in bars', () => {
    expect(read('[Verse]\n[Am]Paper kites a[F]bove the harbour\n[Am] [F]')).toEqual(['Verse: Am | F | Am | F / Paper kites above the harbour'])
    expect(read('Intro: | Am | C G | % |\nVerse 1:\n| Dm7 | N.C. | x2\nPaper kites')).toEqual(['Intro: Am | C G | % / ', 'Verse 1: Dm7 | N.C. | Dm7 | N.C. / Paper kites'])
    expect(read('[Solo]\n% | Am |')).toEqual(['Solo: - | Am / '])
  })

  it('has headings in any way that people write them', () => {
    expect(read('VERSE 1\none\n\nPre-Chorus:\ntwo\n\nChorus x2\nthree\n\nNakarat:\ndört\n\n[A]\nfive').map((part) => part.split(':')[0])).toEqual(['Verse 1', 'Pre-Chorus', 'Chorus', 'Nakarat', 'A'])
    expect(read('[Verse 1: Somebody & Friends]\none\n[Chorus (slow)]\ntwo').map((part) => part.replace(/:.*/, ''))).toEqual(['Verse 1', 'Chorus (slow)'])
    expect(read('one\n[Chorus]\ntwo')[0]).toBe('Verse 1:  / one')
  })

  it('has none, and then what comes back is the chorus', () => {
    const verse = ['Paper kites above the harbour\nSeven boats and none of them mine', 'Gulls are counting all the windows\nMondays taste of salt and tin']
    const chorus = 'Turn the lamp around\nTurn it back again'
    expect(read([verse[0], chorus, verse[1], chorus].join('\n\n')).map((part) => part.split(':')[0])).toEqual(['Verse 1', 'Chorus', 'Verse 2', 'Chorus'])
    expect(read(`Am F\n\nC\n${verse[0]!.replaceAll('\n', '\nG\n')}\n\nF G\n${chorus}\nAm\n\nDm\n\n${verse[1]}\n\n${chorus}\n\nE7`)).toEqual([
      'Intro: Am | F / ',
      'Verse 1: C | G / Paper kites above the harbour, Seven boats and none of them mine',
      'Chorus: F | G | Am / Turn the lamp around, Turn it back again',
      'Interlude: Dm / ',
      'Verse 2: C | G / Gulls are counting all the windows, Mondays taste of salt and tin',
      'Chorus: F | G | Am / Turn the lamp around, Turn it back again',
      'Outro: E7 / ',
    ])
  })

  it('keeps words that could be chords, and leaves out what nobody sings', () => {
    expect(read('[Verse]\nGo\nAh\nBe Bad\nDo Do Do\nA day in May\ne|-----0-2--3---|\nB|--1-----------|\n{title: Blue Lamp}\nsaid (softly) [spoken] so')).toEqual(['Verse:  / Go, Ah, Be Bad, Do Do Do, A day in May, said (softly) [spoken] so'])
    expect(read('C#m7  Bbmaj7  F#7sus4  Gm7(b5)  Dsus4/A  Eadd9  G+')).toEqual(['Intro: C#m7 | Bbmaj7 | F#7sus4 | Gm7b5 | Dsus4/A | Eadd9 | G+ / '])
  })

  it('can be empty, or from another kind of computer', () => {
    expect(read('')).toEqual([])
    expect(read('\n  \n')).toEqual([])
    expect(read('[Verse]\r\none\r\ntwo\r\n')).toEqual(['Verse:  / one, two'])
    expect(wordsOfParts(readSongText('[Intro]\nAm\n[Verse]\nAm\none\n\ntwo', '4/4'))).toBe('[Verse]\none\ntwo')
  })
})
