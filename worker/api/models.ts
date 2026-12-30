import { ask, Refused } from './http.ts'

/** The models that the app asks. None of them keeps anything that it is asked. */

const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/interactions'
/** Fast, and it can listen. */
const QUICK = 'gemini-helium'
/** Finds more on the web, and takes three times as long. */
const THOROUGH = 'gemini-4-neon'
/** For when one of them is busy, down, or no longer there. Google keeps this name for whatever is its newest. */
const STAND_IN = 'gemini-flash-latest'

export type Schema = Record<string, unknown>
/** An object in which nothing may be missing. */
export const object = (properties: Record<string, Schema>): Schema => ({ type: 'object', properties, required: Object.keys(properties) })
export const list = (items: Schema, description?: string): Schema => ({ type: 'array', items, ...(description ? { description } : {}) })
export const string = (description?: string): Schema => ({ type: 'string', ...(description ? { description } : {}) })

export interface Question {
  text: string
  schema: Schema
  /** May look things up. */
  search?: boolean
  think?: 'minimal' | 'low'
  /** Rather well than soon. */
  thorough?: boolean
  patience?: number
}

interface Asked {
  /** Who is said to have failed, when they do. */
  name: string
  input: unknown
  think?: 'minimal' | 'low'
  model?: string
  patience?: number
  more?: Record<string, unknown>
}

/** Asks Gemini, and another one of its models when the first one refuses. One that only takes too long is not worth twice the wait. */
export async function reach(key: string, { name, input, think = 'minimal', model = QUICK, patience = 120_000, more }: Asked): Promise<Response> {
  const from = (model: string, thinking_level: string) =>
    ask(name, GEMINI, {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json', 'Api-Revision': '2026-05-20' },
      body: JSON.stringify({ model, store: false, input, generation_config: { thinking_level }, ...more }),
      patience,
    })
  try {
    return await from(model, think)
  } catch (error) {
    if (!(error instanceof Refused) || error.status === 503) throw error
    // Not every model can do with less thinking than this.
    return from(STAND_IN, 'low')
  }
}

export const asJson = (schema: Schema) => ({ type: 'text', mime_type: 'application/json', schema })

interface Said {
  steps?: Array<{ type: string; content?: Array<{ text?: string }> }>
}
const textOf = ({ steps = [] }: Said) =>
  steps
    .filter((step) => step.type === 'model_output')
    .flatMap((step) => step.content ?? [])
    .map((part) => part.text ?? '')
    .join('')

export async function askGemini<T>(key: string, input: unknown[], { text, schema, search, think, thorough, patience = 30_000 }: Question): Promise<T> {
  const response = await reach(key, {
    name: 'The listener',
    input: [...input, { type: 'text', text }],
    think,
    patience,
    ...(thorough ? { model: THOROUGH } : {}),
    more: { response_format: asJson(schema), ...(search ? { tools: [{ type: 'google_search' }] } : {}) },
  })
  try {
    return JSON.parse(textOf((await response.json()) as Said)) as T
  } catch (error) {
    console.error('The listener wrote something that is no answer.', error)
    throw new Refused(502, 'The listener gave no answer.')
  }
}

interface Event {
  event_type?: string
  delta?: { type?: string; text?: string }
  error?: { message?: string }
}

/** Every event of a stream, as it was sent. */
export function eachEvent<T>(take: (event: T, out: TransformStreamDefaultController<string>) => void): TransformStream<string, string> {
  let rest = ''
  return new TransformStream({
    transform(chunk, out) {
      const lines = (rest + chunk).split('\n')
      rest = lines.pop()!
      for (const line of lines) {
        if (!line.startsWith('data:') || line.includes('[DONE]')) continue
        take(JSON.parse(line.slice(5)) as T, out)
      }
    },
  })
}

/** Out of a stream of events, the text in them. */
export const onlyText = (): TransformStream<string, string> =>
  eachEvent<Event>((event, out) => {
    if (event.event_type === 'error' || event.error) out.error(new Error(event.error?.message ?? 'The listener stopped.'))
    else if (event.delta?.type === 'text' && event.delta.text) out.enqueue(event.delta.text)
  })

/** The answer while it is being written, as plain text. */
export async function streamGemini(key: string, input: unknown, more: Record<string, unknown>): Promise<ReadableStream<Uint8Array>> {
  const response = await reach(key, { name: 'The listener', input, more: { ...more, stream: true } })
  return response.body!.pipeThrough(new TextDecoderStream()).pipeThrough(onlyText()).pipeThrough(new TextEncoderStream())
}
