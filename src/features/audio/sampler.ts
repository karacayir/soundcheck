import type { Piece } from './grooves'
import samples from './samples.json'

/**
 * Plays recorded instruments. Each is one file of sounds in a row, and
 * `samples.json` says where every sound starts. `scripts/samples/build.py`
 * makes both.
 *
 * Decoders put a little silence in front of an MP3, and not all the same
 * amount. Each file therefore opens with a tick, and all places count from it.
 */

/** How hard it was hit, start, length, and the gain that makes it as loud as the others. */
type Hit = [hard: number, start: number, length: number, gain: number]
/** The key, how many cents it is off, and then the same. */
type Tone = [key: number, cents: number, start: number, length: number, gain: number]

const INDEX = samples as unknown as {
  drums: Record<string, Partial<Record<Piece | 'click', Hit[]>>>
  pitched: Record<string, Tone[]>
}

interface Recording {
  sound: AudioBuffer
  tick: number
}

/** What to play where a kit does not have the piece. */
const INSTEAD: Partial<Record<Piece, Piece>> = { ride: 'hat', bell: 'ride', pedal: 'hat', mid: 'low' }
/** Closing the hat stops it ringing. */
const CLOSES = new Set<Piece>(['hat', 'pedal', 'open'])

/** Placed in front of `out`, so that a sound can be stopped early. */
interface Sounding {
  source: AudioBufferSourceNode
  level: GainNode
}

export class Sampler {
  private recordings = new Map<string, Promise<Recording>>()
  private ready = new Map<string, Recording>()
  private turns = new Map<string, number>()
  private sounding = new Set<Sounding>()
  private openHat: Sounding | null = null

  /** Fetches and decodes these instruments, and forgets the others: decoded, each takes a few megabytes. */
  async load(names: string[]): Promise<void> {
    for (const name of this.recordings.keys()) {
      if (names.includes(name)) continue
      this.recordings.delete(name)
      this.ready.delete(name)
    }
    await Promise.all(
      names.map(async (name) => {
        let wanted = this.recordings.get(name)
        if (!wanted) this.recordings.set(name, (wanted = fetchRecording(name)))
        try {
          const recording = await wanted
          if (this.recordings.get(name) === wanted) this.ready.set(name, recording)
        } catch {
          // Offline before the first download. Ask again next time; the click has its own sound until then.
          if (this.recordings.get(name) === wanted) this.recordings.delete(name)
        }
      }),
    )
  }

  /** False when the recording is not here yet. */
  click(ctx: BaseAudioContext, out: AudioNode, time: number, force: number, pitch: number): boolean {
    return this.hit(ctx, out, 'percussion', 'click', time, force, pitch) !== null
  }

  drum(ctx: BaseAudioContext, out: AudioNode, kit: string, piece: Piece, time: number, force: number): void {
    if (CLOSES.has(piece) && this.openHat) {
      fade(this.openHat, time, 0.012)
      this.openHat = null
    }
    const played =
      this.hit(ctx, out, kit, piece, time, force) ??
      this.hit(ctx, out, 'percussion', piece, time, force) ??
      (INSTEAD[piece] ? this.hit(ctx, out, kit, INSTEAD[piece], time, force) : null)
    if (piece === 'open') this.openHat = played
  }

  private hit(
    ctx: BaseAudioContext, out: AudioNode, kit: string, piece: Piece | 'click', time: number, force: number, pitch = 1,
  ): Sounding | null {
    const recording = this.ready.get(kit)
    const all = INDEX.drums[kit]?.[piece]
    if (!recording || !all) return null
    // The softest layer that was hit at least this hard.
    const hard = Math.min(...all.map(([h]) => h).filter((h) => h >= Math.min(force - 0.1, 1)), 1)
    const [, start, length, gain] = this.next(`${kit} ${piece} ${hard}`, all.filter(([h]) => h === hard))
    return this.play(ctx, out, recording, { time, start, length, rate: pitch, gain: gain * force })
  }

  note(
    ctx: BaseAudioContext, out: AudioNode, name: string, key: number, time: number, seconds: number, force: number, cut?: number,
  ): void {
    const recording = this.ready.get(name)
    const all = INDEX.pitched[name]
    if (!recording || !all) return
    const nearest = all.reduce((best, tone) => (Math.abs(tone[0] - key) < Math.abs(best[0] - key) ? tone : best))[0]
    const [, cents, start, length, gain] = this.next(`${name} ${nearest}`, all.filter((tone) => tone[0] === nearest))
    const rate = 2 ** ((key - nearest - cents / 100) / 12)
    this.play(ctx, out, recording, { time, start, length, rate, gain: gain * force, hold: seconds, cut })
  }

  /** The recordings of one sound take turns: the same one twice in a row sounds like a machine. */
  private next<T>(name: string, takes: T[]): T {
    const turn = this.turns.get(name) ?? 0
    this.turns.set(name, turn + 1)
    return takes[turn % takes.length]!
  }

  private play(
    ctx: BaseAudioContext,
    out: AudioNode,
    { sound, tick }: Recording,
    how: { time: number; start: number; length: number; rate: number; gain: number; hold?: number; cut?: number | undefined },
  ): Sounding {
    const source = ctx.createBufferSource()
    source.buffer = sound
    source.playbackRate.value = how.rate
    const level = ctx.createGain()
    level.gain.value = how.gain
    if (how.cut) {
      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = how.cut
      source.connect(filter).connect(level).connect(out)
    } else source.connect(level).connect(out)
    source.start(how.time, tick + how.start, how.length)

    const one = { source, level }
    this.sounding.add(one)
    source.onended = () => {
      this.sounding.delete(one)
      level.disconnect()
    }
    if (how.hold !== undefined && how.hold < how.length / how.rate) fade(one, how.time + how.hold, 0.03)
    return one
  }

  /** Nothing that was already planned is to sound after this. */
  silence(time: number): void {
    for (const one of this.sounding) fade(one, time, 0.02)
    this.openHat = null
  }
}

function fade({ source, level }: Sounding, time: number, seconds: number): void {
  level.gain.setTargetAtTime(0, time, seconds)
  source.stop(time + seconds * 6)
}

async function fetchRecording(name: string): Promise<Recording> {
  const answer = await fetch(`${import.meta.env.BASE_URL}samples/${name}.mp3`)
  if (!answer.ok) throw new Error(`${name}: ${answer.status}`)
  // An offline context may decode before the first tap; a real one would start suspended.
  const sound = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await answer.arrayBuffer())
  return { sound, tick: findTick(sound) }
}

function findTick(sound: AudioBuffer): number {
  const start = sound.getChannelData(0).subarray(0, Math.floor(0.16 * sound.sampleRate))
  let at = 0
  for (let i = 1; i < start.length; i++) if (Math.abs(start[i]!) > Math.abs(start[at]!)) at = i
  return at / sound.sampleRate
}

/** The click before its recording is there. */
export function beep(ctx: BaseAudioContext, out: AudioNode, time: number, pitch: number, force: number): void {
  const osc = ctx.createOscillator()
  osc.type = 'square'
  osc.frequency.value = 1200 * pitch
  const level = ctx.createGain()
  level.gain.setValueAtTime(force * 0.3, time)
  level.gain.exponentialRampToValueAtTime(0.0001, time + 0.045)
  osc.connect(level).connect(out)
  osc.start(time)
  osc.stop(time + 0.06)
}
