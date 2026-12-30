import { STYLE_IDS } from '../../src/features/audio/grooves.ts'
import type { Meant, OtherSong, SongLines, Source } from '../../src/features/adding/types.ts'
import { askGemini, asJson, list, object, streamGemini, string } from './models.ts'

/**
 * The model that listens to a performance and says what happens when. It gets
 * the words from us and answers with their numbers, so it can neither make any
 * up nor be stopped for writing them down.
 */
const SUNG = list(object({ n: { type: 'integer', description: 'number of the line, 0 for words that are not in the list' }, at: string('when its first word is sung, M:SS.s') }))
const PARTS = object({
  style: { type: 'string', enum: STYLE_IDS, description: 'what the drums and the bass play' },
  parts: list(
    object({
      label: string('Intro, Verse 1, Pre-chorus, Chorus, Bridge, Solo, Interlude, Outro. Talking or Applause when nobody plays.'),
      song: string('only for a part of a medley that is taken from another song: the title of that song. Otherwise empty.'),
      from: string('when it begins, M:SS.s'),
      note: string('only what a band must know, in a few words: a stop, who plays the solo, another key. Mostly empty. Never quote the words.'),
      sung: SUNG,
    }),
  ),
})
const LINES = object({ sung: SUNG })

const WHOLE = `You listen for a band that is going to play this exact performance. Listen to the whole recording from start to end and write down its parts in the order they are played, without gaps, from the first note to the last: when each one begins, and which lines are sung in it.
A part is what a band calls one: an intro, a verse, a pre-chorus, a chorus, a solo. A chorus that is played twice in a row is two parts. Where nobody sings for four bars or more is a part of its own. Go only by what you hear. This recording may leave lines out, repeat them more often or put them in another order than the list. It may also go over into other songs and come back: each time is a part of its own, with the title of that song.
Times are to a tenth of a second. Answer with the numbers of the lines, never with their words.`
const CLIP = `Below are the lines of a song, each different line once, numbered. Listen to this short clip of it and write down every line that is sung, in the order it is sung, each time it is sung, with the moment its first word starts, to a tenth of a second. Go only by what you hear. Answer with numbers and times, not with words.`

/** `from` and `to`: only this part of a video, in seconds. */
export const sound = (source: Source, from: number | null = null, to: number | null = null) =>
  'video' in source
    ? {
        type: 'video',
        uri: `https://www.youtube.com/watch?v=${source.video}`,
        processing: { type: 'static', fps: 0.5, content_layers: ['audio'], ...(from === null ? {} : { start_offset: `${from}s` }), ...(to === null ? {} : { end_offset: `${to}s` }) },
      }
    : { type: 'audio', uri: source.audio, mime_type: /\.m4a(\?|$)/.test(source.audio) ? 'audio/mp4' : 'audio/mpeg' }

/** The answer while it is being written: JSON that is not finished yet. */
export function listen(key: string, source: Source, songs: SongLines[], clip: boolean): Promise<ReadableStream<Uint8Array>> {
  let n = 0
  const listed = songs.map(({ title, lines }) => `${songs.length > 1 ? `${title}\n` : ''}${lines.map((line) => `${(n += 1)}. ${line}`).join('\n')}`).join('\n\n')
  const words = n ? `\n\nThe lines of ${songs.length > 1 ? 'the songs in it' : 'the song'}, each different line once:\n${listed}` : '\n\nNobody knows the words. Leave "sung" empty.'
  // It hears just as well without thinking about it first, in a quarter of the time.
  return streamGemini(key, [sound(source), { type: 'text', text: (clip ? CLIP : WHOLE) + words }], { response_format: asJson(clip ? LINES : PARTS) })
}

const MEANT = object({
  title: string('the title of the song alone, empty when it is not about a song'),
  artist: string('who is known for the song'),
  by: string('who performs it here, as a setlist would say. The same as artist for the record.'),
  version: string('which performance, such as Live at the Grammys 2014. Empty for the record, or when none is meant.'),
})

/** "Add the Get Lucky from the Grammys", or the title of a video. */
export async function understand(key: string, text: string): Promise<Meant> {
  const question = `A musician looks for a song with these words, which may be a request or the title of a video. Which song by whom is it, and which performance of it, if they mean one? If the performance is by somebody else, still give the artist who is known for the song.\n\n${text}`
  return askGemini<Meant>(key, [], { text: question, schema: MEANT, patience: 15_000 })
}

const OTHERS = object({ others: list(object({ title: string(), artist: string('who is known for it') }), 'empty when it is only the song itself') })

/** What else is played in a performance: whoever listens needs the words of those songs too. */
export async function songsIn(key: string, song: OtherSong, performance: string): Promise<OtherSong[]> {
  const question = `A band wants to play "${song.title}"${song.artist ? ` by ${song.artist}` : ''} the way it was played in this performance: ${performance}.
Which other songs are in that same performance: as a medley, mixed in, or quoted for more than a line or two? Look it up when it is a known performance, such as at an awards show. Name every one of them that is reported, and none that is not. Most performances have none.`
  return (await askGemini<{ others: OtherSong[] }>(key, [], { text: question, schema: OTHERS, search: true, think: 'low', patience: 15_000 })).others
}
