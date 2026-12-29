/** After this long it has come round to a small difference. */
const TAKES_S = 0.4
/** Farther apart than this, the sound was interrupted. */
const APART_S = 0.08

/**
 * The time of the sound, without its steps. An audio clock only moves on when
 * the next piece of sound is due, on some phones 40 times a second, and
 * whatever is drawn by it moves in the same steps. This one runs evenly in
 * between and stays with it. Everything in seconds.
 */
export class EvenClock {
  private offset: number | null = null
  private last = 0

  read(audio: number, now: number): number {
    const offset = audio - now
    if (this.offset === null || Math.abs(offset - this.offset) > APART_S) this.offset = offset
    else this.offset += (offset - this.offset) * (1 - Math.exp(-Math.max(0, now - this.last) / TAKES_S))
    this.last = now
    return now + this.offset
  }
}
