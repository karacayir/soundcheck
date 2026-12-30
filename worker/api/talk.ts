import type { Said, Turn } from '../../src/features/talk/turns.ts'
import { TOOLS } from '../../src/features/talk/tools.ts'
import { askGemini, eachEvent, object, reach, string } from './models.ts'
import { sound } from './listen.ts'

/**
 * The chat next to a song. The model only says what should be done: the app
 * does it, on the phone, as changes that somebody still has to save. It comes
 * back here with how that went, and with all that was said before, since
 * nothing of it is kept on the server.
 */
const HOW = `You are the band's assistant inside Soundcheck, an app with the charts of a band that plays covers. You sit next to one song, on the phone or the laptop of one of its musicians. They talk to you about the song and ask you to change it. You change it with the tools.

What you do:
- When they ask for a change, make it right away with the tools, then say what you did. Do not ask for permission: everything you do is marked on the page, they can undo it, and the band only gets it when they press Save. Ask back only if you truly cannot tell what they mean, and then ask one short question.
- The song below is always as it is right now. Once you were told that a change was made, it is in there: do not make it again, and tell them that you did it.
- Do all of what they ask, in as few calls as you can, several in one go where they do not depend on each other. Change nothing that they did not ask for.
- Sections are named by the id in brackets. "The second chorus" is the second section of that kind in the order they are played. A section may go by a name of the band's own.
- Bars are counted from 1 in each section.
- When they ask what is played somewhere, first look at the song below. If it is about the recording and not in there, use listen. If it is about how the song goes elsewhere, use look_up. Say it when you are not sure.
- Chords that were looked up or guessed may be wrong. Say so when they matter to the question.
- If they want something the tools cannot do, say so in one sentence.

How you write: like a bandmate, in the language they write in, plain and short, one or two sentences, no greeting, no lists unless they ask for one, no markdown. Call sections by their names, never by their ids. Never tell them which tool you used. Do not write out words of the song that are not in it already: where the song has none, they are found with the app's search or typed by the band.`

interface Step {
  type: string
  [more: string]: unknown
}
interface Event {
  event_type?: string
  index?: number
  step?: Step
  delta?: { type?: string; text?: string; arguments?: string; signature?: string }
  error?: { message?: string }
}

const stepsOf = (turn: Turn): Step[] =>
  turn.from === 'person' ? [{ type: 'user_input', content: [{ type: 'text', text: turn.text }] }]
  : turn.from === 'app' ? (turn.kept as Step[])
  : turn.results.map(({ id, name, said }) => ({ type: 'function_result', name, call_id: id, result: [{ type: 'text', text: said }] }))

/** What the app gets, a line for each thing: `say` while it is being written, every `call`, and at the end what to send along next time. */
export async function talk(key: string, song: string, turns: Turn[]): Promise<ReadableStream<Uint8Array>> {
  const response = await reach(key, {
    name: 'The assistant',
    input: turns.flatMap(stepsOf),
    think: 'low',
    patience: 60_000,
    more: {
      system_instruction: `${HOW}\n\nThe song as it is now, with everything that was changed so far:\n\n${song}`,
      tools: TOOLS.map((tool) => ({ type: 'function', ...tool })),
      stream: true,
    },
  })
  return response.body!.pipeThrough(new TextDecoderStream()).pipeThrough(asLines()).pipeThrough(new TextEncoderStream())
}

export function asLines(): TransformStream<string, string> {
  const steps: Step[] = []
  const written: string[] = []
  return eachEvent<Event>(({ event_type, index = 0, step, delta, error }, out) => {
    const tell = (said: Said) => out.enqueue(`${JSON.stringify(said)}\n`)
    if (event_type === 'error' || error) return out.error(new Error(error?.message ?? 'The assistant stopped.'))
    if (event_type === 'step.start' && step) steps[index] = { ...step }
    const now = steps[index]
    if (event_type === 'step.delta' && now) {
      if (delta?.type === 'text' && delta.text) {
        written[index] = (written[index] ?? '') + delta.text
        tell({ say: delta.text })
      } else if (delta?.type === 'arguments_delta') written[index] = (written[index] ?? '') + (delta.arguments ?? '')
      else if (delta?.signature) now['signature'] = delta.signature
    }
    if (event_type === 'step.stop' && now) {
      if (now.type === 'model_output') now['content'] = [{ type: 'text', text: written[index] ?? '' }]
      if (now.type === 'function_call') {
        now['arguments'] = JSON.parse(written[index] || '{}')
        tell({ call: { id: String(now['id']), name: String(now['name']), arguments: now['arguments'] as Record<string, unknown> } })
      }
    }
    if (event_type === 'interaction.completed') tell({ kept: steps.filter(Boolean) })
  })
}

const ANSWER = object({ answer: string('for a musician, in a few sentences. Times as M:SS. Never quote the words of the song.') })

/** Listens to the performance again, for one question. */
export async function listenFor(key: string, video: string, song: string, question: string, from: number | null, to: number | null): Promise<string> {
  const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
  const where = from === null ? '' : ` You hear the part from ${clock(from)}${to === null ? ' to the end' : ` to ${clock(to)}`}.`
  const text = `Listen to this recording for a band that plays this song, and answer their question. Go only by what you hear, and say so when you cannot tell.${where}\n\nHow the song goes, as far as they know:\n${song}\n\nTheir question: ${question}`
  return (await askGemini<{ answer: string }>(key, [sound({ video }, from, to)], { text, schema: ANSWER, think: 'low', patience: 60_000 })).answer
}

export async function lookUp(key: string, question: string): Promise<string> {
  const text = `Answer this for a band that plays covers. Look it up, in more than one place if they disagree, and say how sure it is.\n\n${question}`
  return (await askGemini<{ answer: string }>(key, [], { text, schema: ANSWER, search: true, think: 'low' })).answer
}
