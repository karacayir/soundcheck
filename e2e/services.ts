import type { BrowserContext } from '@playwright/test'

/**
 * Everybody that the app asks about a new song, and what they say about one
 * that does not exist: "Blue Lamp", 40 bars at 120 beats a minute.
 */
const LINES = ['Paper kites above the harbour', 'Seven boats and none of them mine', 'Turn the lamp around', 'Turn it back again']
const FORM = [['Intro', 4, []], ['Verse 1', 8, [1, 2]], ['Chorus', 8, [3, 4]], ['Verse 2', 8, [1, 2]], ['Chorus', 8, [3, 4]], ['Outro', 4, []]] as const
const LOOPS: Record<string, string[]> = { Intro: ['A:min'], Verse: ['A:min', 'F:maj', 'C:maj', 'G:maj'], Chorus: ['F:maj', 'G:maj', 'A:min', 'A:min'], Outro: ['A:min'] }
const BAR = 2
const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`

function parts(pace = 1) {
  let at = 0
  return FORM.map(([label, bars, sung]) => {
    const from = at
    at += bars * BAR * pace
    return { label, from: clock(from), note: '', sung: sung.map((n, i) => ({ n, at: clock(from + (i * bars * BAR * pace) / sung.length) })) }
  })
}
const SYNCED = parts().flatMap((part) => part.sung.map(({ n, at }) => `[0${at}0] ${LINES[n - 1]}`)).join('\n')
function heard(from: number, to: number) {
  const bars = FORM.flatMap(([label, bars]) => Array.from({ length: bars }, (_, i) => LOOPS[label.replace(/ \d$/, '')]![i % LOOPS[label.replace(/ \d$/, '')]!.length]!))
  const times = (step: number) => Array.from({ length: 80 / step }, (_, i) => i * step).filter((t) => t >= from && t < to).map((t) => t - from)
  const name = (label: string) => label.replace(':min', 'm').replace(':maj', '')
  return {
    chords: bars.map((chord, i) => ({ symbol: name(chord), from: i * BAR - from, to: (i + 1) * BAR - from })).filter((c) => c.to > 0 && c.from < to - from),
    beats: times(BAR / 4), downs: times(BAR), key: 'Am',
  }
}

const picture = 'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA='
export const RECORD = { id: 'recordaaaaa', title: 'Nobody - Blue Lamp (Official Video)', channel: 'Nobody', seconds: 80, art: picture }
export const LIVE = { id: 'liveaaaaaaa', title: 'Nobody - Blue Lamp, live at the harbour', channel: 'Somebody', seconds: 100, art: picture }

/** What the chat answers: a function that it wants called, or words. */
export type Reply = Array<{ say: string } | { call: { name: string; arguments: Record<string, unknown> } }>
/** What it was told: the song as it is, and everything that was said. */
export interface Told {
  song: string
  turns: Array<{ from: string; text?: string; results?: Array<{ name: string; said: string }> }>
}

export async function services(context: BrowserContext, { slow = 0 } = {}) {
  const state = {
    asked: [] as string[],
    /** What the chat says next, one entry for every time that it is asked. */
    replies: [] as Reply[],
    told: [] as Told[],
    /** The chat thinks for as long as this is on. */
    thinks: false,
    /** These answer that they are busy. */
    busy: new Set<string>(),
    /** Whoever listens has not begun yet. */
    hold: false,
    /** A recording is still on its way for as long as this is on. */
    sends: false,
    knows: true,
    wait: slow,
  }
  await context.route('https://itunes.apple.com/**', (route) => route.fulfill({ json: { results: [] }, headers: { 'access-control-allow-origin': '*' } }))
  await context.route('https://lrclib.net/**', (route) =>
    route.fulfill({ json: state.knows ? [{ duration: 80, plainLyrics: `${LINES.slice(0, 2).join('\n')}\n\n${LINES.slice(2).join('\n')}`, syncedLyrics: SYNCED }] : [], headers: { 'access-control-allow-origin': '*' } }),
  )
  await context.route((url) => url.hostname === 'localhost' && url.pathname.startsWith('/api/'), async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const what = `${request.method() === 'GET' ? '' : 'POST '}${url.pathname.slice(5)}`
    state.asked.push(what)
    if (request.headers()['authorization'] !== 'Bearer token-1') return route.fulfill({ status: 403, json: { message: 'Only members of the band can add songs. Are you signed in?' } })
    if (state.busy.has(what)) return route.fulfill({ status: 429, json: { message: 'It is busy. Try again in a moment.' } })
    if (state.wait) await new Promise((resolve) => setTimeout(resolve, state.wait))
    const q = url.searchParams.get('q') ?? ''
    switch (what) {
      case 'songs':
        return route.fulfill({ json: { songs: state.knows && /blue|lamp/i.test(q) ? [{ title: 'Blue Lamp', artist: 'Nobody', seconds: 80 }, { title: 'Blue Lamp', artist: 'Another Band', seconds: 200 }] : [] } })
      case 'meant':
        return route.fulfill({ json: { title: 'Blue Lamp', artist: 'Nobody', by: 'Nobody', version: /live|harbour/i.test(q) ? 'Live at the harbour' : '' } })
      case 'others':
        return route.fulfill({ json: { others: [] } })
      case 'known':
        return route.fulfill({ json: { key: 'Am', tempo: 120, meter: '4/4', sections: [{ label: 'Intro', bars: ['Am', 'Dm'], note: '' }, { label: 'Verse', bars: ['Am', 'F', 'C', 'G'], note: '' }] } })
      case 'POST write': {
        const { sections } = request.postDataJSON() as { sections: Array<{ label: string; bars: string[] }> }
        return route.fulfill({ json: { sections: sections.map(({ label, bars }, i) => ({ n: i + 1, bars: label === 'Outro' ? ['E7'] : bars.map((bar) => bar || 'Dm'), known: label !== 'Outro' })) } })
      }
      case 'POST talk': {
        state.told.push(request.postDataJSON() as Told)
        while (state.thinks) await new Promise((resolve) => setTimeout(resolve, 50))
        const reply = state.replies.shift() ?? [{ say: 'All right.' }]
        const lines = reply.map((part, i) => ('call' in part ? { call: { id: `c${state.told.length}-${i}`, ...part.call } } : part))
        return route.fulfill({ contentType: 'text/plain', body: [...lines, { kept: [{ type: 'model_output', content: [] }] }].map((line) => JSON.stringify(line)).join('\n') + '\n' }).catch(() => {})
      }
      case 'POST ask':
        return route.fulfill({ json: { answer: 'The guitar begins alone.' } })
      case 'videos':
        return route.fulfill({ json: { videos: /live/i.test(q) ? [LIVE] : [RECORD, LIVE] } })
      case 'video':
        return route.fulfill({ json: LIVE })
      case 'clips':
        return route.fulfill({ json: { urls: ['https://x.dzcdn.net/a.mp3'], bpm: 120 } })
      case 'POST listen': {
        while (state.hold) await new Promise((resolve) => setTimeout(resolve, 50))
        const { source, clip } = request.postDataJSON() as { source: { video?: string }; clip: boolean }
        const body = clip ? { sung: [{ n: 3, at: '0:04.0' }, { n: 4, at: '0:12.0' }, { n: 1, at: '0:20.0' }, { n: 2, at: '0:28.0' }] } : { style: 'disco', parts: parts(source.video === LIVE.id ? 1.2 : 1) }
        return route.fulfill({ contentType: 'text/plain', body: JSON.stringify(body) }).catch(() => {})
      }
      case 'POST chords':
        return route.fulfill({ json: { id: (request.postDataJSON() as { audio: string }).audio.includes('whole') ? 'whole' : 'clip' } })
      case 'chords':
        return route.fulfill({ json: { state: 'done', heard: url.searchParams.get('id') === 'whole' ? heard(0, 80) : heard(20, 50) } })
      case 'POST recording':
        while (state.sends) await new Promise((resolve) => setTimeout(resolve, 50))
        return route.fulfill({ json: { audio: 'https://files.wavespeed.ai/whole.wav' } }).catch(() => {})
    }
    return route.fulfill({ status: 404, json: { message: 'There is nothing here.' } })
  })
  return state
}

/** Silence, which is all that a file has to be here. */
export function recording(name = 'rehearsal.wav', seconds = 80): { name: string; mimeType: string; buffer: Buffer } {
  const rate = 8000
  const data = Buffer.alloc(seconds * rate, 128)
  const head = Buffer.alloc(44)
  head.write('RIFF', 0)
  head.writeUInt32LE(36 + data.length, 4)
  head.write('WAVEfmt ', 8)
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20)
  head.writeUInt16LE(1, 22)
  head.writeUInt32LE(rate, 24)
  head.writeUInt32LE(rate, 28)
  head.writeUInt16LE(1, 32)
  head.writeUInt16LE(8, 34)
  head.write('data', 36)
  head.writeUInt32LE(data.length, 40)
  return { name, mimeType: 'audio/wav', buffer: Buffer.concat([head, data]) }
}
