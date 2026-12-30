import { describe, expect, it } from 'vitest'
import type { Member } from '../src/content/types'
import { usualParts } from '../src/features/band/NewBand'
import { when } from '../src/features/band/EventPoster'
import { formatDuration, songsWord } from '../src/features/band/runtime'
import { standing } from '../src/features/band/Stage'
import { wantedOf, type Wanted } from '../src/features/people/api'
import { ageOn, dateOf, problemWith, shownFor, typeDate, YOUNGEST, type Order } from '../src/features/people/birthday'
import { genresFor, genresNamed } from '../src/features/people/genres'
import { aPlayerOf, INSTRUMENTS, instrumentOf, isClassical, meantInstrument } from '../src/features/people/instruments'
import { kept, paint, pieceOf, POSTER, SQUARE, WHOLE } from '../src/features/people/photo'
import { initials } from '../src/features/people/Portrait'
import { EMPTY, stepAt, stepsFor } from '../src/features/welcome/draft'
import { landingFor, reasonsFor, safeNext } from '../src/features/welcome/reasons'

const word = (own: Partial<Wanted>): Wanted => ({ like: [], plays: null, genres: [], countries: [], shelf: null, ...own })

describe('a date of birth, typed', () => {
  const HERE: Order = ['day', 'month', 'year']
  const THERE: Order = ['month', 'day', 'year']
  /** One key after the other, the way it happens. */
  const type = (keys: string, order = HERE) => [...keys].reduce((shown, key) => typeDate(shown + key, shown, order), '')

  it('puts in what nobody types', () => {
    expect(type('17051990')).toBe('17 / 05 / 1990')
    expect(type('5/3/1990')).toBe('05 / 03 / 1990')
    expect(type('5.3.1990')).toBe('05 / 03 / 1990')
    // No day begins with a 7, and no month with a 5.
    expect(type('751990')).toBe('07 / 05 / 1990')
  })

  it('goes by the order of the place', () => {
    expect(type('05171990', THERE)).toBe('05 / 17 / 1990')
    expect(dateOf('05 / 17 / 1990', THERE)).toBe('1990-05-17')
    expect(dateOf('17 / 05 / 1990', HERE)).toBe('1990-05-17')
  })

  it('takes what the browser fills in, and shows it again', () => {
    expect(typeDate('1990-05-17', '', HERE)).toBe('17 / 05 / 1990')
    expect(shownFor('1990-05-17', THERE)).toBe('05 / 17 / 1990')
    expect(shownFor(null, HERE)).toBe('')
  })

  it('can be taken away again, through the gaps', () => {
    const shown = type('1705')
    expect(shown).toBe('17 / 05 / ')
    expect(typeDate(shown.slice(0, -1), shown, HERE)).toBe('17 / 05')
  })

  it('knows which days there were', () => {
    expect(dateOf('31 / 02 / 1990', HERE)).toBeNull()
    expect(dateOf('29 / 02 / 2000', HERE)).toBe('2000-02-29')
    expect(problemWith('31 / 02 / 1990', HERE)).toBe('There is no such day.')
    expect(problemWith('17 / 05 / 1690', HERE)).toBe('Check the year.')
    // Halfway is not wrong yet.
    expect(problemWith('17 / 05 / 19', HERE)).toBe('')
  })

  it('counts the years on the day itself', () => {
    expect(ageOn('2000-05-17', new Date(2013, 4, 16))).toBe(12)
    expect(ageOn('2000-05-17', new Date(2013, 4, 17))).toBe(13)
    const young = new Date().getFullYear() - YOUNGEST + 1
    expect(problemWith(`01 / 01 / ${young}`, HERE)).toContain('at least 13')
  })
})

describe('instruments', () => {
  it('has each one once', () => {
    expect(new Set(INSTRUMENTS.map((i) => i.id)).size).toBe(INSTRUMENTS.length)
  })

  it('understands who somebody is looking for', () => {
    expect(meantInstrument('drummer')).toBe('drums')
    expect(meantInstrument('Keman')).toBe('violin')
    expect(meantInstrument('sax')).toBe('saxophone')
    expect(meantInstrument('dr')).toBeNull()
    expect(meantInstrument('Burak')).toBeNull()
  })

  it('has words for a part that a band made up', () => {
    expect(instrumentOf('backing-vocals').label).toBe('Backing vocals')
    expect(aPlayerOf('oboe')).toBe('an oboist')
    expect(aPlayerOf('drums')).toBe('a drummer')
  })

  it('goes by the main one for what comes first', () => {
    expect(isClassical(['cello', 'guitar'])).toBe(true)
    expect(isClassical(['guitar', 'cello'])).toBe(false)
    expect(isClassical(['saxophone'])).toBe(false)
    expect(isClassical([])).toBe(false)
    expect(genresFor(['cello'])[0]!.classical).toBe(true)
    expect(genresFor(['cello'])).toHaveLength(genresFor(['drums']).length)
    expect(reasonsFor(true)[0]!.id).toBe('scores')
    expect(reasonsFor(true)).toHaveLength(reasonsFor(false).length)
  })

  it('gives a new band the parts it usually has', () => {
    expect(usualParts(['drums'])).toEqual(['vocals', 'guitar', 'bass', 'keys', 'drums'])
    expect(usualParts(['trumpet', 'drums'])).toContain('trumpet')
    expect(usualParts(['viola'])).toEqual(['violin', 'viola', 'cello'])
  })
})

