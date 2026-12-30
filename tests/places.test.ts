import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { findCities, likelyCities, placeLabel, placeOf, readCities } from '../src/features/people/places'

const cities = readCities(readFileSync('src/features/people/places.txt', 'utf8'))
const first = (typed: string) => {
  const found = findCities(cities, typed)[0]
  return found && placeLabel(found)
}

describe('where somebody plays', () => {
  it('is a city and a country in two letters', () => {
    expect(placeLabel({ city: 'London', country: 'GB' })).toBe('London, UK')
    expect(placeLabel({ city: 'Istanbul', country: 'TR' })).toBe('Istanbul, TR')
    expect(placeOf({ city: null, country: null })).toBe('')
  })

  it('is found by how people write it', () => {
    const typed: [string, string][] = [
      ['istanbul', 'Istanbul, TR'],
      ['İstanbul', 'Istanbul, TR'],
      ['ist', 'Istanbul, TR'],
      ['londra', 'London, UK'],
      ['london, uk', 'London, UK'],
      ['London, Canada', 'London, CA'],
      ['new york', 'New York, US'],
      ['nyc', 'New York, US'],
      ['izmir', 'İzmir, TR'],
      ['munchen', 'Munich, DE'],
      ['München', 'Munich, DE'],
      ['cologne', 'Köln, DE'],
      ['lodz', 'Łódź, PL'],
    ]
    for (const [text, label] of typed) expect(first(text), text).toBe(label)
  })

  it('is never closer than the city', () => {
    for (const part of ['Kadıköy', 'Beşiktaş', 'Moda']) expect(first(part), part).toBe('Istanbul, TR')
    for (const part of ['Camden', 'Croydon', 'Hackney']) expect(first(part), part).toBe('London, UK')
    expect(first('Brooklyn')).toBe('New York, US')
    // It says by what it was found.
    expect(findCities(cities, 'Kadıköy')[0]).toMatchObject({ city: 'Istanbul', as: expect.stringMatching(/Kad/) })
  })

  it('tells two of the same name apart', () => {
    const springfields = findCities(cities, 'Springfield').filter((c) => c.city === 'Springfield' && c.country === 'US')
    expect(springfields.length).toBeGreaterThan(1)
    expect(new Set(springfields.map((c) => c.region)).size).toBe(springfields.length)
  })

  it('forgives a slip at the end, and finds nothing for nonsense', () => {
    expect(first('istanbull')).toBe('Istanbul, TR')
    expect(findCities(cities, 'xq')).toEqual([])
    expect(findCities(cities, ' , ')).toEqual([])
  })

  it('begins with where the clock says somebody is', () => {
    expect(placeLabel(likelyCities(cities, 'Europe/Istanbul')[0]!)).toBe('Istanbul, TR')
    expect(placeLabel(likelyCities(cities, 'America/New_York')[0]!)).toBe('New York, US')
    expect(placeLabel(likelyCities(cities, 'Europe/London')[0]!)).toBe('London, UK')
    expect(likelyCities(cities, 'UTC')).toEqual([])
  })

  it('fits what the database takes', () => {
    for (const { city, country } of cities) {
      expect(city.length).toBeLessThanOrEqual(80)
      expect(city).toBe(city.trim())
      expect(country).toMatch(/^[A-Z]{2}$/)
    }
  })
})
