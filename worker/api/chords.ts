import type { ChordsAnswer, HeardChords } from '../../src/features/adding/types.ts'
import { ask, askFor } from './http.ts'

/**
 * Whoever reads chords, beats and the key from sound. The app knows only this
 * much about it. To use another service, or a model of our own, write another
 * one of these and return it from `chordReader`.
 */
export interface ChordReader {
  /** Takes in a file, sent as a form with a `file` in it, and says where it can be heard. */
  upload(form: BodyInit, type: string): Promise<string>
  /** Whether an address is one that `upload` gave out. */
  isOurs(url: URL): boolean
  start(audio: string): Promise<string>
  result(id: string): Promise<ChordsAnswer>
}

export const chordReader = (keys: { WAVESPEED_API_KEY?: string }): ChordReader | null => (keys.WAVESPEED_API_KEY ? ace(keys.WAVESPEED_API_KEY) : null)

/* ------------------------------------------- ACE Music Score Transcription -- */

interface Prediction {
  id: string
  status: string
  outputs?: AceSheet | AceSheet[]
}
export interface AceSheet {
  chords: Array<{ chord: string; start: number; end: number }>
  beats: number[]
  downbeats: number[]
  keys?: Array<{ key: string; start: number; end: number }>
}

function ace(key: string): ChordReader {
  const API = 'https://api.wavespeed.ai/api/v3'
  const headers = { Authorization: `Bearer ${key}` }
  const NAME = 'The chord reader'
  return {
    async upload(body, type) {
      const { data } = await askFor<{ data: { download_url: string } }>(NAME, `${API}/media/upload/binary`, {
        method: 'POST', body, headers: { ...headers, 'Content-Type': type }, patience: 120_000,
        // Passing a file on while it still arrives needs this.
        duplex: 'half',
      } as RequestInit)
      return data.download_url
    },
    isOurs: (url) => /(^|\.)(wavespeed\.ai|cloudfront\.net)$/.test(url.hostname),
    async start(audio) {
      const { data } = await askFor<{ data: Prediction }>(NAME, `${API}/ace-music/score-transcription`, {
        method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ audio }),
      })
      return data.id
    },
    async result(id) {
      const response = await ask(NAME, `${API}/predictions/${encodeURIComponent(id)}/result`, { headers })
      const { data } = (await response.json()) as { data: Prediction }
      if (data.status === 'failed') return { state: 'failed' }
      const sheet = Array.isArray(data.outputs) ? data.outputs[0] : data.outputs
      return data.status === 'completed' && sheet ? { state: 'done', heard: fromAce(sheet) } : { state: 'working' }
    },
  }
}

const QUALITY: Record<string, string> = {
  maj: '', min: 'm', dim: 'dim', aug: 'aug', maj7: 'maj7', min7: 'm7', '7': '7', dim7: 'dim7', hdim7: 'm7b5', minmaj7: 'mMaj7',
  maj6: '6', min6: 'm6', '9': '9', maj9: 'maj9', min9: 'm9', '11': '11', '13': '13', sus2: 'sus2', sus4: 'sus4', '7sus4': '7sus4', '5': '5', '1': '',
}
const STEPS: Record<string, number> = { '2': 2, b3: 3, '3': 4, '4': 5, b5: 6, '5': 7, '#5': 8, b6: 8, '6': 9, b7: 10, '7': 11 }
const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
const pitch = (note: string) => (SHARP.includes(note) ? SHARP.indexOf(note) : FLAT.indexOf(note))

/** `B:min7`, `C:maj/3` → `Bm7`, `C/E`. */
export function chordFromAce(label: string): string {
  const [, root, quality = 'maj', bass] = label.match(/^([A-G][#b]?)(?::([^/]+))?(?:\/(.+))?$/) ?? []
  if (!root) return 'N.C.'
  const names = root.includes('b') ? FLAT : SHARP
  const step = bass === undefined ? undefined : STEPS[bass]
  return root + (QUALITY[quality] ?? (quality.startsWith('min') ? 'm' : '')) + (step === undefined ? '' : `/${names[(pitch(root) + step) % 12]}`)
}

export function fromAce({ chords, beats, downbeats, keys = [] }: AceSheet): HeardChords {
  // Of several, the one that lasts.
  const [main] = [...keys].sort((a, b) => b.end - b.start - (a.end - a.start))
  const [, tonic, mode] = main?.key.match(/^([A-G][#b]?):(\w+)$/) ?? []
  return {
    chords: chords.map(({ chord, start, end }) => ({ from: start, to: end, symbol: chordFromAce(chord) })),
    beats,
    downs: downbeats,
    key: tonic ? tonic + (mode!.startsWith('min') ? 'm' : '') : null,
  }
}
