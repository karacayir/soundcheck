import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { keyOf } from '@/content'
import { justMade } from '@/features/adding/job'
import { explain } from '@/lib/backend'
import { useStore } from '@/lib/store'
import { changesOf, marksOf } from '../changes'
import { storiesOf } from '../stories'
import { drafts, EditSession, type EditState } from './session'

const nothing = () => () => {}

/** Turns editing on and off for the song on screen, and tells what was changed. */
export function useSongEditing(song: string, allowed: boolean) {
  const [session, setSession] = useState<EditSession | null>(null)
  const [opening, setOpening] = useState(false)
  const [problem, setProblem] = useState('')
  const state = useSyncExternalStore<EditState | null>(session?.state.subscribe ?? nothing, () => session?.state.get() ?? null)
  const current = useRef<EditSession | null>(null)
  const gone = useRef(false)

  const start = useCallback(async (): Promise<EditSession | null> => {
    if (current.current) return current.current
    setOpening(true)
    setProblem('')
    try {
      const opened = await EditSession.open(song, justMade(song))
      if (gone.current || current.current) {
        opened.close()
        return current.current
      }
      current.current = opened
      setSession(opened)
      return opened
    } catch (error) {
      setProblem(explain(error))
      return null
    } finally {
      setOpening(false)
    }
  }, [song])

  /** The song as it is now, also when this page has not been drawn again since. */
  const now = useCallback(() => current.current?.state.get().doc ?? (allowed ? drafts.get()[keyOf(song)]?.doc : undefined), [allowed, song])

  const stop = useCallback(() => {
    current.current?.close()
    current.current = null
    setSession(null)
  }, [])

  useEffect(() => {
    gone.current = false
    return () => {
      gone.current = true
      stop()
    }
  }, [stop])

  // Saved without a connection, in an app that was closed since: the first thing to take care of.
  useEffect(() => {
    const finish = () => {
      if (allowed && drafts.get()[keyOf(song)]?.wanted && !EditSession.onItsWay(song)) void start()
    }
    finish()
    window.addEventListener('online', finish)
    return () => window.removeEventListener('online', finish)
  }, [allowed, song, start])

  const draft = useStore(drafts, (all) => (allowed ? all[keyOf(song)] : undefined))
  const [before, after] = state ? [state.stored, state.doc] : [draft?.before, draft?.doc]
  const changes = useMemo(() => (before && after ? changesOf(before, after) : []), [before, after])
  /** The same, as somebody in the band would say it. */
  const stories = useMemo(() => (after ? storiesOf(changes, after) : []), [changes, after])
  const marks = useMemo(() => (session ? marksOf(changes, after!) : null), [session, changes, after])
  const theirs = state?.theirs
  /** What somebody else wants to have another way. */
  const clashes = useMemo(() => (theirs && after ? storiesOf(changesOf(theirs, after), after) : []), [theirs, after])

  return { session, state, opening, problem, start, stop, now, changes, stories, marks, clashes, waiting: Boolean(draft?.wanted) }
}

export type Editing = ReturnType<typeof useSongEditing>
