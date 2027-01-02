import { useRef } from 'react'
import { align, between } from '@/features/song/merge'

/**
 * Bars and lines have no names, only places. When the fifth of them is taken
 * out, the sixth is the fifth, and still the same one: it moves up, and nothing
 * in it has changed. So each of them gets a name on the page, and keeps it.
 */
export function carried(names: readonly string[], old: readonly string[], now: readonly string[], fresh: () => string): string[] {
  // As many as there were: each of them is what became of the one in its place.
  if (old.length === now.length) return [...names]
  const pairs = align(old, now)
  const out = new Map(pairs.map(([a, b]) => [b, names[a]!]))
  for (const { a, b, gone, come } of between(pairs, old.length, now.length)) for (let i = 0; i < Math.min(gone, come); i++) out.set(b + i, names[a + i]!)
  return now.map((_, i) => out.get(i) ?? fresh())
}

/** A name for each of them that it keeps. `items` are what is in them. */
export function useNames(items: string[]): string[] {
  const made = useRef(0)
  const fresh = () => `${made.current++}`
  const is = useRef<{ items: string[]; names: string[] } | null>(null)
  const old = is.current
  if (!old) is.current = { items, names: items.map(fresh) }
  else if (old.items.join('\n') !== items.join('\n')) is.current = { items, names: carried(old.names, old.items, items, fresh) }
  return is.current!.names
}
