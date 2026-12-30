import type { Song } from '@/content/types'
import { isUnchecked } from '@/features/adding/unchecked'

const listed = new Intl.ListFormat('en', { type: 'conjunction' })
const kindOf = (label: string) => label.replace(/\s+\d+$/, '')
/** Anything else is a name, such as that of another song in a medley. */
const PART = /(intro|verse|chorus|bridge|solo|interlude|outro|break|breakdown|instrumental|hook|refrain|riff|coda|ending|build|drop|vamp|section|part)$/i
/** Every kind of part once: "the verses, intro and outro" says more than nine names do. */
const each = (labels: string[]) => {
  const kinds = labels.map(kindOf)
  const [parts, names] = [[...new Set(kinds)].filter((kind) => PART.test(kind)), [...new Set(kinds)].filter((kind) => !PART.test(kind))]
  const said = parts.map((kind) => kind.toLowerCase() + (kinds.filter((k) => k === kind).length > 1 ? (/(s|x|ch)$/.test(kind) ? 'es' : 's') : ''))
  return `${said.length ? 'the ' : ''}${listed.format([...said, ...names])}`
}

/** What the app says about a song before anybody asks: where it has it from, and what is worth a look. */
export function openingOf(song: Song): string {
  if (!isUnchecked(song)) return `Tell me what to change in ${song.title}, or ask me anything about it.`
  if (!song.structure.length) return `There is nothing in ${song.title} yet. Tell me its parts and chords, and I write them down.`
  if (!song.structure.some((s) => s.chords)) return `Nobody could look up the chords of ${song.title} yet. Tell me what you play, and I write it down.`
  const { unheard = {}, version } = song.links
  const from = `I wrote this down from ${version ? (version.startsWith('the ') ? version : `the performance you picked, ${version}`) : 'the record'}. Nobody has checked it yet.`
  const guessed = song.structure.filter((s) => unheard[s.id] === 'guess').map((s) => s.label)
  // Of several parts of a kind, the worst of them says how it is.
  const known = song.structure.filter((s) => unheard[s.id] === 'known' && !guessed.some((label) => kindOf(label) === kindOf(s.label))).map((s) => s.label)
  const all = song.structure.every((s) => unheard[s.id])
  const about = [
    known.length ? (all && !guessed.length ? 'I could not hear the chords clearly, so all of them are looked up.' : `The chords of ${each(known)} are looked up, not heard.`) : '',
    guessed.length ? `For ${each(guessed)} I had to guess, so look there first.` : '',
    !known.length && !guessed.length ? 'I heard the chords of every part in it.' : '',
  ]
  return [from, ...about].filter(Boolean).join(' ')
}

/** Things to ask for that make sense for this very song. */
export function ideasFor(song: Song): string[] {
  const labels = song.structure.map((s) => s.label)
  const last = labels.findLast((label) => /chorus/i.test(label))
  const solo = labels.find((label) => /solo|interlude/i.test(label))
  return [
    ...(isUnchecked(song) && song.structure.length ? ['What should I check first?'] : []),
    ...(solo ? [`Take out the ${solo.toLowerCase()}`] : labels.length > 1 ? [`Take out the ${labels[0]!.toLowerCase()}`] : []),
    ...(last ? ['Add a drum break before the last chorus', 'Last chorus up a half step'] : []),
  ].slice(0, 3)
}
