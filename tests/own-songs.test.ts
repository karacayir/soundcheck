import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError } from '../src/features/adding/api'
import { describe as say } from '../src/features/adding/Filling'
import type { Gathered, Helpers } from '../src/features/adding/gather'
import { forgetSound, gatherSound, hearingSaid, keepSound, type Sent } from '../src/features/adding/recorded'
import { rateFor, titleFromFile } from '../src/features/adding/sound-file'

describe('the name of a file', () => {
  it('is the title, without what is around it', () => {
    const names = {
      'Valerie.mp3': 'Valerie',
      '03 - Nobody - Blue Lamp (live).mp3': 'Blue Lamp (live)',
      '01 Valerie.mp3': 'Valerie',
      '1. Valerie.m4a': 'Valerie',
      'blue_lamp_final.wav': 'blue lamp final',
      'Rehearsal - Valerie.m4a': 'Valerie',
      'Gece Yarısı.m4a': 'Gece Yarısı',
    }
    for (const [name, title] of Object.entries(names)) expect(titleFromFile(name), name).toBe(title)
  })
  it('keeps a number that belongs to it, and a word that only looks like a recorder', () => {
    for (const title of ['99 Problems', '7 Rings', 'Take On Me', 'Voices', 'Sound of Silence', 'Recording the Blues']) expect(titleFromFile(`${title}.mp3`)).toBe(title)
  })
  it('says nothing when a phone made it up', () => {
    for (const name of ['New Recording 12.m4a', 'Recording.m4a', 'REC001.mp3', 'Voice 001.m4a', 'AUD-20261231-WA0003.opus', '20261231_203011.m4a', 'WhatsApp Audio 2026-12-31 at 20.30.11.mp4', 'Track 01.wav', 'Kayıt 5.m4a', 'STE-000.wav', '.mp3']) {
      expect(titleFromFile(name), name).toBe('')
    }
  })
  it('fits where titles go', () => {
    expect(titleFromFile(`${'la '.repeat(200)}.mp3`).length).toBeLessThanOrEqual(200)
  })
})

it('makes a long song just as coarse as it has to be', () => {
  expect(rateFor(0)).toBe(16_000)
  expect(rateFor(300)).toBe(16_000)
  for (const seconds of [480, 700, 900]) {
    expect(rateFor(seconds)).toBeGreaterThanOrEqual(8000)
    expect(44 + rateFor(seconds) * seconds * 2).toBeLessThan(14 * 1024 * 1024)
  }
})

it('says how far a recording is, and never goes back', () => {
  const steps = [
    {}, { sent: 0.4 }, { sent: 0.99 }, { sent: 1 }, { sent: 1, heard: 0.5 }, { sent: 1, heard: 1 }, { sent: 1, heard: 1, chords: true },
  ].map((now) => hearingSaid({ heard: 0, chords: false, ...now }))
  expect(steps.map(({ said }) => said)).toEqual([
    'Sending the recording', 'Sending the recording, 40%', 'Sending the recording, 99%', 'Starting to listen', 'Listening to your recording, 50%',
    'Reading every chord. This can take a minute.', 'Reading every chord. This can take a minute.',
  ])
  expect(steps.map(({ done }) => done)).toEqual(steps.map(({ done }) => done).toSorted((a, b) => a - b))
  expect(steps.at(-1)!.done).toBeLessThan(1)
})

