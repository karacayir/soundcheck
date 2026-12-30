import { beforeEach, describe, expect, it } from 'vitest'
import { BAND_SLUG, getContent, openBand, setDataset } from '../src/content'
import { setlistPath, whatIsAt } from '../src/content/at'
import type { Concert, Dataset, Song } from '../src/content/types'
import { eventPath, isNumber, songPath } from '../src/lib/paths'

const song = (id: string, number?: number): Song => ({ ...getContent(BAND_SLUG).songs['get-lucky']!, id, title: id, number })
const plays = (...songs: string[]): Concert['setlist'] => songs.map((song) => ({ kind: 'song', song, lineup: {}, segue: false }))
const bus: Dataset = {
  band: { slug: 'night-bus', name: 'Night Bus', roles: [], members: [] },
  concerts: [
    { slug: 'gig', number: 1000001, setlistNumber: 1000002, title: 'The Gig', setlist: plays('first') },
    // The bundled copy has no numbers, and neither has something from this second.
    { slug: '2027', title: 'New Year', setlist: plays('second') },
  ],
  songs: { first: song('first', 1000011), second: song('second') },
  todos: [],
}
const at = (item: string, below?: string) => whatIsAt(getContent('night-bus'), item, below)

describe('what is at an address below a band', () => {
  beforeEach(() => {
    setDataset(bus)
    openBand('night-bus')
  })

  it('finds an event, a setlist and a song by their numbers', () => {
    expect(at('1000001')).toMatchObject({ concert: { title: 'The Gig' }, setlistOnly: false, path: '/night-bus/1000001' })
    expect(at('1000002')).toMatchObject({ concert: { title: 'The Gig' }, setlistOnly: true, path: '/night-bus/1000002' })
    expect(at('1000011')).toMatchObject({ song: 'first', concert: { slug: 'songs' }, path: '/night-bus/1000011' })
    expect(at('1000001', '1000011')).toMatchObject({ song: 'first', setlistOnly: false, path: '/night-bus/1000001/1000011' })
    expect(at('1000002', '1000011')).toMatchObject({ song: 'first', setlistOnly: true, path: '/night-bus/1000002/1000011' })
  })

  it('knows the names of before, and where they are now', () => {
    expect(at('gig')!.path).toBe('/night-bus/1000001')
    expect(at('gig', 'first')!.path).toBe('/night-bus/1000001/1000011')
    expect(at('songs', 'first')!.path).toBe('/night-bus/1000011')
    expect(at('songs')).toMatchObject({ concert: { slug: 'songs' }, path: '/night-bus/songs' })
  })

  it('goes by the name for as long as there is no number', () => {
    expect(at('2027')!.path).toBe('/night-bus/2027')
    expect(at('2027', 'second')!.path).toBe('/night-bus/2027/second')
    expect(at('songs', 'second')!.path).toBe('/night-bus/songs/second')
    expect(setlistPath('night-bus', bus.concerts[0]!)).toBe('/night-bus/1000002')
    expect(setlistPath('night-bus', bus.concerts[1]!)).toBe('/night-bus/2027')
  })

  it('shows a song by itself when it was taken off the setlist', () => {
    expect(at('gig', 'second')).toMatchObject({ song: 'second', concert: { slug: 'songs' }, path: '/night-bus/songs/second' })
    expect(at('2027', '1000011')!.path).toBe('/night-bus/1000011')
  })

  it('does not make anything up', () => {
    for (const [item, below] of [['1000099'], ['nothing'], ['gig', 'nothing'], ['gig', 'constructor'], ['1000099', 'first'], ['constructor'], ['first']]) {
      expect(at(item!, below), `${item}/${below}`).toBeNull()
    }
  })

  it('tells a number from a year', () => {
    expect(['1234567', '9999999'].every(isNumber)).toBe(true)
    expect(['2027', '0123456', '12345678', '123456a', '', undefined].some(isNumber)).toBe(false)
    expect(eventPath('a', { slug: 'gig', number: null })).toBe('/a/gig')
    expect(songPath('a', { slug: 'x', number: 1234567 })).toBe('/a/1234567')
  })
})
