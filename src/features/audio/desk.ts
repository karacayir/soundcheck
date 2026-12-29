/**
 * The mixing desk: a fader per instrument, a room they all stand in, and a
 * limiter at the end, so that everything up at once does not crackle.
 */

export const CHANNELS = ['click', 'drums', 'bass', 'guitar', 'keys'] as const
export type Channel = (typeof CHANNELS)[number]
export type Fader = 'master' | Channel

/** What makes the instruments sit together with every fader in the same place, and where they stand. */
const PLACES: Record<Channel, { gain: number; pan: number; room: number }> = {
  click: { gain: 0.8, pan: 0, room: 0 },
  drums: { gain: 1, pan: 0, room: 0.16 },
  bass: { gain: 1, pan: 0, room: 0.02 },
  guitar: { gain: 1, pan: -0.32, room: 0.14 },
  keys: { gain: 1, pan: 0.32, room: 0.16 },
}

export class Desk {
  /** Where the instruments play into. */
  readonly inputs = {} as Record<Channel, GainNode>
  private faders = {} as Record<Fader, GainNode>
  private rooms = {} as Record<Channel, GainNode>
  private meters = {} as Record<Fader, AnalyserNode>
  private heard = new Float32Array(1024)

  constructor(private ctx: BaseAudioContext) {
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -4
    limiter.knee.value = 3
    limiter.ratio.value = 20
    limiter.attack.value = 0.002
    limiter.release.value = 0.12
    // It turns everything up a little by itself, and lets the very first moment of a hit through.
    const headroom = ctx.createGain()
    headroom.gain.value = 0.78
    limiter.connect(headroom).connect(ctx.destination)

    const master = (this.faders.master = ctx.createGain())
    master.connect(limiter)
    this.meters.master = this.meter(master)

    const room = ctx.createConvolver()
    room.buffer = roomSound(ctx)
    room.connect(master)

    for (const channel of CHANNELS) {
      const place = PLACES[channel]
      const input = (this.inputs[channel] = ctx.createGain())
      input.gain.value = place.gain
      const fader = (this.faders[channel] = ctx.createGain())
      input.connect(fader)
      this.meters[channel] = this.meter(fader)
      if (place.pan === 0) fader.connect(master)
      else {
        const pan = ctx.createStereoPanner()
        pan.pan.value = place.pan
        fader.connect(pan).connect(master)
      }
      const send = (this.rooms[channel] = ctx.createGain())
      send.gain.value = place.room
      if (place.room > 0) fader.connect(send).connect(room)
    }
  }

  set(fader: Fader, gain: number): void {
    this.faders[fader].gain.setTargetAtTime(gain, this.ctx.currentTime, 0.012)
  }

  /** How much of the room is heard, 1 being normal. */
  setRoom(amount: number): void {
    for (const channel of CHANNELS) this.rooms[channel].gain.setTargetAtTime(PLACES[channel].room * amount, this.ctx.currentTime, 0.05)
  }

  /** How loud a channel is right now, after its fader: 0 to 1, in steps as the ear hears them. */
  level(fader: Fader): number {
    this.meters[fader].getFloatTimeDomainData(this.heard)
    let peak = 0
    for (const value of this.heard) peak = Math.max(peak, Math.abs(value))
    return Math.max(0, Math.min(1, 1 + (20 * Math.log10(peak + 1e-6)) / 42))
  }

  private meter(node: AudioNode): AnalyserNode {
    const meter = this.ctx.createAnalyser()
    meter.fftSize = 1024
    node.connect(meter)
    return meter
  }
}

/** A small room, made of noise that dies away: no recording needed. */
function roomSound(ctx: BaseAudioContext): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * 0.9)
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate)
  for (let side = 0; side < 2; side++) {
    const data = buffer.getChannelData(side)
    let soft = 0
    for (let i = 0; i < length; i++) {
      const t = i / ctx.sampleRate
      // The walls take the treble first.
      const dark = Math.min(0.9, 0.35 + t)
      soft = soft * dark + (Math.random() * 2 - 1) * (1 - dark)
      data[i] = t < 0.008 ? 0 : soft * Math.exp(-t * 7)
    }
  }
  return buffer
}
