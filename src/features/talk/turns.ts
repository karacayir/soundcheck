/** What the app and its server tell each other in the chat next to a song. */

/** One turn of the conversation, as the server gets all of them every time. */
export type Turn =
  | { from: 'person'; text: string }
  /** What the model said and asked for, the way it wants to read it again. Nobody else looks into this. */
  | { from: 'app'; kept: unknown[] }
  /** How that went. */
  | { from: 'tools'; results: Array<{ id: string; name: string; said: string }> }

/** One line of the answer. */
export type Said = { say: string } | { call: AskedFor } | { kept: unknown[] }

export interface AskedFor {
  id: string
  name: string
  arguments: Record<string, unknown>
}
