/** Getting a recording from somebody's phone ready to be listened to. */

/** Larger ones are made smaller first. Whoever listens takes 15 MB at most. */
const LARGEST = 14 * 1024 * 1024
/** All that a listener or a chord reader makes use of. */
const RATE = 16_000
const LONGEST_S = 7 * 60

export class NoSound extends Error {}

export async function readyToHear(file: File): Promise<{ sound: Blob; name: string; seconds: number }> {
  if (file.size <= LARGEST) {
    const seconds = await lengthOf(file)
    if (seconds) return { sound: file, name: file.name, seconds }
  }
  const ctx = new OfflineAudioContext(1, 1, RATE)
  let heard: AudioBuffer
  try {
    heard = await ctx.decodeAudioData(await file.arrayBuffer())
  } catch {
    throw new NoSound('This file has no sound that the app can read. Try an MP3, M4A or WAV.')
  }
  if (heard.duration > LONGEST_S) throw new NoSound('This recording is longer than 7 minutes. Cut out the one song first.')
  const mono = new Float32Array(heard.length)
  for (let c = 0; c < heard.numberOfChannels; c++) {
    heard.getChannelData(c).forEach((v, i) => (mono[i]! += v / heard.numberOfChannels))
  }
  return { sound: new Blob([wavOf(mono, RATE)], { type: 'audio/wav' }), name: `${file.name.replace(/\.\w+$/, '')}.wav`, seconds: heard.duration }
}

/** In seconds, from the head of the file. Null when the browser cannot tell. */
function lengthOf(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const audio = new Audio()
    const address = URL.createObjectURL(file)
    const done = (seconds: number | null) => {
      clearTimeout(timer)
      URL.revokeObjectURL(address)
      resolve(seconds)
    }
    const timer = setTimeout(() => done(null), 4000)
    audio.preload = 'metadata'
    audio.onloadedmetadata = () => done(Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : null)
    audio.onerror = () => done(null)
    audio.src = address
  })
}

/** One channel, 16 bits. */
export function wavOf(samples: Float32Array, rate: number): ArrayBuffer {
  const out = new DataView(new ArrayBuffer(44 + samples.length * 2))
  const text = (at: number, word: string) => [...word].forEach((letter, i) => out.setUint8(at + i, letter.charCodeAt(0)))
  text(0, 'RIFF')
  out.setUint32(4, 36 + samples.length * 2, true)
  text(8, 'WAVEfmt ')
  out.setUint32(16, 16, true)
  out.setUint16(20, 1, true)
  out.setUint16(22, 1, true)
  out.setUint32(24, rate, true)
  out.setUint32(28, rate * 2, true)
  out.setUint16(32, 2, true)
  out.setUint16(34, 16, true)
  text(36, 'data')
  out.setUint32(40, samples.length * 2, true)
  samples.forEach((v, i) => out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 0x7fff, true))
  return out.buffer
}
