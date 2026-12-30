import { useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/backend'
import { unaccented } from '@/lib/latin'
import { createStore, useStore } from '@/lib/store'
import { instrumentOf } from './instruments'

/** What comes after the domain: /<address>. People and bands choose from the same ones. */
export const SHORTEST = 2
export const LONGEST = 30

/** The same as the database makes of a name (see `slug_of` in the migrations). */
export const addressOf = (name: string, longest = LONGEST): string =>
  unaccented(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-/, '')
    .slice(0, longest)
    .replace(/-$/, '')

/** While somebody types. A dash at the end can still be followed by something. */
export function typeAddress(typed: string): string {
  const address = addressOf(typed)
  return address && address.length < LONGEST && /[^\p{L}\p{N}]$/u.test(typed) ? `${address}-` : address
}

const fitting = (addresses: string[]): string[] => [...new Set(addresses.map((a) => addressOf(a)))].filter((a) => a.length >= SHORTEST).slice(0, 8)

/** What somebody could be called, the likeliest first. More than are shown, since some are taken. */
export function forPerson(first: string, last: string, instruments: readonly string[]): string[] {
  const full = `${first} ${last}`.trim()
  if (!addressOf(full)) return []
  const plays = instruments[0] ? instrumentOf(instruments[0]).id : 'music'
  return fitting([full, first, `${first} ${plays}`, full.replaceAll(' ', ''), `${last} ${first}`, `${full} ${plays}`, `${full} 2`, `${full} 3`])
}
/** What the database makes of a name when nobody chooses can be longer. */
export const madeFor = (name: string): string => addressOf(name, 50)
export function forBand(name: string): string[] {
  if (!addressOf(name)) return []
  return fitting([name, `${name} band`, `the ${name}`, name.replaceAll(' ', ''), `${name} music`, `${name} live`, `${name} 2`, `${name} 3`])
}

export type Standing = 'free' | 'yours' | 'taken'

/** What was asked before. A minute later somebody else can have taken it. */
const asked = createStore<Record<string, { state: Standing; at: number }>>({})
/** How often everything was forgotten: then what is on screen is asked about again. */
const forgotten = createStore(0)
const GOOD_FOR_MS = 60_000
const TYPED_MS = 160

/** Whose each of them is. Not there yet: it is being looked up, or there is no connection. */
export function useStanding(wanted: readonly string[], band?: string): { of: (address: string) => Standing | undefined; failed: boolean } {
  const all = useStore(asked)
  const times = useStore(forgotten)
  const [failed, setFailed] = useState(false)
  const key = JSON.stringify([band ?? '', ...wanted.filter((a) => a.length >= SHORTEST && !a.endsWith('-'))])

  useEffect(() => {
    const [band, ...addresses] = JSON.parse(key) as string[]
    const mark = (address: string) => `${band}:${address}`
    const open = addresses.filter((a) => Date.now() - (asked.get()[mark(a)]?.at ?? 0) > GOOD_FOR_MS)
    if (!open.length) return
    let gone = false
    const timer = setTimeout(async () => {
      try {
        const { data, error } = await (await supabase()).rpc('check_addresses', { wanted: open, band: band || undefined })
        if (error) throw error
        const at = Date.now()
        asked.set((now) => ({ ...now, ...Object.fromEntries(data.map((row) => [mark(row.address), { state: row.state as Standing, at }])) }))
        if (!gone) setFailed(false)
      } catch {
        // It is looked at again when it is stored, so nobody has to wait here.
        if (!gone) setFailed(true)
      }
    }, TYPED_MS)
    return () => {
      gone = true
      clearTimeout(timer)
    }
  }, [key, times])

  return useMemo(() => ({ of: (address: string) => all[`${band ?? ''}:${address}`]?.state, failed }), [all, band, failed])
}
/** After somebody took one: what was free may not be any more. */
export function forgetStanding(): void {
  asked.set({})
  forgotten.set((n) => n + 1)
}
