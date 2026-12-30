import { readdirSync, readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addressOf, forBand, forPerson, typeAddress } from '../src/features/people/address'
import { OWN } from '../src/lib/paths'

const ADDRESS = /^[a-z0-9]+(-[a-z0-9]+)*$/

describe('an address', () => {
  it('is made of whatever somebody types', () => {
    const typed: [string, string][] = [
      ['Doğa Şimşek', 'doga-simsek'],
      ['Işıl_Özgür', 'isil-ozgur'],
      ['  @Burak.K  ', 'burak-k-'],
      ['Łukasz Weiß', 'lukasz-weiss'],
      ['DJ', 'dj'],
      ['--', ''],
      ['Дмитрий', ''],
    ]
    for (const [text, address] of typed) expect(typeAddress(text)).toBe(address)
  })

  it('can have a dash while more is coming, and not two', () => {
    expect(typeAddress('funky ')).toBe('funky-')
    expect(typeAddress('funky- ')).toBe('funky-')
    expect(typeAddress('funky-m')).toBe('funky-m')
    expect(typeAddress('a'.repeat(40))).toHaveLength(30)
    expect(typeAddress(`${'a'.repeat(30)} `)).toBe('a'.repeat(30))
  })

  it('has something else to offer when it is taken', () => {
    expect(forPerson('Doğa', 'Şimşek', ['drums'])).toEqual(['doga-simsek', 'doga', 'doga-drums', 'dogasimsek', 'simsek-doga', 'doga-simsek-drums', 'doga-simsek-2', 'doga-simsek-3'])
    expect(forBand('Funky Monkey').slice(0, 3)).toEqual(['funky-monkey', 'funky-monkey-band', 'the-funky-monkey'])
    for (const offers of [forPerson('Al', '', []), forPerson('A very long first name', 'and a last name', ['keys']), forBand('X')]) {
      expect(new Set(offers).size).toBe(offers.length)
      for (const address of offers) expect(address).toMatch(ADDRESS)
      for (const address of offers) expect(address.length).toBeLessThanOrEqual(30)
    }
    // Nothing is left of it in the letters of an address. Then they choose one.
    expect(forPerson('Дмитрий', '', ['bass'])).toEqual([])
  })
})

describe('what nobody can have', () => {
  const migration = readFileSync('supabase/migrations/20261230220000_addresses_places.sql', 'utf8')
  const reserved = new Set(/address = any \('\{([^}]*)\}'/.exec(migration)![1]!.split(',').map((word) => word.trim().replaceAll('"', '')))

  it('is every page of the app', () => {
    const app = readFileSync('src/app/App.tsx', 'utf8')
    const pages = [...app.matchAll(/path="\/([a-z]+)/g)].map((m) => m[1]!)
    expect(pages.length).toBeGreaterThan(5)
    for (const page of [...pages, ...OWN]) expect(reserved, page).toContain(page)
    // And the other way round: these are not looked up as somebody's.
    for (const page of pages) expect(OWN).toContain(page)
  })

  it('is every file and folder of the site', () => {
    const files = [...readdirSync('public'), 'assets', 'sw.js', 'manifest.webmanifest', 'workbox', 'index.html']
    for (const file of files.filter((name) => !name.startsWith('_'))) expect(reserved, file).toContain(addressOf(file.replace(/\.\w+$/, '')))
  })

  it('is written as an address is', () => {
    for (const word of reserved) expect(word).toMatch(ADDRESS)
  })
})

describe('a band that moves to another address', () => {
  const kept = new Map<string, string>()
  beforeEach(() => {
    kept.clear()
    vi.resetModules()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
      key: (i: number) => [...kept.keys()][i] ?? null,
      get length() {
        return kept.size
      },
    })
  })
  const load = () => import('../src/content')
  const band = (slug: string, name = slug) => ({ band: { slug, name, roles: [], members: [] }, concerts: [], songs: {}, todos: [] })

  it('takes everything on this device along', async () => {
    const content = await load()
    content.setDataset(band('night-bus', 'Night Bus'))
    content.openBand('night-bus')
    const key = content.keyOf('get-lucky')
    content.moveBand('night-bus', 'the-bus')

    expect(content.getContent().band).toMatchObject({ slug: 'the-bus', name: 'Night Bus' })
    // Unsaved changes are found under what they were kept by.
    expect(content.keyOf('get-lucky')).toBe(key)
    expect(content.nowAt('night-bus')).toBe('the-bus')
    expect(content.getContent('night-bus').band.name).toBe('Night Bus')

    // Also after the app was closed.
    vi.resetModules()
    const later = await load()
    expect(later.openBand('night-bus')).toBe(true)
    expect(later.getContent().band.slug).toBe('the-bus')
    expect(later.keyOf('get-lucky')).toBe(key)
  })

  it('can come back to where it was', async () => {
    const content = await load()
    content.setDataset(band('a-1'))
    const key = content.keyOf('song', 'a-1')
    content.moveBand('a-1', 'b-2')
    content.moveBand('b-2', 'c-3')
    expect(content.nowAt('a-1')).toBe('c-3')
    content.moveBand('c-3', 'a-1')
    for (const address of ['a-1', 'b-2', 'c-3']) expect(content.nowAt(address)).toBe('a-1')
    expect(content.keyOf('song', 'a-1')).toBe(key)
  })

  it('keeps the songs of every device’s own band where they always were', async () => {
    const content = await load()
    const songs = Object.keys(content.getContent().songs).length
    content.moveBand(content.BAND_SLUG, 'monkeys')
    expect(content.getContent().band.slug).toBe('monkeys')
    expect(content.keyOf('get-lucky')).toBe('get-lucky')
    content.forgetBand('monkeys')
    expect(content.getContent().band.slug).toBe('monkeys')
    expect(Object.keys(content.getContent().songs)).toHaveLength(songs)
  })

  it('is not mixed up with whoever has its old address after it', async () => {
    const content = await load()
    content.setDataset(band('night-bus', 'Night Bus'))
    content.moveBand('night-bus', 'the-bus')
    content.isAnothers('night-bus')
    expect(content.nowAt('night-bus')).toBe('night-bus')
    content.setDataset(band('night-bus', 'Another one'))
    expect(content.getContent('night-bus').band.name).toBe('Another one')
    expect(content.getContent('the-bus').band.name).toBe('Night Bus')
    expect(content.keyOf('song', 'night-bus')).not.toBe(content.keyOf('song', 'the-bus'))

    vi.resetModules()
    const later = await load()
    expect(later.getContent('night-bus').band.name).toBe('Another one')
    expect(later.getContent('the-bus').band.name).toBe('Night Bus')
  })

  it('is not brought back by an answer that was on its way', async () => {
    const content = await load()
    content.setDataset(band('night-bus', 'Night Bus'))
    content.moveBand('night-bus', 'the-bus')
    content.setDataset(band('night-bus', 'From before'))
    expect(content.getContent('night-bus').band).toMatchObject({ slug: 'the-bus', name: 'Night Bus' })
  })
})
