import { STYLE_IDS } from '../audio/grooves.ts'

/**
 * What can be asked for in the chat. The server tells the model about these,
 * and the app carries them out (see `do.ts`), so a new ability is an entry
 * here and a function of the same name there.
 */
export interface Tool {
  name: string
  description: string
  parameters: { type: 'object'; properties: Record<string, object>; required: string[] }
}

const text = (description: string) => ({ type: 'string', description })
const count = (description: string) => ({ type: 'integer', description })
const many = (description: string) => ({ type: 'array', items: { type: 'string' }, description })
const tool = (name: string, description: string, properties: Record<string, object>, required: string[] = []): Tool => ({ name, description, parameters: { type: 'object', properties, required } })

const SECTION = text('id of the section, as in the chart')
const BARS = 'bars between |, such as "| Am | C G | F | % |". Several chords in a bar are spread over it evenly, unless dots hold them: "| Am . . C |" changes on the last beat. % is the bar before again.'
const AFTER = text('id of the section that it comes after, or "start"')

export const TOOLS = [
  tool('set_song', 'Changes facts about the whole song. Give only what changes.', {
    title: text('the title'),
    artist: text('who plays it'),
    tempo: count('beats per minute'),
    meter: text('such as 4/4, 3/4 or 6/8'),
    key: text('What the key is called, such as Am. It moves no chords: use transpose for that.'),
    feel: { type: 'string', enum: ['straight', 'swing', 'shuffle', 'halftime', 'double'] },
    groove: { type: 'string', enum: STYLE_IDS, description: 'what the drums and the bass play' },
    count_in: count('bars that are counted in, 0 to 2'),
    length: text('M:SS'),
    notes: text('what the band has to know about the whole song. Replaces what is there.'),
  }),
  tool('transpose', 'Moves chords to another key. Of the whole song, unless sections are given.', {
    to_key: text('the new key, such as G or Em'),
    semitones: count('or how far, up or down'),
    sections: many('ids, only for a part of the song, such as a last chorus that goes up'),
  }),
  tool('change_section', 'Changes a section. Give only what changes.', {
    section: SECTION,
    label: text('its new name'),
    chords: text(`all of its chords, in as many bars as it should have: ${BARS}`),
    words: text('all of its words, a line for each line that is sung. Empty takes them away.'),
    note: text('a short note under its name, such as "sax solo" or "drums stop". Empty takes it away.'),
    repeat: count('how many times it is played'),
  }, ['section']),
  tool('add_section', 'Adds a section. Without chords it gets those of a section with the same name, or four empty bars.', {
    label: text('its name, such as Bridge, Drum break or Outro'),
    after: AFTER,
    chords: text(BARS),
    words: text('a line for each line that is sung'),
    note: text('a short note under its name'),
    repeat: count('how many times it is played'),
  }, ['label', 'after']),
  tool('copy_section', 'Plays a section once more somewhere else, with its chords, words and notes.', {
    section: SECTION,
    after: AFTER,
    label: text('another name for the copy'),
    without_words: { type: 'boolean', description: 'only the chords' },
  }, ['section', 'after']),
  tool('move_section', 'Moves a section to another place.', { section: SECTION, after: AFTER }, ['section', 'after']),
  tool('remove_sections', 'Takes sections out of the song.', { sections: many('ids') }, ['sections']),
  tool('split_section', 'Makes two sections out of one.', { section: SECTION, bar: count('the bar that the second one begins with, from 2'), label: text('the name of the second one') }, ['section', 'bar', 'label']),
  tool('join_sections', 'Makes one section out of several that follow each other.', { sections: many('ids, in order'), label: text('the name of all of it') }, ['sections']),
  tool('change_bars', 'Writes other bars in place of some. There can be more or fewer of them. No chords takes the bars out.', {
    section: SECTION,
    from: count('first bar, from 1'),
    to: count('last bar'),
    chords: text(BARS),
  }, ['section', 'from', 'to', 'chords']),
  tool('insert_bars', 'Puts bars in between.', { section: SECTION, before: count('the bar they come before, from 1. One more than there are bars: at the end.'), chords: text(BARS) }, ['section', 'before', 'chords']),
  tool('replace_chord', 'Puts one chord in place of another, wherever it is played.', { from: text('such as Am7'), to: text('such as Am'), sections: many('ids, only for a part of the song') }, ['from', 'to']),
  tool('add_note', 'Writes a note on a bar, for the whole band to see.', { section: SECTION, bar: count('from 1'), text: text('a few words') }, ['section', 'bar', 'text']),
  tool('remove_notes', 'Takes notes off a section.', { section: SECTION, bar: count('only from this bar') }, ['section']),
  tool('undo', 'Takes back the last changes.', { steps: count('how many') }, ['steps']),
  tool('listen', 'Listens to the recording that the song was written down from, and answers a question about it. For what happens when, who plays, stops, changes of key or tempo. It hears single chords badly.', {
    question: text('what to listen for'),
    sections: many('ids of the sections to listen to. Without, all of it.'),
  }, ['question']),
  tool('look_up', 'Looks something about the song up on the web, such as the chords of a section or the key of a live version.', { question: text('a whole question, with the title and the artist in it') }, ['question']),
] satisfies Tool[]