describe('listening to a recording', () => {
  const SONG = { title: 'Harbour Road', artist: '', seconds: 8 }
  const sound = { sound: new Blob(['x']), name: 'x.wav', seconds: 8 }
  const helpers = (own: Partial<Helpers> = {}): Helpers => ({
    words: vi.fn(async () => null),
    others: async () => [],
    known: async () => null as never,
    write: async () => null as never,
    videos: async () => [],
    clips: async () => null as never,
    listen: vi.fn(async () => JSON.stringify({ style: 'pop', parts: [{ label: 'Verse', from: '0:00.0', sung: [{ text: 'Walking down the harbour road', at: '0:00.0' }] }] })),
    chords: async () => 'job',
    chordsAnswer: async () => ({ state: 'done', heard: { key: 'Am', beats: Array.from({ length: 16 }, (_, i) => i / 2), downs: [0, 2, 4, 6], chords: [{ from: 0, to: 8, symbol: 'Am' }] } }) as never,
    pause: async () => {},
    ...own,
  })
  const hear = (ask: Helpers, { id = 'a', song = SONG, sent, signal = new AbortController().signal }: { id?: string; song?: typeof SONG; sent?: Sent; signal?: AbortSignal } = {}) => {
    const now: Gathered[] = []
    const places: Sent[] = []
    return gatherSound({ id, song, seconds: 8, sent }, ask, (step) => now.push(step), (at) => places.push(at), signal).then((all) => ({ all, now, places }))
  }
  const upload = (how: typeof api.recording = async (_file, _name, onSent) => (onSent?.(0.5), 'https://x/a.wav')) => vi.spyOn(api, 'recording').mockImplementation(how)
  afterEach(() => {
    vi.restoreAllMocks()
    forgetSound('a')
  })

  it('gives a song, and says where it can be heard again', async () => {
    upload()
    keepSound('a', sound)
    const ask = helpers()
    const { all, now, places } = await hear(ask)
    expect(all).toMatchObject({ parts: 'there', chords: 'there', failed: [], words: 'none' })
    expect(all.problem).toBeUndefined()
    expect(all.song!.chart.sections.length).toBeGreaterThan(0)
    expect(now.some(({ sent }) => sent === 0.5)).toBe(true)
    expect(places).toHaveLength(1)
    // A song of their own has no words that anybody could know.
    expect(ask.words).not.toHaveBeenCalled()
    await hear(ask, { song: { ...SONG, artist: 'Nobody' } })
    expect(ask.words).toHaveBeenCalledTimes(1)
  })

  it('does not send it twice within the hour', async () => {
    const sending = upload()
    expect((await hear(helpers(), { sent: { audio: 'https://x/a.wav', at: Date.now() - 60_000 } })).all.parts).toBe('there')
    expect(sending).not.toHaveBeenCalled()
    keepSound('a', sound)
    await hear(helpers(), { sent: { audio: 'https://x/a.wav', at: Date.now() - 2 * 3600_000 } })
    expect(sending).toHaveBeenCalledTimes(1)
  })

  it('tells what may work another time from what never will', async () => {
    const again = { song: null, failed: ['parts', 'chords'] }
    keepSound('a', sound)
    upload(async () => Promise.reject(new TypeError('The network gave up.')))
    expect((await hear(helpers())).all).toMatchObject(again)
    upload()
    expect((await hear(helpers({ listen: async () => Promise.reject(new ApiError('It is busy.', false)) }))).all).toMatchObject(again)
    expect((await hear(helpers({ chords: async () => Promise.reject(new ApiError('It is busy.', false)) }))).all).toMatchObject(again)

    expect((await hear(helpers({ listen: async () => '{}' }))).all).toMatchObject({ failed: [], problem: 'The app could not make out a song in this recording.' })
    // Nothing keeps files here, so after a restart it is gone.
    expect((await hear(helpers(), { id: 'gone' })).all).toMatchObject({ failed: [], problem: expect.stringContaining('Choose it once more') })
  })

  it('asks nobody to listen once it is not wanted any more', async () => {
    const stop = new AbortController()
    upload(async () => (stop.abort(), 'https://x/a.wav'))
    keepSound('a', sound)
    const ask = helpers()
    await hear(ask, { signal: stop.signal })
    expect(ask.listen).not.toHaveBeenCalled()
  })
})

describe('what the setlist says about it', () => {
  const got: Omit<Gathered, 'song'> = { style: null, video: null, heard: 0, words: 'none', parts: 'none', chords: 'none', failed: [] }
  const job = { way: 'recording', made: true, problem: '' } as const
  it('names the recording, and not the record', () => {
    expect(say({ ...job, state: 'working', got: null }).said).toBe('Sending the recording')
    expect(say({ ...job, state: 'partly', got: { ...got, failed: ['parts'] } })).toMatchObject({ again: true, said: expect.stringContaining('The recording could not be read just now. The app tries again by itself.') })
    expect(say({ ...job, state: 'done', got: { ...got, problem: 'It was lost.' } })).toMatchObject({ finished: true, again: false, said: 'Added, but empty. It was lost.' })
    expect(say({ ...job, state: 'done', got: { ...got, parts: 'there' } }).said).toBe('Added, without its words. Have a look before you rely on it.')
    expect(say({ ...job, state: 'done', got: { ...got, parts: 'there', words: 'there' } }).said).toBe('Added. Have a look before you rely on it.')
  })
  it('says the same as before about all others', () => {
    expect(say({ ...job, way: 'search', state: 'working', got: null }).said).toBe('Looking for the words')
    expect(say({ ...job, way: 'search', state: 'done', got }).said).toBe('Added. Nothing was found, so it is empty.')
    expect(say({ ...job, way: 'search', made: false, state: 'done', got: null }).said).toBe('Added')
  })
})
