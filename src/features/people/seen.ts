import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAccount } from '@/features/account/account'
import { explain } from '@/lib/backend'
import { createStore, safeStorage, useStore } from '@/lib/store'

/**
 * Lists of people, bands and events. What was there the last time is on screen
 * at once, also without a connection, and is replaced when the database answers.
 */
const PREFIX = 'soundcheck:seen:'
const FRESH_MS = 30_000
/** Of the pages of other people and bands. The oldest ones go. */
const MOST = 40

interface Kept {
  at: number
  value: unknown
}
const all = createStore<Record<string, Kept>>({})

function keptOf(key: string): Kept | undefined {
  const here = all.get()[key]
  if (here) return here
  try {
    return (JSON.parse(safeStorage.read(PREFIX + key) ?? 'null') as Kept | null) ?? undefined
  } catch {
    return undefined
  }
}

function keep(key: string, value: unknown): void {
  const kept = { at: Date.now(), value }
  all.set((now) => ({ ...now, [key]: kept }))
  // What somebody typed is not looked for again tomorrow.
  if (key.includes('?')) return
  safeStorage.write(PREFIX + key, JSON.stringify(kept))
  const keys = safeStorage.keys().filter((k) => k.startsWith(PREFIX))
  if (keys.length <= MOST) return
  const byAge = keys.map((k) => ({ k, at: (JSON.parse(safeStorage.read(k) ?? '{}') as Partial<Kept>).at ?? 0 })).sort((a, b) => a.at - b.at)
  for (const { k } of byAge.slice(0, keys.length - MOST)) safeStorage.remove(k)
}

const running = new Map<string, Promise<void>>()

/** Was this here before, for whoever is here now? */
export function useHasSeen(key: string): boolean {
  const { userId, profile } = useAccount()
  return useMemo(() => Boolean(keptOf(`${userId ?? 'out'}${profile ? '+' : ''}:${key}`)?.value), [userId, profile, key])
}

/** `key` is null when there is nothing to ask for yet. */
export function useSeen<T>(
  key: string | null,
  fetch: () => Promise<T>,
): {
  value: T | undefined
  problem: string
  again: () => void
  /** Changes what is on screen, before or without asking again. */
  patch: (how: (value: T) => T) => void
} {
  const { userId, profile } = useAccount()
  // Everybody sees something else, and more of it with a profile than without.
  const own = key && `${userId ?? 'out'}${profile ? '+' : ''}:${key}`
  const before = useMemo(() => (own ? keptOf(own) : undefined), [own])
  const kept = useStore(all, (now) => (own ? now[own] : undefined)) ?? before
  const [problem, setProblem] = useState('')
  const [asked, setAsked] = useState(0)

  useEffect(() => {
    if (!own) return
    const before = keptOf(own)
    if (!asked && before && Date.now() - before.at < FRESH_MS) return
    let gone = false
    const now =
      running.get(own) ??
      fetch()
        .then((value) => keep(own, value))
        .finally(() => running.delete(own))
    running.set(own, now)
    now.then(
      () => !gone && setProblem(''),
      (error: unknown) => !gone && setProblem(explain(error)),
    )
    return () => {
      gone = true
    }
    // `fetch` is only what `own` stands for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [own, asked])

  const patch = useCallback(
    (how: (value: T) => T) => {
      const now = own && keptOf(own)
      if (now) keep(own, how(now.value as T))
    },
    [own],
  )
  return { value: kept?.value as T | undefined, problem, again: useCallback(() => setAsked((n) => n + 1), []), patch }
}
