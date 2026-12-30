import { unaccented } from '@/lib/latin'

/** A city and its country, and never anything closer. */
export interface Place {
  city: string
  /** In two letters, as ISO has them. */
  country: string
}
export interface Listed extends Place {
  /** Only when there are two of that name in the country. Not kept anywhere. */
  region?: string
  /** The name by which it was found, when that is another one: a part of the city, or in another language. */
  as?: string
}

/** Two letters that people know. ISO calls it GB. */
const shortOf = (country: string) => (country === 'GB' ? 'UK' : country)

/** "Istanbul, TR" */
export const placeLabel = ({ city, country }: Place): string => `${city}, ${shortOf(country)}`

/** Of somebody who may not have said it. */
export const placeOf = ({ city, country }: { city?: string | null; country?: string | null }): string => (city && country ? placeLabel({ city, country }) : '')

const names = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'code' })
export const countryName = (country: string): string => names.of(country) ?? country

export const fold = (text: string): string =>
  unaccented(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/** What people say, and no list of names has. */
const SAID: Record<string, string[]> = {
  AE: ['uae'],
  CZ: ['czech republic'],
  GB: ['uk', 'great britain', 'britain', 'england', 'scotland', 'wales'],
  NL: ['holland'],
  TR: ['turkey', 'turkiye'],
  US: ['us', 'usa', 'america'],
}

interface City extends Listed {
  /** The name and then the others, as they are compared. */
  words: string[]
  others: string[]
}

/** From the largest to the smallest (see scripts/places/build.py). */
export function readCities(text: string): City[] {
  return text
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [city = '', country = '', others = '', region] = line.split('\t')
      const also = others ? others.split('|') : []
      return { city, country, others: also, words: [fold(city), ...also.map(fold)], ...(region && { region }) }
    })
}

/**
 * The ones that somebody probably means. A larger city comes first, but not
 * before one that is called exactly that.
 */
export function findCities(cities: readonly City[], typed: string, most = 6): Listed[] {
  // "London, UK" is a city as well.
  const [wanted = '', where = ''] = typed.split(',').map(fold)
  if (!wanted) return []
  const there = new Map<string, boolean>()
  const fits = (country: string) => {
    if (!there.has(country)) there.set(country, [shortOf(country), countryName(country), ...(SAID[country] ?? [])].some((name) => fold(name).startsWith(where)))
    return there.get(country)!
  }
  const found: { cost: number; city: City; as: number }[] = []
  for (const [rank, city] of cities.entries()) {
    if (where && !fits(city.country)) continue
    let cost = Infinity
    let as = 0
    for (const [i, word] of city.words.entries()) {
      const far = word === wanted ? (i ? 0.2 : 0.02) : word.startsWith(wanted) ? (i ? 40 : 1) : Infinity
      if (far < cost) [cost, as] = [far, i]
    }
    if (cost < Infinity) found.push({ cost: cost * (rank + 10), city, as })
  }
  // "Londra" or a slip of the finger: by how it begins.
  if (!found.length && wanted.length > 3) return findCities(cities, wanted.slice(0, -1) + (where && `, ${where}`), most)
  return found
    .sort((a, b) => a.cost - b.cost)
    .slice(0, most)
    .map(({ city: { city, country, region, others }, as }) => ({ city, country, ...(region && { region }), ...(as > 0 && { as: others[as - 1]! }) }))
}

/** Where somebody could be, by the clock of their phone. Nothing leaves it, and nobody is asked for permission. */
export function likelyCities(cities: readonly City[], zone = Intl.DateTimeFormat().resolvedOptions().timeZone): Listed[] {
  const named = zone.includes('/') ? fold(zone.split('/').at(-1)!.replaceAll('_', ' ')) : ''
  const here = named && cities.find((c) => c.words.includes(named))
  if (!here) return []
  const near = cities.filter((c) => c !== here && c.country === here.country && !c.region).slice(0, 3)
  return [here, ...near].map(({ city, country }) => ({ city, country }))
}

let list: Promise<City[]> | null = null
/** Only fetched when somebody is about to need it: half a megabyte on its way to the phone. */
export function allCities(): Promise<City[]> {
  list ??= import('./places.txt?url')
    .then(({ default: url }) => fetch(url))
    .then((answer) => {
      // After an update the old file is gone, and the site answers with its front page.
      if (!answer.ok || !answer.headers.get('content-type')?.startsWith('text/plain')) throw new Error('network')
      return answer.text()
    })
    .then(readCities)
    .catch((error: unknown) => {
      list = null
      throw error
    })
  return list
}

/** By the two letters that are shown. "XX" is nobody's. */
export function countryOf(letters: string): string | null {
  const wanted = letters.toUpperCase()
  return allCountries().find(({ code }) => shortOf(code) === wanted || code === wanted)?.code ?? null
}

/** The countries that somebody means by "Turkey", "Türkiye" or "United". In English, Turkish and their own language. */
export function countriesNamed(typed: string): string[] {
  const wanted = fold(typed)
  if (wanted.length < 2) return []
  return allCountries()
    .filter(({ called }) => called.some((name) => name === wanted || (wanted.length > 3 && name.startsWith(wanted))))
    .map(({ code }) => code)
}
/** Two letters with a name. "UK" has one as well, but nobody is stored under it. */
let countries: { code: string; called: string[] }[] | null = null
function allCountries() {
  if (countries) return countries
  const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']
  const languages = [...new Set(['en', 'tr', globalThis.navigator?.language ?? 'en'])].map((language) => new Intl.DisplayNames([language], { type: 'region', fallback: 'none' }))
  countries = letters
    .flatMap((a) => letters.map((b) => a + b))
    .filter((code) => code !== 'UK')
    .map((code) => ({ code, called: [...languages.flatMap((l) => l.of(code) ?? []).map(fold), ...(SAID[code] ?? [])] }))
    .filter(({ called }) => called.length > 0)
  return countries
}
