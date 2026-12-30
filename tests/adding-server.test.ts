import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tidyTitle } from '../worker/api/catalogue'
import { chordFromAce, fromAce } from '../worker/api/chords'
import { answer, type Keys } from '../worker/api/index'
import { onlyText } from '../worker/api/models'
import { asLines } from '../worker/api/talk'

const KEYS: Keys = { GEMINI_API_KEY: 'g-secret', YOUTUBE_API_KEY: 'y-secret', WAVESPEED_API_KEY: 'w-secret' }
const member = async (token: string) => token === 'good'
const ask = (path: string, { body, token = 'good', keys = KEYS }: { body?: unknown; token?: string | null; keys?: Keys } = {}) =>
  answer(
    new Request(`https://band.example/api/${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
    keys,
    member,
  )
/** What was asked of the services outside, and what they answer. */
function outside(reply: (url: string) => Response) {
  const calls = vi.fn(async (url: string | URL | Request, _init?: RequestInit) => reply(String(url)))
  vi.stubGlobal('fetch', calls)
  return calls
}
afterEach(() => vi.unstubAllGlobals())

describe('who may ask', () => {
  it('turns away strangers before anything is asked at our expense', async () => {
    const calls = outside(() => Response.json({}))
    for (const token of [null, 'bad']) expect((await ask('songs?q=x', { token })).status).toBe(403)
    expect(calls).not.toHaveBeenCalled()
  })
  it('says what is missing when a key is', async () => {
    const response = await ask('videos?q=blue+lamp', { keys: {} })
    expect(response.status).toBe(503)
    expect(((await response.json()) as { message: string }).message).toContain('not set up')
  })
  it('does not ask again where the credit is used up', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    outside(() => Response.json({ code: 400, message: 'Insufficient credits. Please top up.' }, { status: 400 }))
    const response = await ask('chords', { body: { audio: 'https://cdnt-preview.dzcdn.net/a.mp3' } })
    // To the app, 503 means that trying again changes nothing.
    expect(response.status).toBe(503)
    expect(((await response.json()) as { message: string }).message).toContain('no credit left')
  })
  it('never tells a key, also when a service fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    outside(() => new Response('bad key g-secret', { status: 400 }))
    const response = await ask('meant?q=blue+lamp+live')
    expect(response.status).toBe(502)
    expect(await response.text()).not.toMatch(/secret/)
  })
})

describe('what may be listened to', () => {
  it('is a video, a preview from a shop, or a recording that we took in', async () => {
    const calls = outside(() => Response.json({ data: { id: 'job' } }))
    for (const audio of ['https://evil.example/a.mp3', 'http://cdn.dzcdn.net/a.mp3', 'https://dzcdn.net.evil.example/a.mp3', 'file:///etc/passwd', 'nonsense']) {
      expect((await ask('chords', { body: { audio } })).status, audio).toBe(400)
    }
    for (const video of ['short', '../../../etc', 'abcdefghij1&x']) expect((await ask('listen', { body: { source: { video }, songs: [] } })).status, video).toBe(400)
    expect(calls).not.toHaveBeenCalled()
    expect(await (await ask('chords', { body: { audio: 'https://cdnt-preview.dzcdn.net/a.mp3' } })).json()).toEqual({ id: 'job' })
  })
  it('refuses questions without sense, and addresses without anything', async () => {
    expect((await ask('songs?q=')).status).toBe(400)
    expect((await ask(`songs?q=${'x'.repeat(500)}`)).status).toBe(400)
    expect((await ask('listen', { body: { source: { video: 'abcdefghij1' }, songs: 'no' } })).status).toBe(400)
    for (const [path, body] of [['talk', { song: 'x', turns: [] }], ['talk', { song: 'x'.repeat(70_000), turns: [{}] }], ['ask', { question: '' }], ['ask', { question: 'x', song: 'x', video: '../x' }], ['write', { sections: 'no' }]] as const) expect((await ask(path, { body })).status, path).toBe(400)
    expect((await ask('talk', { body: { song: 'x'.repeat(500_000), turns: [{}] } })).status).toBe(413)
    expect((await ask('nothing')).status).toBe(404)
  })
})

/** A stream that is cut up in the wrong places. */
const inPieces = (text: string) =>
  new ReadableStream<string>({
    start(out) {
      for (let i = 0; i < text.length; i += 7) out.enqueue(text.slice(i, i + 7))
      out.close()
    },
  })
const read = async (stream: ReadableStream<string>) => {
  let text = ''
  for await (const piece of stream as unknown as AsyncIterable<string>) text += piece
  return text
}
const sent = (events: object[]) => events.map((event) => `event: x\ndata: ${JSON.stringify(event)}\n\n`).join('') + 'data: [DONE]\n\n'
const asked = (calls: ReturnType<typeof outside>) => calls.mock.calls.map(([, init]) => JSON.parse(init!.body as string) as Record<string, unknown>)
const answered = (answer: unknown) => Response.json({ steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'text', text: JSON.stringify(answer) }] }] })

describe('what is known about a song', () => {
  it('is looked up on the web by one of two models, and nothing is kept there', async () => {
    const known = { key: 'Am', tempo: 120, meter: '4/4', sections: [] }
    const calls = outside(() => answered(known))
    for (const thorough of ['', '&thorough=1']) expect(await (await ask(`known?title=Blue+Lamp&artist=Nobody${thorough}`)).json()).toEqual(known)
    const [quick, thorough] = asked(calls)
    expect(quick!['model']).not.toBe(thorough!['model'])
    for (const body of [quick!, thorough!]) expect(body).toMatchObject({ store: false, tools: [{ type: 'google_search' }] })
  })
  it('shows whoever fills a chart what was heard, and where nobody heard anything', async () => {
    const calls = outside(() => answered({ sections: [{ n: 1, bars: ['Am'], known: true }] }))
    const sheet = { title: 'Blue Lamp', artist: 'Nobody', version: '', key: 'Am', tempo: 120, meter: '4/4', sections: [{ label: 'Verse 1', bars: ['Am', '', 'C G'], sung: [{ bar: 2, words: 'Paper kites above' }] }], known: [{ key: 'Am', tempo: 120, meter: '4/4', sections: [{ label: 'Verse', bars: ['Am', 'F'], note: '' }] }] }
    expect(await (await ask('write', { body: sheet })).json()).toEqual({ sections: [{ n: 1, bars: ['Am'], known: true }] })
    const said = calls.mock.calls[0]![1]!.body as string
    expect(said).toContain('| Am | ? | C G |')
    expect(said).toContain('bar 2')
    expect(said).toContain('Verse: | Am | F |')
  })
})

describe('a model that does not answer', () => {
  beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}))
  const refusing = (statuses: number[], then: () => Response) => outside(() => (statuses.length ? new Response('no', { status: statuses.shift() }) : then()))
  it('is replaced by another one, whether it is busy, down or gone', async () => {
    for (const status of [429, 500, 503, 404]) {
      const calls = refusing([status], () => answered({ title: 'Blue Lamp', artist: 'Nobody', by: 'Nobody', version: '' }))
      expect(await (await ask('meant?q=blue+lamp')).json(), String(status)).toMatchObject({ title: 'Blue Lamp' })
      const [first, second] = asked(calls)
      expect([first!['model'] === second!['model'], second!['model']]).toEqual([false, 'gemini-flash-latest'])
    }
  })
  it('is replaced for listening and for the chat too', async () => {
    const stream = () => new Response(sent([{ event_type: 'step.delta', delta: { type: 'text', text: '{"parts":[]}' } }]))
    refusing([503], stream)
    expect(await (await ask('listen', { body: { source: { video: 'abcdefghij1' }, songs: [] } })).text()).toBe('{"parts":[]}')
    refusing([503], () => new Response(sent([{ event_type: 'interaction.completed' }])))
    expect((await ask('talk', { body: { song: 'x', turns: [{ from: 'person', text: 'hello' }] } })).status).toBe(200)
  })
  it('is an error that can be tried again when the other one does not answer either, or writes nonsense', async () => {
    refusing([503, 503], () => answered({}))
    expect((await ask('meant?q=blue+lamp')).status).toBe(502)
    refusing([429, 429], () => answered({}))
    expect((await ask('meant?q=blue+lamp')).status).toBe(429)
    outside(() => Response.json({ steps: [{ type: 'model_output', content: [{ text: 'Sorry, {' }] }] }))
    expect((await ask('known?title=Blue+Lamp')).status).toBe(502)
    outside(() => new Response('<html>'))
    expect((await ask('known?title=Blue+Lamp')).status).toBe(502)
  })
})

describe('the chat', () => {
  it('passes on what is said at once, every call when it is whole, and all of it for the next time', async () => {
    const events = sent([
      { event_type: 'step.start', index: 0, step: { type: 'thought' } },
      { event_type: 'step.delta', index: 0, delta: { type: 'thought_signature', signature: 'abc' } },
      { event_type: 'step.stop', index: 0 },
      { event_type: 'step.start', index: 1, step: { type: 'function_call', id: 'c1', name: 'remove_sections', arguments: {} } },
      { event_type: 'step.delta', index: 1, delta: { type: 'arguments_delta', arguments: '{"sections":' } },
      { event_type: 'step.delta', index: 1, delta: { type: 'arguments_delta', arguments: '["intro"]}' } },
      { event_type: 'step.stop', index: 1 },
      { event_type: 'step.start', index: 2, step: { type: 'model_output' } },
      { event_type: 'step.delta', index: 2, delta: { type: 'text', text: 'Took it ' } },
      { event_type: 'step.delta', index: 2, delta: { type: 'text', text: 'out.' } },
      { event_type: 'step.stop', index: 2 },
      { event_type: 'interaction.completed' },
    ])
    const lines = (await read(inPieces(events).pipeThrough(asLines()))).trim().split('\n').map((line) => JSON.parse(line) as unknown)
    const call = { id: 'c1', name: 'remove_sections', arguments: { sections: ['intro'] } }
    expect(lines).toEqual([
      { call }, { say: 'Took it ' }, { say: 'out.' },
      { kept: [{ type: 'thought', signature: 'abc' }, { type: 'function_call', ...call }, { type: 'model_output', content: [{ type: 'text', text: 'Took it out.' }] }] },
    ])
  })
  it('tells the model the song as it is now, and how its last wishes went', async () => {
    const calls = outside(() => new Response(sent([{ event_type: 'interaction.completed' }])))
    await (await ask('talk', { body: { song: '[intro] Intro', turns: [{ from: 'person', text: 'no intro' }, { from: 'app', kept: [{ type: 'thought', signature: 'abc' }] }, { from: 'tools', results: [{ id: 'c1', name: 'remove_sections', said: 'Done.' }] }] } })).text()
    const body = JSON.parse(calls.mock.calls[0]![1]!.body as string) as { system_instruction: string; input: Array<{ type: string }>; tools: unknown[]; store: boolean }
    expect(body.system_instruction).toContain('[intro] Intro')
    expect(body.input.map((step) => step.type)).toEqual(['user_input', 'thought', 'function_result'])
    expect(body.tools.length).toBeGreaterThan(10)
    expect(body.store).toBe(false)
  })
})

describe('what comes back', () => {
  it('passes on only the text of the listener, however it is cut up', async () => {
    const events = sent(['{"style":', '"pop"}'].map((text) => ({ event_type: 'step.delta', delta: { type: 'text', text } })))
    expect(await read(inPieces(events).pipeThrough(onlyText()))).toBe('{"style":"pop"}')
  })
  it('writes chords the way the band does', () => {
    const pairs = { 'C:maj': 'C', 'B:min7': 'Bm7', 'C:maj/3': 'C/E', 'Bb:maj/5': 'Bb/F', 'F#:hdim7': 'F#m7b5', N: 'N.C.', 'G:sus4': 'Gsus4', 'E:7/b7': 'E7/D' }
    for (const [theirs, ours] of Object.entries(pairs)) expect(chordFromAce(theirs), theirs).toBe(ours)
    expect(fromAce({ chords: [{ chord: 'A:min', start: 0, end: 2 }], beats: [0], downbeats: [0], keys: [{ key: 'C:major', start: 0, end: 5 }, { key: 'A:minor', start: 5, end: 60 }] })).toEqual({
      chords: [{ from: 0, to: 2, symbol: 'Am' }], beats: [0], downs: [0], key: 'Am',
    })
  })
  it('gives a title without what the shops add to it', () => {
    expect(tidyTitle('Blue Lamp (feat. Somebody) [Remastered 2011]')).toBe('Blue Lamp')
  })
})
