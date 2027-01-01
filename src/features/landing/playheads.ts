import { reducedMotion } from '@/design/dust/clock'
import { engine } from '@/features/audio/engine'
import type { Playhead } from '@/features/audio/playhead'

const now = () => performance.now() / 1000

/**
 * The song goes round without a sound, so that the page shows what it does
 * before anybody has asked for it. As soon as the band plays, this is where the
 * band is, and when it stops, it goes on from there. Nothing ever jumps.
 */
export class Loop implements Playhead {
  private at: number
  private read = now()

  constructor(
    private beats: number,
    readonly cue: number,
    private bpm: () => number,
    /** Where it begins, when it is only a part of the song. */
    private from = 0,
  ) {
    this.at = cue
  }

  get playing(): boolean {
    return engine.playing || !reducedMotion()
  }

  get position(): { spb: number } {
    return { spb: 60 / this.bpm() }
  }

  get beat(): number | null {
    if (!this.playing) return null
    const time = now()
    // Until the first beat is heard, it waits where it is.
    const heard = engine.playing ? (engine.beat ?? this.at) : null
    // The band may have stopped outside of the part that goes round.
    const into = this.at - this.from + ((time - this.read) * this.bpm()) / 60
    this.at = heard ?? this.from + (((into % this.beats) + this.beats) % this.beats)
    this.read = time
    return this.at
  }

  /** From the top, for somebody who sees it for the first time. */
  rewind(): void {
    this.at = this.cue
    this.read = now()
  }

  poll(): void {
    engine.poll()
  }

  subscribe(listener: () => void): () => void {
    return engine.subscribe(listener)
  }
}

/** For what is not on the screen. It costs nothing there. */
export const RESTING: Playhead = { playing: false, position: null, cue: 0, beat: null, poll() {}, subscribe: () => () => {} }