describe('on the stage', () => {
  const member = (id: string, ...roles: string[]): Member => ({ id, first: id, roles })

  it('has drums at the back and singers in front, whoever plays the same together', () => {
    const { 0: front, 1: middle, 2: back } = standing(
      [member('a', 'vocals'), member('b', 'drums'), member('c', 'guitar'), member('d', 'vocals'), member('e', 'bass')],
      ['vocals', 'guitar', 'bass', 'drums'],
    )
    expect(front.map((m) => m.id)).toEqual(['a', 'd'])
    expect(back.map((m) => m.id)).toContain('b')
    expect([...front, ...middle, ...back]).toHaveLength(5)
  })

  it('leaves nobody out who has no part yet', () => {
    const rows = standing([member('a'), member('b', 'something-else')], ['vocals'])
    expect(Object.values(rows).flat()).toHaveLength(2)
  })
})

describe('pictures', () => {
  it('cuts the middle out, as large as it goes', () => {
    expect(pieceOf({ width: 4000, height: 3000 }, SQUARE, WHOLE)).toEqual({ left: 500, top: 0, width: 3000, height: 3000 })
    const poster = pieceOf({ width: 3000, height: 3000 }, POSTER, WHOLE)
    expect(poster.width / poster.height).toBeCloseTo(4 / 5)
    expect(poster.height).toBe(3000)
  })

  it('never goes past the edge', () => {
    const far = { x: 5, y: -3, zoom: 2 }
    const piece = pieceOf({ width: 4000, height: 3000 }, SQUARE, far)
    expect(piece.left + piece.width).toBe(4000)
    expect(piece.top).toBe(0)
    // Dragging back starts from where the picture is, and not from where the finger went.
    expect(kept({ width: 4000, height: 3000 }, SQUARE, far)).toEqual({ x: 0.8125, y: 0.25, zoom: 2 })
    expect(kept({ width: 4000, height: 3000 }, SQUARE, { x: 0.5, y: 0.5, zoom: 0.2 }).zoom).toBe(1)
  })

  // Safari leaves the canvas empty when it is asked for more of a picture than there is.
  it('fills the whole canvas and never asks for a piece, whatever the size of the photo', () => {
    for (const shape of [SQUARE, POSTER]) {
      for (const [width, height] of [[894, 894], [859, 644], [908, 1211], [663, 497], [796, 1724], [4032, 3024]] as const) {
        const drawn: number[][] = []
        const context = { canvas: shape, drawImage: (_: unknown, ...at: number[]) => drawn.push(at) } as unknown as CanvasRenderingContext2D
        paint(context, { width, height } as ImageBitmap, shape, WHOLE)
        expect(drawn[0]).toHaveLength(4)
        const [x, y, w, h] = drawn[0] as [number, number, number, number]
        expect(x).toBeLessThan(0.001)
        expect(y).toBeLessThan(0.001)
        expect(x + w).toBeGreaterThan(shape.width - 0.001)
        expect(y + h).toBeGreaterThan(shape.height - 0.001)
        expect(w / h).toBeCloseTo(width / height)
      }
    }
  })

  it('has letters for a band without one', () => {
    expect(initials('Funky Monkey')).toBe('FM')
    expect(initials('Mor ve Ötesi')).toBe('MÖ')
    expect(initials('Radiohead')).toBe('R')
    expect(initials('the national')).toBe('TN')
    expect(initials('')).toBe('')
  })
})

describe('the welcome', () => {
  const one = { ...EMPTY, first: 'Ada', instruments: ['drums'] }

  it('asks which one is the main one only if there are several', () => {
    expect(stepsFor(one)).not.toContain('main')
    expect(stepsFor({ ...one, instruments: ['drums', 'bass'] })).toContain('main')
  })

  it('does not let an address go past what has to be answered', () => {
    expect(stepAt('card', EMPTY)).toBe('name')
    expect(stepAt('card', { ...EMPTY, first: 'Ada' })).toBe('instruments')
    expect(stepAt('card', one)).toBe('card')
    expect(stepAt('main', one)).toBe('name')
    expect(stepAt('nonsense', one)).toBe('name')
  })

  it('ends where somebody wanted to go', () => {
    const base = { reasons: ['band'], band: 'funky-monkey', handle: 'ada', next: null }
    expect(landingFor({ ...base, next: '/bands/x/gig' })).toBe('/bands/x/gig')
    expect(landingFor(base)).toBe('/funky-monkey')
    expect(landingFor({ ...base, reasons: ['chords'] })).toBe('/ada?add')
    expect(landingFor({ ...base, reasons: ['people'] })).toBe('/discover')
    expect(landingFor({ ...base, band: undefined, reasons: [] })).toBe('/discover')
  })

  it('never leaves for another website', () => {
    expect(safeNext('/funky-monkey/february?tab=songs')).toBe('/funky-monkey/february?tab=songs')
    for (const elsewhere of ['https://evil.example', '//evil.example', '/\\evil.example', '/\t/evil.example', '/\n/evil.example', 'javascript:alert(1)', '', null]) {
      expect(safeNext(elsewhere)).toBeNull()
    }
  })
})

