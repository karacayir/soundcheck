import type { Known, Sheet, Written } from '../../src/features/adding/types.ts'
import { askGemini, list, object, string } from './models.ts'

/**
 * A shop lets everybody hear thirty seconds of a record, so most bars of a song
 * are never heard. What is played there comes from what is known about the song:
 * two models look it up, and a third question lays that over the bars that were
 * counted. How well each way does is measured in docs/ADDING.md.
 */
const KNOWN = object({
  key: string('of the record, such as Am or Eb'),
  tempo: { type: 'integer', description: 'beats per minute as a band counts it' },
  meter: string('such as 4/4 or 6/8'),
  sections: list(
    object({
      label: string('Intro, Verse, Pre-chorus, Chorus, Bridge, Solo, Outro'),
      bars: list(string()),
      note: string('what differs in later ones, mostly empty'),
    }),
  ),
})
const ABOUT = `A band wants to play a cover of a song. Say how it goes: its key, tempo and metre, and the chords of every kind of section it has, as they are usually played on the record. Look it up if you can, in more than one place, since many chord sheets are wrong or in another key.
One string for each bar with a space between chords in one bar, such as "Am" or "C G/B". Write a round that repeats once. Give the bars their real length: a chord that is held for two bars is two bars. Never quote the words of the song.`

/** `thorough` finds more, in three times the time. */
export function known(key: string, song: { title: string; artist: string; version: string }, thorough: boolean): Promise<Known> {
  const text = `${ABOUT}\n\nThe song: "${song.title}"${song.artist ? ` by ${song.artist}` : ''}${song.version ? `\nThe band goes by this performance: ${song.version}. Where its chords are known to differ from the record, give those.` : ''}`
  return askGemini<Known>(key, [], { text, schema: KNOWN, search: true, think: 'low', thorough, patience: thorough ? 45_000 : 30_000 })
}

const WRITTEN = object({
  sections: list(object({ n: { type: 'integer' }, bars: list(string()), known: { type: 'boolean' } })),
})
const WRITE = `You write chord charts for a band that plays covers. Below is a song as the band will play it: its sections with their number of bars, and for some bars the chords that were heard in the recording. "?" is a bar that nobody has heard yet.
Write the chords of every section, for the band to start from. Use what you know about this song and how it is usually played. Everything heard is right, also about the key: if you know the song in another key, move your chords to the key that was heard. Verses go like verses and choruses like choruses. Where you do not know a section, write what fits this song best: never leave a bar without a chord.
One string for each bar, with a space between chords in one bar, such as "Am" or "C G/B". When a section goes round in the same bars, write them once and stop: they are repeated to its end. Otherwise write as many as the section has.
"known": whether you know that this is played there, and are not guessing.`

/** Chords for every bar of a chart that has holes in it. */
export function write(key: string, { title, artist, version, key: heard, tempo, meter, sections, known }: Sheet): Promise<Written> {
  const chart = sections.map(
    ({ label, song, bars, sung }, i) =>
      `${i + 1}. ${label}${song ? `, from another song: ${song}` : ''}, ${bars.length} bars\n   heard: | ${bars.map((bar) => bar || '?').join(' | ')} |${sung.length ? `\n   sung: ${sung.map((line) => `bar ${line.bar} "${line.words}"`).join(', ')}` : ''}`,
  )
  const found = known.map(
    (k, i) => `${'ABCDEFGH'[i]}${k.song ? `, about ${k.song}, which is part of this medley` : ''}: key ${k.key}, ${k.tempo}, ${k.meter}\n${k.sections.map((s) => `${s.label}: | ${s.bars.join(' | ')} |${s.note ? ` (${s.note})` : ''}`).join('\n')}`,
  )
  const text = [
    WRITE,
    `The song: "${title}" by ${artist}${version ? `, ${version}` : ''}\nTempo ${tempo ?? 'unknown'}, ${meter}, key heard: ${heard ?? 'unknown'}`,
    chart.join('\n'),
    ...(found.length ? [`What others found out about the record. They may be wrong, about the key too:\n${found.join('\n\n')}`] : []),
  ].join('\n\n')
  return askGemini<Written>(key, [], { text, schema: WRITTEN })
}
