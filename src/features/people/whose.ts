import { useEffect, useState } from 'react'
import { isAnothers, moveBand, nowAt } from '@/content'
import { findAddress, type Found } from '@/content/sync'
import { useAccount } from '@/features/account/account'
import { explain } from '@/lib/backend'
import { createStore, useStore } from '@/lib/store'

const answers = createStore<Record<string, { found: Found | null; at: number }>>({})
const GOOD_FOR_MS = 60_000

/** Undefined while nobody knows. Somebody who has moved is written down, so that `nowAt` leads there. */
export function useWhose(address: string | null): { found: Found | null | undefined; problem: string } {
  const { userId, profile } = useAccount()
  // With an account there is more to see, and more again with a profile.
  const as = `${userId ?? 'out'}${profile ? '+' : ''}`
  const found = useStore(answers, (all) => (address === null ? undefined : all[`${as}:${address}`]))
  const [problem, setProblem] = useState('')

  useEffect(() => {
    if (address === null || Date.now() - (answers.get()[`${as}:${address}`]?.at ?? 0) < GOOD_FOR_MS) return
    let gone = false
    findAddress(address).then(
      (found) => {
        const to = found?.slug ?? address
        if (to !== address) moveBand(address, to)
        // Kept for where they are, or two answers could send somebody back and forth.
        answers.set((all) => ({ ...all, [`${as}:${to}`]: { found, at: Date.now() } }))
        if (!gone) setProblem('')
      },
      (error: unknown) => !gone && setProblem(explain(error)),
    )
    return () => {
      gone = true
    }
  }, [address, as])

  return { found: found?.found, problem }
}

/** Is there somebody else by now where a band used to be? Only for the next visit: this one is on its way already. */
export function lookAgain(address: string): void {
  findAddress(address).then(
    (found) => found && found.slug !== nowAt(address) && isAnothers(address),
    () => {},
  )
}
