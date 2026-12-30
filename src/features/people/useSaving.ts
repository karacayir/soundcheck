import { useCallback, useEffect, useRef, useState } from 'react'
import { explain } from '@/lib/backend'

const AFTER_MS = 600

/**
 * Saving without a button: a moment after the last change, all of them at once,
 * one after the other. What did not arrive goes along with the next one.
 */
export function useSaving<P extends object>(write: (patch: P) => Promise<void>): { save: (patch: P) => void; /** Without waiting. False when it did not arrive. */ now: () => Promise<boolean>; state: 'resting' | 'saving' | 'saved'; problem: string } {
  const [state, setState] = useState<'resting' | 'saving' | 'saved'>('resting')
  const [problem, setProblem] = useState('')
  const waiting = useRef<P | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const chain = useRef<Promise<boolean>>(Promise.resolve(true))
  const latest = useRef(write)
  latest.current = write

  const now = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current)
    chain.current = chain.current.then(async () => {
      const patch = waiting.current
      if (!patch) return true
      waiting.current = null
      try {
        await latest.current(patch)
        setProblem('')
        setState(waiting.current ? 'saving' : 'saved')
        return true
      } catch (error) {
        waiting.current = { ...patch, ...(waiting.current as P | null) }
        setProblem(explain(error))
        setState('resting')
        return false
      }
    })
    return chain.current
  }, [])

  const save = useCallback(
    (patch: P) => {
      waiting.current = { ...waiting.current, ...patch } as P
      setState('saving')
      clearTimeout(timer.current)
      timer.current = setTimeout(() => void now(), AFTER_MS)
    },
    [now],
  )

  // "Saved" has been read by then.
  useEffect(() => {
    if (state !== 'saved') return
    const gone = setTimeout(() => setState('resting'), 1800)
    return () => clearTimeout(gone)
  }, [state])
  // Somebody who leaves the page is done typing.
  useEffect(() => () => void (waiting.current && now()), [now])

  return { save, now, state, problem }
}
