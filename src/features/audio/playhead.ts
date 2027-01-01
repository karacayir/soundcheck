import { createContext, useContext } from 'react'
import { engine } from './engine'

/**
 * Where the music is. Everything that is drawn in time with a song reads it
 * from here: in the app that is the engine, which also makes the sound. On the
 * landing page it may be a loop that nobody hears, or how far somebody scrolled.
 */
export interface Playhead {
  readonly playing: boolean
  /** How long a beat takes, in seconds. Null when nobody can tell, as when a finger moves it. */
  readonly position: { spb: number } | null
  /** Where play begins, while nothing plays. */
  readonly cue: number
  /** The beat that is heard now, with its fraction. Null while stopped or counting in. */
  readonly beat: number | null
  /** Called in every frame while it plays. */
  poll(): void
  subscribe(listener: () => void): () => void
}

export const PlayheadContext = createContext<Playhead>(engine)
export const usePlayhead = () => useContext(PlayheadContext)