describe('words', () => {
  it('finds names with and without accents', () => {
    expect(wantedOf('Doğa')).toEqual([word({ like: ['%doga%'] })])
    expect(wantedOf('%')).toEqual([])
    expect(wantedOf('  ')).toEqual([])
  })

  it('looks for all of what somebody says', () => {
    expect(wantedOf('drummer in Istanbul')).toEqual([
      word({ like: ['%drummer%'], plays: 'drums' }),
      word({ like: ['%istanbul%'] }),
    ])
    // As it stands on a profile.
    expect(wantedOf('London, UK')).toEqual([word({ like: ['%london%'] }), word({ countries: ['GB'] })])
    expect(wantedOf('New York, US')).toEqual([word({ like: ['%new%'] }), word({ like: ['%york%'] }), word({ countries: ['US'] })])
    expect(wantedOf('rhythm, xx').at(-1)!.countries).toEqual([])
    // A word alone is what somebody is still typing.
    expect(wantedOf('in')).toHaveLength(1)
  })

  it('knows countries by their names', () => {
    expect(wantedOf('bassist from Turkey').at(-1)!.countries).toEqual(['TR'])
    expect(wantedOf('Türkiye')[0]!.countries).toEqual(['TR'])
    expect(wantedOf('cello United Kingdom')).toEqual([
      word({ like: ['%cello%'], plays: 'cello' }),
      word({ like: ['%united-kingdom%'], countries: ['GB'] }),
    ])
    // Two letters only count where a word begins: this must not find a Duke.
    expect(wantedOf('bands in the UK').at(-1)).toEqual(word({ like: ['uk%', '% uk%', '%-uk%'], countries: ['GB'] }))
    expect(wantedOf('jazz in the US').at(-1)!.countries).toEqual(['US'])
  })

  it('finds funk bands in London', () => {
    const wanted = [word({ like: ['%funk%'], genres: ['funk'] }), word({ like: ['%bands%'], shelf: 'bands' }), word({ like: ['%london%'] })]
    for (const said of ['funk bands in london', 'Funk bands from London', 'funk bands, London', 'funk music bands based in London']) expect(wantedOf(said), said).toEqual(wanted)
    expect(wantedOf('London funk band').map((w) => w.shelf)).toEqual([null, null, 'bands'])
    expect(wantedOf('funk bands in London, UK')).toEqual([...wanted, word({ countries: ['GB'] })])
    expect(wantedOf('united kingdom funk bands').map((w) => w.countries)).toEqual([['GB'], [], []])
  })

  it('knows what is looked for', () => {
    expect(['musicians', 'bands', 'gigs', 'Show'].map((said) => wantedOf(said)[0]!.shelf)).toEqual(['people', 'bands', 'events', 'events'])
    expect(wantedOf('guitar player in Izmir').map((w) => w.plays ?? w.shelf)).toEqual(['guitar', 'people', null])
    // Nearly there. The list must not go empty before the last letter.
    expect(wantedOf('funk ban').at(-1)!.shelf).toBe('bands')
    expect(wantedOf('ban')[0]!.shelf).toBeNull()
    // Names made of nothing but little words.
    expect(wantedOf('The Who')).toHaveLength(2)
  })

  it('knows genres the way people type them', () => {
    expect(genresNamed('rock')).toEqual(['rock', 'anatolian-rock'])
    for (const [said, meant] of [['R&B', 'rnb'], ['rnb', 'rnb'], ['hiphop', 'hip-hop'], ['Hip-hop', 'hip-hop'], ['jaz', 'jazz'], ['chamber', 'chamber']]) expect(genresNamed(said!), said).toEqual([meant])
    expect(genresNamed('ro')).toEqual([])
    expect(genresNamed('london')).toEqual([])
  })

  it('says when, for people', () => {
    expect(when('2099-02-15', '20:30:00')).toMatch(/15 February, 20:30$/)
    expect(when('2020-02-14')).toContain('2020')
    expect(when(null)).toBe('')
  })

  it('counts', () => {
    expect(songsWord(1)).toBe('1 song')
    expect(songsWord(25)).toBe('25 songs')
    expect(formatDuration(5400)).toBe('1h 30m')
    expect(formatDuration(600)).toBe('10m')
  })
})
