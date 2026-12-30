---
name: add-song
description: Adds a song to the band's book, or completes and corrects one that is there - finds the record, the words, tempo, key and running order, writes the chart, and proves each against the record. Use when asked to add, research, complete, fix or verify a song, a chart, chords or lyrics in Soundcheck, or when given a song title to add.
---

# Add or complete a song

Songs live in the database. A draft, `songs.local/<song>/song.yaml`, is only there while a change waits
to be saved. Never write songs into `content/`: that is the copy a phone shows on its first visit.

The measuring is done by `npm run song:check`. Your part is what it cannot do: read its report, write
the chart, and say plainly what nobody has verified. Never fill a gap from memory and call it checked.

## 1. Look it up and listen

```bash
npm run song:check -- "Artist" "Title"     # new: also starts the draft
npm run song:check -- hysteria             # as the band has it, or as its draft says if there is one
npm run song:check -- --draft hysteria     # the same, and starts a draft to change it
```

A new song takes about a minute, the very first one longer: it downloads a 1.6 GB speech model once.
It needs 3 GB of free memory while it listens, so run nothing big beside it. What it has heard is kept,
so the next check takes seconds and one that was stopped goes on from there.

It hears the 30-second previews that shops give away, nothing else. Do not ask for a recording, and do
not download one: streaming sites refuse that, and it is theirs to decide.

If it found the wrong version (remix, radio edit), put the right length in the draft's `duration:` and
run it again with `--again`.

## 2. Write the chart

In the draft. A new one has the running order with the length of every section, worked out from when
each line is sung. Give each section its chords:

```yaml
structure:
  - { id: verse-1, label: Verse 1, chords: "| Am | C F | % | N.C. |", repeat: 2, cue: "Bass and drums only" }
  - { id: solo, label: Solo, bars: 8, cue: "Chords still to be worked out" }
```

`|` separates bars, two chords share one, `%` repeats the bar before, `N.C.` is no chord. Keep the whole
running order, one section after the other as played, so that the bar counter and the backing band reach
the end. Only a chart of the whole song can be checked against the words.

**Take the chords from somewhere else than the check.** What it heard, written down and checked again,
always looks right. So:

1. Find two published sheets ("<title> <artist> chords", for Turkish songs "akor"). A search result
   is a lead, not a source: read the page.
2. For the parts the previews miss, look for a transcription of the whole record made by a program.
   Trust it only where it agrees with the previews in the parts that both have.
3. Let the `heard` lines and the check decide between them. Their bar numbers are those of the chart,
   and `?` marks a chord it is unsure of.

**Where no source says what is played, leave `bars: 8` instead of chords**, with a `cue` saying so.
Never fill such bars with the home chord: it looks finished, and nobody will check it again.

Where sheets go wrong most often: chords twice as long or short as on the record, an easier key,
the second half of a verse, the last bar before the chorus, and everything nobody sings over.

- Round a section to the length its chords need. A line sung early moves the count by a bar, from
  one section to the next; the sum of the two is right.
- `6/8`, `9/8` and `12/8` are counted in dotted beats, two, three or four to the bar, and `tempo` is
  theirs: a slow `6/8` has a `tempo` near 70, not 210. Catalogues often give one and a half times
  that, so a `3/4` near 100 may be a slow `6/8`: try both and keep the one whose `beats` agree.
- If the band leaves out an intro, write `The band leaves out the record's first 26 bars.` in the notes.
  The check then looks for the rest of the chart that much later on the record.
- The same chords in another key are the same song, and the check counts them as a match. It says which
  key the record is in and compares the chords in the chart's own key. Never move a song that the band
  has to the key of the record. Write a new one in the key of the record, unless you were told another.
- The check cannot tell a power chord from a major or minor one, and it may hear the singer's note as
  part of the chord (`B` as `Bmaj7`). Neither makes the chart wrong.
- **A chart from the band's own iReal book shows how they play it.** Its notes say so. Do not change it
  to match the record: report the difference and ask. Such a book often writes a loop once and leaves
  the running order to the band. Writing it out in full, with the same chords, changes nothing in it.

Then run the check again. Repeat until nothing is marked ✗.

| Mark | Meaning | What to do |
|---|---|---|
| ✓ | The record agrees | Nothing |
| ✗ | The record contradicts it, or it is missing | Fix it, or ask if it is the band's own choice |
| ? | Heard, but not clearly | Say so; suggest that somebody listens |
| · | Not in the previews | Say so |

While anything is `?` or `·` and rests on one source alone, end the song's `notes:` with the places and
when they come on the record, and nothing else, so that anybody with the song on their phone can settle
them: `Still to check by ear: the solo (2:56–3:25), and the last eight bars (from 3:06).` A bar lasts
beats × 60 / tempo seconds.

## 3. The words

They are in `songs.local/<song>/lyrics.txt`, already matched to the singing, with the section names of
the chart. Correct a mistake or a section name right there: the check then uses your version and never
writes over it. Never type words from memory.

**Never put lyrics in a commit or in your answer.** They are copyrighted and this repository is public.
Everybody who opens the app can read them.

## 4. Save

Saving needs a code from the person's email, so they run it in a terminal:

```bash
npm run song:save -- hysteria           # the development site, to look at it first
npm run song:save -- --live hysteria    # the live site
```

It lists every change and asks. For a song on no setlist it also asks where it goes and who plays it,
because the app shows songs on setlists only. What the band has edited in the app since is left alone.
If two songs no longer run into each other, add `--setlist february --no-segue get-lucky`, naming the
first of the two.

## 5. Report

One line per song: what is verified and by what, what changed, and what still needs ears.
