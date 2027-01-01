/** Getting a recording from somebody's phone ready to be listened to. */

export const SOUND_FILES = 'audio/*,.mp3,.m4a,.wav,.flac,.ogg,.opus,.aac,.aif,.aiff'

/** Larger ones are made smaller first. Whoever listens takes 15 MB at most. */
const LARGEST = 14 * 1024 * 1024
/** All that a listener or a chord reader makes use of. */
const RATE = 16_000
const HEAD = 44
/** A song that is longer than that is a whole evening. */
const LONGEST_S = 15 * 60
/** What everybody who listens knows how to read. Anything else is written anew. */
const AS_IT_IS = /\.(mp3|m4a|wav)$/i

export class NoSound extends Error {}

/** A recording that can be sent. */
export interface Sound {
  sound: Blob
  name: string
  seconds: number
}

const NOT_SOUND = 'This file has no sound that the app can read. Try an MP3, M4A or WAV.'
const TOO_LONG = `This recording is longer than ${LONGEST_S / 60} minutes. Cut out the one song first.`

export async function readyToHear(file: File): Promise<Sound> {
  if (!file.size) throw new NoSound(NOT_SOUND)
  const length = await lengthOf(file)
  // Before it is read: a whole rehearsal would not fit into the memory of a phone.
  if (length !== null && length > LONGEST_S) throw new NoSound(TOO_LONG)
  if (length !== null && file.size <= LARGEST && AS_IT_IS.test(file.name)) return { sound: file, name: file.name, seconds: length }

  const rate = rateFor(length ?? 0)
  let heard: AudioBuffer
  try {
    heard = await new OfflineAudioContext(1, 1, rate).decodeAudioData(await file.arrayBuffer())
  } catch {
    throw new NoSound(NOT_SOUND)
  }
  if (heard.duration > LONGEST_S || HEAD + heard.length * 2 > LARGEST) throw new NoSound(TOO_LONG)
  const mono = new Float32Array(heard.length)
  for (let c = 0; c < heard.numberOfChannels; c++) {
    heard.getChannelData(c).forEach((v, i) => (mono[i]! += v / heard.numberOfChannels))
  }
  return { sound: new Blob([wavOf(mono, rate)], { type: 'audio/wav' }), name: `${file.name.replace(/\.\w+$/, '')}.wav`, seconds: heard.duration }
}

/** As good as it can be, for its length. The notes of a long song are still all in it. */
export const rateFor = (seconds: number): number => Math.min(RATE, Math.floor((LARGEST - HEAD) / 2 / (seconds + 1)))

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

/** What phones and recorders call their files says nothing about the song. */
const NO_NAME = /^(?:(?:new |my |voice |audio |sound |screen ?)?(?:recordings?|rec|audio|aud|voice|memo|track|take|sound|file|untitled|rehearsal|prova|kayıt|yeni kayıt|ses kaydı|ses|ptt|dji|zoom|ste|whatsapp audio|download)(?!\p{L}))?[\s\d._:()+-]*(?:wa\d+|at [\d.: ]+(?:[ap]m)?)?[\s\d._()-]*$/iu

/** What a song may be called, by the name of its file: "03 - Nobody - Blue Lamp (live).mp3". Empty when that says nothing. */
export function titleFromFile(name: string): string {
  const bare = name.replace(/\.\w{2,5}$/, '').replace(/_+/g, ' ').replace(/\s+/g, ' ').trim()
  const parts = bare.split(/\s+[-–—]\s+/).map((part) => part.trim()).filter((part) => !NO_NAME.test(part))
  return (parts.at(-1) ?? '').replace(/^(?:0\d[.\s-]*|\d{1,2}[.-]\s*)(?=\p{L})/u, '').slice(0, 200)
}

/** One channel, 16 bits. */
export function wavOf(samples: Float32Array, rate: number): ArrayBuffer {
  const out = new DataView(new ArrayBuffer(HEAD + samples.length * 2))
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
  samples.forEach((v, i) => out.setInt16(HEAD + i * 2, Math.max(-1, Math.min(1, v)) * 0x7fff, true))
  return out.buffer
}
