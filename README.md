# Soundcheck

One place for a musician's songs, bands and shows. It began as one URL that a
band opens on stage, the setlist of its next show, and that is still what
everything else leads to.

It is invite only. Whoever is let in makes a profile, finds people, bands and
events under Discover, starts bands, and keeps songs of their own.

Tap a song and you get the lineup for *that* song plus two purpose-built
reading modes: **Singer view** (lyrics, large, section-labelled) and **Musician
view** (chart, key, tempo, cues, transitions). Key and tempo are adjustable per
person like iReal Pro, with a click track and a backing band on recorded
instruments that follows the chords.

It replaces the spreadsheet the band used to run concerts from, and it keeps
working when the venue wifi dies.

---

## Quick start

```bash
npm install
npm run dev            # http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run dev` | Dev server, with hot reload on content edits |
| `npm run build` | Validates content, then builds to `dist/` |
| `npm run content:check` | Validates every YAML file and reports what is still empty |
| `npm run song:check -- hysteria` | Checks a song's chart and words against the record |
| `npm run song:save -- hysteria` | Puts what was changed into the database, after showing it |
| `npm run typecheck` | TypeScript, no emit |
| `npm test` | Unit tests (chart parsing, transposition, lyrics, content) |
| `npm run test:e2e` | Browser tests, including offline and the transport |
| `npm run icons` | Regenerates the PWA icons from `public/favicon.svg`'s motif |
| `npm run previews` | Redraws the pictures shown under shared links |

## Routes

```
/                                    landing, or Discover for whoever is in
/discover                            people, bands and events
/welcome                             the first five minutes: makes the profile
/join                                what an invite opens
/account                             settings
/burak                               a person: what they play, their bands and songs
/burak/7373842                       a song of their own
/funky-monkey                        the band: songs, members, setlists, events
/funky-monkey/1045323                an event with its running order, a setlist alone, or a song
/funky-monkey/1045323/7373842        that song in that show: read it, follow it, edit it
/funky-monkey/1045323/print          printable running order
```

**Events, setlists and songs are shared by a number**, which is theirs for good
whatever they are called later. One counter gives them out, so a number is one thing
only and says itself what it is. What is in front of it is for people to read: with
another band there, or one that has moved, it still gets to the right place. The names
from before, `/funky-monkey/february/bad-romance`, work as well and turn into the
numbers. They are also what the copy goes by that comes with the app, which has no
numbers ([`src/content/at.ts`](src/content/at.ts)).

People and bands share what comes first, so no two of them have the same address.
The pages of the app itself come before both: a new one needs its name in
`is_reserved` in the database and in [`src/lib/paths.ts`](src/lib/paths.ts), and a
test says so. Links from when it was `/bands/funky-monkey` and `/people/burak` still
work, and `/bands` leads to Discover.

## People and bands

**Invite only, and the database says so.** Anybody can still sign in, because
guests answer to a gig with an account. But only somebody who was invited, by a
band or by a person who is here, can make a profile, and without one there is
nothing to see but public bands. Every member can invite.

**The welcome asks one thing at a time**: name, instruments, photo, username, city,
music, birthday, and what brings you here. The answers so far stay on the device, a photo goes up
while the next question is on screen, and it ends where somebody was going. Who
plays the cello is asked about other music than who plays the drums. Nobody has to
do it to get to a setlist.

**Everybody chooses their address, and nobody has to.** The field says with every
letter whether it is free, and has something close to offer when it is not. A person
gets one made from their name until they choose, and so does a band, with a number
if somebody has it already. Whoever moves keeps the old one as well: it leads to the
new one, and what a phone keeps under the old name, unsaved changes too, goes along
([`src/content/index.ts`](src/content/index.ts)).

**A place is a city and never more**: "Istanbul, TR". Whoever types Kadıköy or Hackney
finds Istanbul or London, and that is all that is kept. The list is a file that the
phone fetches when it is needed and searches itself, so nobody else hears what
somebody types. A band can have one too, and does not need to.

