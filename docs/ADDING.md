# Adding songs in the app

A member of the band taps **Add song** on a setlist and types. A title is enough;
"Get Lucky from the Grammys" or a YouTube link says which performance to go by.
The song is on the setlist at once. Two to four seconds later there is something to
read, and after about twenty it is finished: words, running order, tempo, key and
chords.

## What happens

| Step | Who does it | What it costs |
|---|---|---|
| Titles while typing | Deezer through our server, Apple's Turkish shop from the phone | nothing |
| Which song, by whom, who plays it here, which video | Gemini, then YouTube's search | next to nothing; 100 searches a day |
| Which other songs a medley goes through | Gemini with web search | about a cent |
| The words, of every song in it | lrclib.net, asked by the phone itself | nothing |
| When each part and line begins | Gemini listens to the YouTube video, which stays at YouTube | about a cent, twice for a medley with a surprise in it |
| Chords, bars and key of what can be heard | ACE Music Score Transcription at WaveSpeed, on one or two previews of the record | $0.15 for each |
| Chords of everything else | Two Gemini models look the song up on the web, and one lays that over the bars that were counted | a few cents |

Everything is asked at the same time, and the chart is written again whenever
somebody has answered ([`gather.ts`](../src/features/adding/gather.ts),
[`compose.ts`](../src/features/adding/compose.ts)). Whoever does not answer is left
out: there is always a song.

**Nothing that fails holds a song up.**

- On the server, another Gemini model answers when the first one is busy, down or no
  longer there ([`models.ts`](../worker/api/models.ts)).
- The app asks again twice. It waits 15 seconds for an answer, 20 seconds for somebody who
  is listening to say something more, and never longer than about a minute and a half for
  all of it.
- An answer in the wrong form is used as far as it makes sense
  ([`answers.ts`](../src/features/adding/answers.ts)).
- The song is stored with whatever there is by then, and says in words what is missing. The
  app tries again after half a minute and whenever it is opened, up to four times, and
  "Try again" does it at once. What the band has changed meanwhile stays.
- When nobody can say which song a link or a wish is about, the name of the video and
  YouTube's search have to do.

Only the band's own database is needed: without a connection to it the song waits on the
phone.

**No bar is without a chord.** A preview is 30 seconds of a record, so most bars are
never heard. The chords of a bar come from the first of these that has any:

1. what was heard in this very part;
2. what was heard in another part of the same kind, or in the whole song when it goes
   round in the same few bars;
3. the chart as a model fills it in that sees what was heard, what was looked up, the
   length of every part and where its lines are sung;
4. what was looked up, laid over the part by the app itself;
5. the part before it, or the home chord.

From 3 on it is marked (`links.unheard`), as `known` or as `guess`, and the song says so
in words. When nobody could be reached who knows chords, the song says that too and
offers to try again.

**A medley** has the words and the parts of all its songs. A part from another song goes
by that song's name. When the listener hears words that nobody has given it, it names the
song, and listens once more with the right words.

**Nobody has checked it yet.** Such a song has the label `unchecked` until somebody
presses "It's right". Until then its page says where its chords come from, and offers the
chat and **Use a recording**: from a file of the whole song every bar can be heard. The
result opens as changes to look through, and the band gets them when they are saved.

## How good it is

Measured on 25 songs whose charts the band knows to be right: the tempo and key were right in
all of them, the metre in 24.

| Where the root of a bar comes from | Bars that are right |
|---|---|
| Heard in a preview, by ACE | 84% |
| Not heard, looked up and filled in | 73% |
| All bars together | 79% |
| All bars, without any preview at all | 72% |

Asking twice gives answers that differ by a few points. With a model of OpenAI in place of
the second Gemini it was about the same: 72% and 77% of the bars that were not heard in two
runs, next to 73% in both.

## The chat

On the page of a song, `/` or the round button opens it: at the side on a wide screen, as a
sheet from below on a phone. Members of the band have it for every song, not only for new
ones.

The model sees the song as text ([`sheet.ts`](../src/features/talk/sheet.ts)) and asks for
functions ([`tools.ts`](../src/features/talk/tools.ts)). The app carries them out on the
phone, one by one while the answer is still coming in
([`do.ts`](../src/features/talk/do.ts)), as edits like those by hand: marked on the page,
taken back in one go, and only on this device until somebody saves them. Two functions ask
somebody else: `listen` plays a place of the video to Gemini again, `look_up` searches the
web. A new ability is an entry in `tools.ts` and a function in `do.ts`.

The server keeps nothing of a conversation, and the page forgets it when it is reloaded.

## Trying it on your computer

`npm run dev` and `npx vite preview` answer the same `/api/` addresses as the live
site ([`build/api-plugin.ts`](../build/api-plugin.ts)). They read the keys from
`.env.ai.local`, which git ignores:

```
GEMINI_API_KEY=
YOUTUBE_API_KEY=
WAVESPEED_API_KEY=
```

Songs go into the development database, so sign in with an account that is in the
band there.

## Setting it up on the live site

The keys are secrets of the Cloudflare Pages project, never of GitHub or the app:
**Workers & Pages → soundcheck-live → Settings → Variables and Secrets**, type
*Secret*, once for *Production* and once for *Preview*, which is the dev site. They count
from the next deployment on. Without one of them the app goes on with less. Without
Gemini's nobody listens to the video, a song gets its parts from the words alone, and there
is no chat. Without YouTube's there are no videos, and without WaveSpeed's all chords are
looked up and a recording of one's own cannot be read.

Only members of the band get an answer: the server asks the database with the token of
whoever asks ([`members.ts`](../worker/api/members.ts)). It does not count how often
somebody asks, so set a limit where the money is: a budget in Google Cloud, and at
WaveSpeed only as much credit as you want to spend.

## Another reader of chords

Hearing chords is the largest cost, and the part that will be replaced. All the app
knows about their reader is the interface `ChordReader` in
[`chords.ts`](../worker/api/chords.ts): give it the address of a sound, ask later, and
get chords, beats, bar lines and a key with their times. Another service, or a model of
our own on a rented machine, takes one function there. Nothing else changes.
