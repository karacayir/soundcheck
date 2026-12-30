import { describe, expect, it } from 'vitest'
import { alike, labelStanzas, plain, splitStanzas, writeStanzas } from '../src/features/music/stanzas.ts'

// Made-up words: real lyrics never go into this repository.
const VERSE_1 = 'grey boats wait\nunder the bridge'
const VERSE_2 = 'red kites turn\nover the harbour'
const PRE = 'and nobody says\nwhat they came for'
const CHORUS = 'carry me over\ncarry me home'
const BRIDGE = 'seven small lamps\ngo out one by one'
const labels = (...parts: string[]) => labelStanzas(parts.join('\n\n')).map((s) => s.label)

describe('labelStanzas', () => {
  it('finds verses, pre-chorus, chorus and bridge from what comes back', () => {
    expect(labels(VERSE_1, PRE, CHORUS, VERSE_2, PRE, CHORUS, BRIDGE, CHORUS)).toEqual([
      'Verse 1', 'Pre-chorus', 'Chorus', 'Verse 2', 'Pre-chorus', 'Chorus', 'Bridge', 'Chorus',
    ])
  })

  it('takes the later of two that come back equally often as the chorus', () => {
    expect(labels(VERSE_1, PRE, CHORUS, VERSE_2, PRE, CHORUS)).toEqual([
      'Verse 1', 'Pre-chorus', 'Chorus', 'Verse 2', 'Pre-chorus', 'Chorus',
    ])
  })

  it('does not take a late verse for a bridge, or a teaser for a chorus', () => {
    expect(labels('carry me over', VERSE_1, PRE, CHORUS, VERSE_2, PRE, CHORUS, BRIDGE, CHORUS)).toEqual([
      'Chorus', 'Verse 1', 'Pre-chorus', 'Chorus', 'Verse 2', 'Pre-chorus', 'Chorus', 'Bridge', 'Chorus',
    ])
  })

  it('calls what is only sung after the last chorus the outro', () => {
    expect(labels(VERSE_1, CHORUS, VERSE_2, CHORUS, BRIDGE, BRIDGE).slice(-2)).toEqual(['Outro', 'Outro'])
  })

  it('gives a verse that is sung again its own number back', () => {
    expect(labels(VERSE_1, CHORUS, VERSE_1, CHORUS, CHORUS)).toEqual([
      'Verse 1', 'Chorus', 'Verse 1', 'Chorus', 'Chorus',
    ])
  })

  it('still knows a chorus with a word changed', () => {
    expect(labels(VERSE_1, CHORUS, VERSE_2, 'carry me over\ncarry us home')).toEqual([
      'Verse 1', 'Chorus', 'Verse 2', 'Chorus',
    ])
  })

  it('calls everything a verse when nothing comes back', () => {
    expect(labels(VERSE_1, VERSE_2, BRIDGE)).toEqual(['Verse 1', 'Verse 2', 'Verse 3'])
  })

  it('finds the stanzas without any blank lines', () => {
    const text = [VERSE_1, CHORUS, VERSE_2, CHORUS].join('\n')
    expect(splitStanzas(text)).toHaveLength(4)
    expect(labelStanzas(text).map((s) => s.label)).toEqual(['Verse 1', 'Chorus', 'Verse 2', 'Chorus'])
  })

  it('leaves one line sung over and over in one piece', () => {
    expect(splitStanzas(`${VERSE_1}\nla la\nla la\nla la\nla la`)).toHaveLength(1)
  })

  it('keeps headings that are already there', () => {
    const text = `[Nakarat]\n${CHORUS}\n\n[Söz]\n${VERSE_1}`
    expect(labelStanzas(text).map((s) => s.label)).toEqual(['Nakarat', 'Söz'])
  })

  it('never loses or changes a line', () => {
    const text = [VERSE_1, CHORUS, VERSE_2, CHORUS, BRIDGE].join('\n')
    const written = writeStanzas(labelStanzas(text)).split('\n').filter((l) => l && !l.startsWith('['))
    expect(written.join('\n')).toBe(text)
  })
})

describe('plain and alike', () => {
  it('ignores capitals, punctuation and Turkish dots', () => {
    expect(plain('Işık, IŞIK!')).toBe(plain('ışık ışık'))
    expect(plain('Doğulu')).toBe('dogulu')
    expect(plain('Çınar Öpücük')).toBe('cinar opucuk')
    expect(alike('Carry me home!', 'carry me home')).toBe(1)
  })
})