**Discover is asked the way people talk**: "drummer in Istanbul", "funk bands in London".
Every word has to fit, as a name, a city, a country, a genre or an instrument, and
"bands", "musicians" and "gigs" say which of the three somebody is after (`wantedOf` in
[`api.ts`](src/features/people/api.ts)).

**Your own songs are a band of one.** So adding, chords, words, the chat and playing
along all work for them, with nothing written twice. Taking a song from a band makes
a copy: what you change in yours, the band never sees.

**The first instrument is who you are** until there is a photo: on Discover, in the
menu, and on the band's page, where the members stand as they do on a stage, drums at
the back and singers in front. An orchestra sits by the same rule.

## Editing the setlist

**The band edits songs in the app**, on the page they read them on: sign in, open
a song and press the pencil, or hold a bar or a line. While the pencil is on,
everything on the page can be changed, for the whole band. What was changed is
marked, listed, and can be taken back one by one; the band gets it when it is
saved, and until then it is kept on the device. When two people changed the same
song, both keep their work, down to a single bar or line. Only where they
changed the same thing, the second one is asked. With the pencil off, a
different key or tempo is only yours. What they save lives in Supabase; see
[`docs/DATABASE.md`](docs/DATABASE.md).

**Songs are added in the app too.** "Add song" on the setlist takes a title, a wish
like "Get Lucky from the Grammys", or a YouTube link. The song is there at once, and
its words, parts and chords fill in while you watch. It is marked until somebody has
looked through it. A recording of your own does the same for a song that no shop has,
and a blank chart asks nobody: write the song or paste it. How that works, what it costs
and how to set it up: [`docs/ADDING.md`](docs/ADDING.md).

**A song can be talked to.** The chat next to it knows where its chords come from,
listens to a place again when you ask, and changes the song when you say so: "take out
the solo", "a drum break before the last chorus", "last chorus up a half step". What it
changes is marked like any other edit and waits for Save.

**The running order is dragged.** Hold a song on the setlist, or drag it with a mouse;
with a keyboard it is Alt and an arrow.

**Songs are taken off the same way everywhere.** Push the song to the left: a little
for a button, further and it goes at once. A mouse finds a cross at the end of the
row, and a keyboard has Delete. Nobody is asked whether they are sure. It says what
went, with an Undo that brings back the place, the lineup and the notes, also of
several songs in a row. Off a setlist, a song is still one of the band's. In the band's
songs the same movement deletes it, and only there, or at the end of the song's page
with the pencil on. If it is still on a setlist, the app says which one and asks first.

**A setlist is public or private.** That is in the event's menu, under the pencil. A
private one is for the band: everybody else sees the event, its date and venue, and
can say whether they are coming, but not what is played. A link preview does not say
it either.

**Concert mode** is for playing along with the band and not with the app. The
page moves by itself in silence: it knows how long every part is, and waits
where a chorus is played four times. Nobody plays exactly at the written tempo,
so it claims no more than the part you are in. Scroll, and it goes on from
there. Tap a line or a bar, or press a pedal when the next part begins, and it
also learns how fast the band really plays.

[`content/`](content/) is the copy bundled into the app for a phone's very first
visit, and what a new database is filled from. Changing it does not change a
database that already has the band in it. Its format, described in
[`content/README.md`](content/README.md):

```
content/
  band.yaml                # roster + the roles that become lineup columns
  concerts/february.yaml   # the setlist: order, per-song lineup, breaks
  songs/*.yaml             # key, tempo, structure, chords, lyrics, cues
```

Everything is validated by Zod at build time, so a mistyped name fails the
build with a file and field name instead of showing a blank cell during the
second set. CI runs the same check on every pull request.

### Checking a song against the record

This is slower and more thorough than adding one in the app, and nothing in it costs
money. In Claude Code, `/add-song` does all but the last step, which needs a code from
your email. By hand:

```bash
npm run song:check -- "Duman" "Senden Daha Güzel"      # a new song: looks it up and starts a draft
npm run song:check -- hysteria                         # one the band has, or --setlist february
npm run song:check -- --draft hysteria                 # the same, and starts a draft to change it
npm run song:save -- --live senden-daha-guzel          # without --live: the development site
```

