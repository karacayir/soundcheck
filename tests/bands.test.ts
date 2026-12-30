import { beforeEach, describe, expect, it } from 'vitest'
import { BAND_SLUG, forgetBand, getContent, isKnown, keyOf, openBand, patchSong, setDataset } from '../src/content'
import type { Dataset } from '../src/content/types'
import { ALL_SONGS } from '../src/lib/paths'

/** Several bands on one device. What belongs to one must never show up in another. */
const other = (slug: string, title: string): Dataset => ({
  band: { slug, name: slug, roles: [{ id: 'vocals', label: 'Vocals' }], members: [{ id: 'ada', first: 'Ada', roles: ['vocals'] }] } as unknown as Dataset['band'],
  concerts: [],
  songs: { 'get-lucky': { ...getContent(BAND_SLUG).songs['get-lucky']!, id: 'get-lucky', title } },
  todos: [],
})

describe('several bands', () => {
  beforeEach(() => {
    forgetBand('night-bus')
    openBand(BAND_SLUG)
  })

  it('opens only what there is a copy of', () => {
    expect(isKnown('night-bus')).toBe(false)
    expect(openBand('night-bus')).toBe(false)
    expect(getContent().band.slug).toBe(BAND_SLUG)
    // Nothing, and not the songs of the band that happens to be open.
    expect(getContent('night-bus').songs).toEqual({})
  })

  it('does not change the page when another band comes in', () => {
    setDataset(other('night-bus', 'Theirs'))
    expect(getContent().band.slug).toBe(BAND_SLUG)
    expect(openBand('night-bus')).toBe(true)
    expect(getContent().songs['get-lucky']!.title).toBe('Theirs')
  })

  it('changes a song in one band only, though both have it under the same name', () => {
    setDataset(other('night-bus', 'Theirs'))
    const ours = getContent(BAND_SLUG).songs['get-lucky']!.title
    patchSong('get-lucky', { title: 'Changed' }, 'night-bus')
    expect(getContent('night-bus').songs['get-lucky']!.title).toBe('Changed')
    expect(getContent(BAND_SLUG).songs['get-lucky']!.title).toBe(ours)
    expect(keyOf('get-lucky', 'night-bus')).not.toBe(keyOf('get-lucky', BAND_SLUG))
  })

  it('goes back to the bundled band when the open one is gone', () => {
    setDataset(other('night-bus', 'Theirs'))
    openBand('night-bus')
    forgetBand('night-bus')
    expect(getContent().band.slug).toBe(BAND_SLUG)
    expect(isKnown('night-bus')).toBe(false)
  })

  it('has a page for every song, on a setlist or not', () => {
    const { getConcert, setlistItems, songs } = getContent()
    const all = getConcert(ALL_SONGS)!
    expect(setlistItems(all)).toHaveLength(Object.keys(songs).length)
    expect(getConcert('no-such-show')).toBeUndefined()
  })
})
