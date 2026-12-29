import { CHANNELS, Desk, type Channel, type Fader } from './desk'
import { Sampler } from './sampler'

/**
 * The transport.
 *
 * One AudioContext, one lookahead scheduler, one clock. A `setTimeout` loop
 * wakes every 25ms and schedules everything that falls inside the next 120ms
 * against the AudioContext's own clock — the "Tale of Two Clocks" pattern.
 * `setTimeout` jitter therefore never reaches the audio: it only decides *when
 * we think about* scheduling, never when a sound actually happens.
 *
 * The band plays recorded instruments, kept on the phone with the rest of the
 * app. The click does not wait for them: without its recording it beeps.
 */

export interface BeatEvent {
  /** AudioContext time this beat lands on. */
  time: number
  /** Beat index from the start of the chart. Negative during the count-in. */
  absBeat: number
  /** Bar index from the start of the chart. Negative during the count-in. */
  bar: number
  /** 0-based position within the bar. */
  beatInBar: number
  isCountIn: boolean
  /** Seconds per beat at this beat — voices use it to size their envelopes. */
  spb: number
}

export type Voice = (event: BeatEvent, ctx: AudioContext, into: Record<Channel, AudioNode>) => void

const LOOKAHEAD_MS = 25
const SCHEDULE_AHEAD_S = 0.12

export interface TransportOptions {
  bpm: number
  beatsPerBar: number
  /** Bars of click before bar 1. */
  countInBars: number
  /** Total bars in the chart; the band stops after them. 0 = run forever. */
  totalBars: number
}

export class AudioEngine {
  private ctx: AudioContext | null = null
  private desk: Desk | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  private ending: ReturnType<typeof setTimeout> | null = null
  private levels: Partial<Record<Fader, number>> = {}
  private room = 1

  private nextBeatTime = 0
  private absBeat = 0
  private voices = new Map<string, Voice>()
  /** Scheduled-but-not-yet-heard beats, so the UI playhead can lag correctly. */
  private queue: BeatEvent[] = []
  private listeners = new Set<() => void>()

  readonly sampler = new Sampler()
  playing = false
  position: BeatEvent | null = null

  options: TransportOptions = {
    bpm: 120,
    beatsPerBar: 4,
    countInBars: 1,
    totalBars: 0,
  }

  /* ------------------------------------------------------------ lifecycle -- */

  /** Must be called from a user gesture the first time. */
  async unlock(): Promise<AudioContext> {
    if (!this.ctx) {
      const Ctor: typeof AudioContext =
        window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      this.ctx = new Ctor({ latencyHint: 'interactive' })
      this.desk = new Desk(this.ctx)
      for (const fader of ['master', ...CHANNELS] as const) this.desk.set(fader, this.levels[fader] ?? 1)
      this.desk.setRoom(this.room)
    }
    if (this.ctx.state !== 'running') await this.ctx.resume()
    return this.ctx
  }

  get state(): AudioContextState | 'uninitialised' {
    return this.ctx?.state ?? 'uninitialised'
  }

  /** The clock beats are timed against, for visuals that decay between them. */
  get audioTime(): number {
    return this.ctx?.currentTime ?? 0
  }

  setLevel(fader: Fader, gain: number): void {
    this.levels[fader] = gain
    this.desk?.set(fader, gain)
  }

  setRoom(amount: number): void {
    this.room = amount
    this.desk?.setRoom(amount)
  }

  /** How loud a channel is right now, from 0 to 1. */
  loudness(fader: Fader): number {
    return this.desk?.level(fader) ?? 0
  }

  setVoice(id: string, voice: Voice | null): void {
    if (voice) this.voices.set(id, voice)
    else this.voices.delete(id)
  }

  configure(patch: Partial<TransportOptions>): void {
    this.options = { ...this.options, ...patch }
    this.emit()
  }

  /* ------------------------------------------------------------- playback -- */

  async start(): Promise<void> {
    const ctx = await this.unlock()
    if (this.playing) return

    if (this.ending) clearTimeout(this.ending)
    this.ending = null
    this.sampler.silence(ctx.currentTime)
    this.absBeat = -this.options.countInBars * this.options.beatsPerBar
    this.queue = []
    this.position = null
    // A beat of headroom so the very first hit is never clipped by scheduling.
    this.nextBeatTime = ctx.currentTime + 0.06
    this.playing = true
    this.timer = setInterval(() => this.tick(), LOOKAHEAD_MS)
    this.tick()
    this.emit()
  }

  stop(): void {
    // Also the last chord of a song that is already over.
    if (this.ctx) this.sampler.silence(this.ctx.currentTime)
    this.finish()
  }

  private finish(): void {
    if (this.timer) clearInterval(this.timer)
    if (this.ending) clearTimeout(this.ending)
    this.timer = null
    this.ending = null
    this.playing = false
    this.queue = []
    this.position = null
    this.emit()
  }

  async toggle(): Promise<void> {
    if (this.playing) this.stop()
    else await this.start()
  }

  private tick(): void {
    const ctx = this.ctx
    const desk = this.desk
    if (!ctx || !desk || !this.playing) return

    const { beatsPerBar, totalBars } = this.options
    const over = () => totalBars > 0 && this.absBeat >= totalBars * beatsPerBar

    while (!over() && this.nextBeatTime < ctx.currentTime + SCHEDULE_AHEAD_S) {
      const spb = 60 / Math.max(20, this.options.bpm)
      const isCountIn = this.absBeat < 0
      const bar = Math.floor(this.absBeat / beatsPerBar)
      const beatInBar = ((this.absBeat % beatsPerBar) + beatsPerBar) % beatsPerBar

      const event: BeatEvent = {
        time: this.nextBeatTime,
        absBeat: this.absBeat,
        bar,
        beatInBar,
        isCountIn,
        spb,
      }

      for (const voice of this.voices.values()) {
        try {
          voice(event, ctx, desk.inputs)
        } catch {
          /* one broken voice must never take the click down */
        }
      }
      this.queue.push(event)

      this.absBeat += 1
      this.nextBeatTime += spb
    }

    // The last chord may ring on, so this does not silence it the way a tap on stop does.
    if (over() && !this.ending) {
      this.ending = setTimeout(() => this.finish(), Math.max(0, this.nextBeatTime - ctx.currentTime) * 1000)
    }

    this.advancePlayhead(ctx.currentTime)
  }

  /** Moves `position` to the most recent beat that has actually been heard. */
  private advancePlayhead(now: number): void {
    let changed = false
    while (this.queue.length && this.queue[0]!.time <= now) {
      this.position = this.queue.shift()!
      changed = true
    }
    if (changed) this.emit()
  }

  /** Called from rAF so the playhead tracks smoothly between scheduler ticks. */
  poll(): void {
    if (this.playing && this.ctx) this.advancePlayhead(this.ctx.currentTime)
  }

  /* -------------------------------------------------------- subscriptions -- */

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private emit(): void {
    for (const listener of this.listeners) listener()
  }
}

export const engine = new AudioEngine()

// iOS suspends the context when the screen locks or the tab goes away. Come
// back to a live context rather than a silent one that looks like it is playing.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && engine.playing) void engine.unlock()
  })
}