`song:check` reads the song from the live database, finds the record and its
words in public catalogues, and listens to the 30 seconds that shops give away.
It says what the record agrees with (✓), what it contradicts (✗) and what it
could not hear (? and ·). It never guesses a chart. The same chords in another key
are a match: the band plays where the singer sings.

A draft is a file, `songs.local/<song>/song.yaml`, to write in and check again. It
is there only until `song:save` has put it on the live site, together with the
words. For a new song that also asks which setlist it goes on and who plays it.
It signs in with a code by email like the app does, shows every change before it
saves, and leaves alone what somebody has edited in the app meanwhile.
`--setlist february --no-segue get-lucky` also ends the segue from that song into
the next.
`song:save -- --timing --setlist february` adds when each line is sung, from the
timed words that `song:check` found, so that the page follows the singer to the
beat. Without it the app works out a place for every line from the chart. In the
app, "Tap words in" does the same by ear, and what somebody placed there stays.
The development site is a separate database: save there too to see it there, also
after the live site has it.

Git ignores `songs.local/`. The words belong to their writers and this
repository is public, so they are only ever kept there and in the database.

The check needs [pipx](https://pipx.pypa.io) and 3 GB of free memory, and
downloads a speech model of 1.6 GB the first time. It keeps what it has heard:
a new song takes about a minute, the next check of it seconds.

### Changing how the band sounds

A genre is an entry in [`grooves.ts`](src/features/audio/grooves.ts): which
instruments, how loud, and what they play, written as one character per
sixteenth. The top of that file explains the characters. A new genre also needs
its name in the `songs_style_check` constraint, in a migration.

The instruments are made from free recordings by
[`scripts/samples/build.py`](scripts/samples/build.py), which only has to run
again to change one of them. Nearly all of the recordings are in the public
domain ([CC0](https://creativecommons.org/publicdomain/zero/1.0/)): Virtuosity
Drums, Big Rusty Drums, the Versilian Community Sample Library, Black And Blue
Basses, Black And Green Guitars, Shinyguitar and several from FreePats. The
script names the source and the version of each. Two ask to be credited, which
the app does at the bottom of Sound:

- Rhodes: [jRhodes3d](https://github.com/sfzinstruments/jlearman.jRhodes3d) by
  Jeff Learman, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Wurlitzer: EP200 by [Greg Sullivan](http://www.sullivang.net/),
  [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)

The app plays shortened versions of both, evened out in loudness.

## Cities

[`scripts/places/build.py`](scripts/places/build.py) makes the list of 45,000 cities,
[`places.txt`](src/features/people/places.txt), from
[GeoNames](https://www.geonames.org), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The app says so in the settings. It only has to run again to add a name.

## Architecture

| Concern | Where | Notes |
|---|---|---|
| Content loading | [`build/load-content.ts`](build/load-content.ts) | Node-only. Reads YAML, validates, cross-references. |
| Content → app | [`build/content-plugin.ts`](build/content-plugin.ts) | Exposes it as `virtual:soundcheck-content`. |
| Database → app | [`src/content/sync.ts`](src/content/sync.ts) | Background refresh. The device keeps the last copy and shows it first. |
| Database schema | [`docs/SCHEMA.md`](docs/SCHEMA.md) | Generated from the migrations, as are the types the app is checked against. |
| Several bands | [`src/content/index.ts`](src/content/index.ts) | One is open at a time. What a device keeps, it keeps by band. |
| Accounts | [`src/features/account/`](src/features/account/) | Sign-in by code, invites, who may edit. |
| People | [`src/features/people/`](src/features/people/) | Profiles, Discover, following, photos. `instruments.ts`: every instrument, who plays it and where they stand. `address.ts` and `places.ts`: usernames and cities. |
| Addresses | [`src/app/AtAddress.tsx`](src/app/AtAddress.tsx), [`AtItem.tsx`](src/app/AtItem.tsx) | Finds out whose `/funky-monkey` is and what the number below it is, and sends old addresses on. |
| The welcome | [`src/features/welcome/`](src/features/welcome/) | `draft.ts`: the answers so far, and which question comes next. |
| Bands | [`src/features/band/`](src/features/band/) | The band's page. `Stage.tsx`: the members. |
| Schemas | [`src/content/schema.ts`](src/content/schema.ts) | Build-time only; zod never reaches the browser bundle. |
| Chart parsing | [`src/features/music/chart.ts`](src/features/music/chart.ts) | `"\| Am \| C F \|"` → bars. |
| The score | [`src/features/music/score.ts`](src/features/music/score.ts) | Chart and words on one line of beats. Both ways of reading, and the follower, draw from it. |
| Reading and following | [`src/features/score/`](src/features/score/) | The song as words with chords, or as chords with words. A tap on either goes there. `walk.ts` and `useConcert.ts`: going along with a live band. |
| Editing | [`src/features/song/`](src/features/song/) | `doc.ts`: every change as a pure function. `changes.ts`: what is different, and the way back. `stories.ts`: the same in the words of a band. `merge.ts`: two people at once. `edit/session.ts`: drafts, undo, saving, working offline. |
| Adding songs | [`src/features/adding/`](src/features/adding/) | `gather.ts` asks everybody at once, `compose.ts` makes a chart of what they say, `job.ts` keeps it going. See [`docs/ADDING.md`](docs/ADDING.md). |
| The chat | [`src/features/talk/`](src/features/talk/) | `tools.ts`: everything it can do. `do.ts`: how that changes a song. `conversation.ts`: carries it out while the answer is still coming in. |
| Running order | [`src/features/setlist/order.ts`](src/features/setlist/order.ts) | What moving a song changes, and the fewest numbers to store. `useReorder.ts`: the finger and the mouse. |
| Taking away | [`src/design/Swipe.tsx`](src/design/Swipe.tsx) | The finger, the mouse and the keyboard. `setlist/remove.ts` and `band/delete.ts`: what goes, and how it comes back. `setlist/removing.ts`: what is said, and the Undo. |
| Changes with one touch | [`src/content/changes.ts`](src/content/changes.ts) | On the screen at once, in the database a moment later, and back again if that fails. |
| Transposition | [`src/features/music/transpose.ts`](src/features/music/transpose.ts) | Spells chords to the destination key's accidental. |
| Transport | [`src/features/audio/engine.ts`](src/features/audio/engine.ts) | One AudioContext, one lookahead scheduler. |
| Grooves | [`src/features/audio/grooves.ts`](src/features/audio/grooves.ts) | Per genre: its instruments, and a pattern for quiet and one for loud parts. |
| Playing | [`src/features/audio/arrange.ts`](src/features/audio/arrange.ts) | A song and a bar in, notes out. Pure, so it is tested without sound. |
| Instruments | [`src/features/audio/sampler.ts`](src/features/audio/sampler.ts) | Plays the recordings in `public/samples/`. |
| Mix | [`src/features/audio/desk.ts`](src/features/audio/desk.ts) | Faders, a small room, a limiter. |
| The landing page | [`src/features/landing/`](src/features/landing/) | `story.ts`: the invented band, its song and its week. `scroll.ts`: what follows the scroll. `playheads.ts`: what the time is for everything on it. `tune.ts`: the band that visitors play with. `requests.ts`: the conversation with the chart. `people/`: pictures of people who do not exist. |
| Design tokens | [`src/design/tokens.css`](src/design/tokens.css) | The five inks, quiet dark surfaces. |
| Dust | [`src/design/dust/`](src/design/dust/) | One shared WebGL renderer, the clock it runs on, and everything drawn with it. |
| Type | [`src/design/fonts.css`](src/design/fonts.css) | Geist for words, Geist Mono for data. |
| Shell | [`src/app/Shell.tsx`](src/app/Shell.tsx) | Top bar, page heading, logo. |
| Link previews | [`worker/`](worker/) | What WhatsApp and others show under a link. Runs on Cloudflare. |
| Server | [`worker/api/`](worker/api/) | The questions that need a key, for members of the band only. Remembers nothing. |

### Some decisions worth knowing about

**The band plays recorded instruments, and they are on the phone.** Seventeen
of them, 5 MB in all, kept offline with the rest of the app, and a song loads
only the five or six it needs. The click never waits for them: without its
recording it beeps. Click and band run on one clock, so there is only ever one
to go out of sync.

**The song says how it is played, everybody decides how they hear it.** Groove
and count-in belong to the song: what a band member picks on the song page is
saved for everybody, and anybody else only tries it out. The faders under Sound
are personal and stay on the phone.

**Chord charts are one-line bar strings.** `"| Am | C F | Am | C G |"` parses in
about thirty lines, transposes, renders as a grid, and feeds playback. There is
no second notation system for the band to learn.

**Service worker claims the first load, but never swaps mid-set.**
`clientsClaim: true` protects someone opening the app for the first time at the
venue; `skipWaiting: false` plus a "Güncelle" prompt means a new version never
reloads the page in front of an audience.

**Charts come from the band's own iReal Pro book.** Fourteen songs carry real
charts transcribed from it, so the keys are the ones the band actually plays.
Kandırdım is in Dm on purpose, where the record is in C#m. Bad Romance was
decoded straight from the band's `.html` export (`irealb://` payloads
de-obfuscate with a 50-character block permutation: swap `i ↔ 49-i` for
`i ∈ [0,5) ∪ [10,24)`, leaving a trailing block shorter than 50 characters
untouched). An importer is a small script away if it earns its place.

**Dust carries information, quietly.** The page itself is near-black, and
strong colour only arrives as moving grains, one pixel each. Colour is always
tempo: blue is slow, red is the middle, orange is fast. So the thin current down
the edge of the setlist is the energy of the night, it thins to nothing at the
break, and it fades beside the songs you sit out. The next show carries the same
line along its foot. On a song, dust jumps along the bottom of the screen on every beat,
left to right through the bar, colourless until the count-in is over, which
makes the click readable from the corner of your eye. Below the chord that
sounds, a thin line of it follows the beat, settles, and blows away.

**Nothing on the landing page is a recording of the app. It is the app.** One song
goes through the week of a band, from "can we play this one?" to the night, and what
is on the screens is the song page, the chart editor, the setlist and the band engine
themselves. So the page cannot show something that is no longer true, it is sharp at
every size, and it weighs about 20 KB instead of a few videos. This works because
charts and words do not ask the audio engine where the song is, but a
[`Playhead`](src/features/audio/playhead.ts). On a song page that is the engine. Here it
is also a silent loop. Nothing on the page calls a model or a search: what the chat
says is written in advance, and only the changes to the chart are real. Its last request
puts everything back, so it goes round without ever starting over. The band, the song
and the people are made up, faces and logos included, so nobody's lyrics or picture are
shown to strangers.

**The landing page scrolls like any other.** Nothing takes the scroll over, and nothing
waits for it: a chart that fills itself in begins as soon as somebody sees it. Only one
scene stays on the screen while the page goes past (`position: sticky`), and what is drawn
there follows a breath behind, so that the steps of a mouse wheel are not seen. For
anybody who asked for less movement, and on a screen that is too low, nothing stays in
place, nothing starts by itself and everything is there at once.

**There is one cloud, and it stays.** Every page says how warm its light is and where
it comes from. Going to another one, the same grains drift there and take the new
colour, which is all the transition there is. In the welcome they gather into the
instrument that was picked. Nothing dust does ever covers a word or takes a tap: on a
page where the cloud stays behind what is read, it keeps away from the words, wherever
they are scrolled to. It beats with the song that is on the page, and where somebody
picks or taps a tempo, it takes its colour.

**A phone gets less of it, and never pays for it with the scroll.** The same dust on a
small screen is more dust, and it is under every word. So on anything that is held in a
hand no cloud stays behind a page that moves. Each chapter of the landing page has
[a little of its own](src/design/dust/Patch.tsx) beside its title, which belongs to that
place and is scrolled away like a picture. While a finger scrolls, nothing that only
drifts is drawn, and nothing asks the browser where anything is.

**What changes falls into grains, and the same grains become what it is now.** They are
taken out of the letters on the page ([`grains.ts`](src/design/dust/grains.ts)), so a
chord, a word, a title or a whole section goes through it in the same way, whoever did
it: a tap, a letter, a drag, the chat, undo. What is new stays orange and lets go of a
grain now and then, until it is saved. Then it cools down, one bar after the other. What
was taken out leaves a line of grain in its place. Only what really is different does
any of this: a bar that moves up because another one is gone is still the same bar
([`identity.ts`](src/features/score/identity.ts)). When somebody does it with their own
hands it is over in half a second, and never in the way of the next tap. Next to it the
app says what happened the way a band would ("Last chorus and outro: up a half step",
[`stories.ts`](src/features/song/stories.ts)), and "Before" shows the page as it was, for
as long as it is held. With less movement only the colour is left, and that says it too.

**Dust settles.** It moves while someone is touching the app and comes to rest
a few seconds later, after which nothing is drawn at all until the next touch
or the next beat. An end-to-end test holds it to that. It also honours reduced
motion, and where WebGL is missing the app simply has no dust. Only the grains are
worked out for every pixel. The cloud they are in is smooth, so that is worked out
on a coarse net, and each kind of dust is a small program of its own.
A machine without a graphics card draws it less often: dust never takes more than a
third of the time, so nothing else has to wait for it.

**Nothing has a hard edge.** Panels are a shift in tone, rules fade out at both
ends, and text scrolls out of sight through a fade. Geist sets titles large,
medium and tight, and Geist Mono carries values: keys, tempos, counts, labels.
Every text colour clears WCAG AA on the surfaces it is used on.

**Nothing in the interface mentions how it is stored.** No file paths, no
format names, no "add a block to". Empty states say a person hasn't added
something yet, because that is what is actually true.

**Dark only.** It is a stage tool, so there is no light theme to end up in by
accident, whatever the phone is set to. The printable setlist is the exception:
it is black on white, because it is headed for paper.

**A shared link says what it opens.** Chat apps read a page without running it,
so the name of the band, show or song has to be in the HTML before it is sent. A
small script on Cloudflare puts it there, from the database, and gives up after a
second rather than keep anybody waiting. The secret of an invite comes after the
`#`, which no server ever sees, so those links carry the band's name as well:
`/join?band=funky-monkey#…`. The pictures are drawn once with the app's own dust,
by [`scripts/previews/`](scripts/previews/).

**No sync layer yet.** When follow-along sync is added, it plugs in at the
transport: `engine.start()`/`engine.stop()` and the current song id are the only
state that has to travel. Nothing else in the app needs to know.

## Deploying

Cloudflare Pages, via GitHub Actions. Every pull request builds once and
deploys that build to <https://dev.soundcheck-live.pages.dev>; merging to `main`
ships the same artifact to <https://soundcheck-live.pages.dev>. Nothing is rebuilt
between the tests and the live site.

Setup and the shape of the pipeline: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

Anything that serves files works too — `vercel.json` and `public/_redirects`
route all paths to `index.html` for Vercel and Cloudflare/Netlify respectively.
Only the link previews and adding songs need Cloudflare: elsewhere every link shows
the one for the whole site, which is written in `index.html`.

```bash
npm run build   # → dist/
```

## Status

Working today: invites, the welcome, profiles, Discover, following, bands and their
pages, photos, songs of your own, public and private setlists with per-song lineup, the "who are you" identity picker,
lyrics and chart views, transposition, tempo override and tap tempo, click with
count-in, chord-driven backing band, offline/PWA, screen wake lock, concert mode,
keyboard and pedal navigation, and a printable setlist.

The interface is in English throughout; song titles, artists and lyrics stay in
whatever language they belong to.

Not built yet: follow-along sync between devices, score upload, and deleting one's
own account from the app.
