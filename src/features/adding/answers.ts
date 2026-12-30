import type { Known, Meant, OtherSong, Written } from './types.ts'

/**
 * What a model answers, as far as it makes sense. It is asked for a certain
 * form and nearly always keeps to it. When it does not, the part that is wrong
 * is left out, and nothing else has to know.
 */
type Loose = Record<string, unknown>
const isObject = (value: unknown): value is Loose => typeof value === 'object' && value !== null && !Array.isArray(value)
const objects = (value: unknown): Loose[] => (Array.isArray(value) ? value.filter(isObject) : [])
const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')
const texts = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v) => typeof v === 'string') : [])

/** Null when there is nothing in it that a chart could use. */
export function asKnown(answer: unknown): Known | null {
  if (!isObject(answer)) return null
  const sections = objects(answer['sections']).flatMap((s) => {
    const [label, bars] = [text(s['label']), texts(s['bars'])]
    return label && bars.length ? [{ label, bars, note: text(s['note']) }] : []
  })
  if (!sections.length) return null
  const meter = text(answer['meter'])
  const tempo = Number(answer['tempo'])
  return { key: text(answer['key']), tempo: Number.isFinite(tempo) ? tempo : 0, meter: /^\d+\/\d+$/.test(meter) ? meter : '4/4', sections }
}

export function asWritten(answer: unknown): Written | null {
  if (!isObject(answer)) return null
  const sections = objects(answer['sections']).flatMap((s) => {
    const [n, bars] = [Number(s['n']), texts(s['bars'])]
    return Number.isInteger(n) && bars.length ? [{ n, bars, known: s['known'] === true }] : []
  })
  return sections.length ? { sections } : null
}

export const asOthers = (answer: unknown): OtherSong[] =>
  objects(answer).flatMap((song) => (text(song['title']) ? [{ title: text(song['title']), artist: text(song['artist']) }] : []))

export const asMeant = (answer: unknown): Meant => {
  const { title, artist, by, version } = isObject(answer) ? answer : {}
  return { title: text(title), artist: text(artist), by: text(by), version: text(version) }
}
