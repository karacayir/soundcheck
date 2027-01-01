# Database and sign-in

What every table and column is for: [SCHEMA.md](SCHEMA.md).

Soundcheck's data lives in Supabase (Postgres), in two projects:

| Project | Ref | Used by |
| --- | --- | --- |
| `soundcheck-dev` | `lhqxnqdhwzqvptrsplqq` | localhost and `dev.soundcheck-live.pages.dev` |
| `soundcheck-prod` | `hrcurmnqyzwwnheapsmw` | `soundcheck-live.pages.dev` |

One build serves both sites, so the page picks its project from the address it
runs on ([`src/lib/backend.ts`](../src/lib/backend.ts)). The keys in that file
are publishable: they identify the project and grant nothing.

## How the app reads it

A screen never waits for the network. It shows the copy kept on the device, or
on a first visit the one bundled from `content/`, and replaces it when the
database answers. Nothing is replaced while a song is playing.

The bundled copy cannot know whether its setlist is private by now. So on a first
visit the app asks the database first, for up to four seconds, and shows the bundled
copy only if there is no answer.

## Who can do what

Of a band:

| | Signed out | Signed in | Band editor | Band owner |
| --- | --- | --- | --- | --- |
| Songs, lyrics, setlists, events, roster of a public band | read | read | read, edit | read, edit |
| The same of a private band | no | no | read, edit | read, edit |
| A private setlist of a public band: its songs and lineup | no | no | read, edit | read, edit |
| Edit history | no | no | yes | yes |
| RSVP to an event that is open for it | no | own answer | sees all answers | sees all answers |
| Invite or remove people, band name, photo, visibility | no | no | no | yes |

Of a person:

| | Signed out, or no profile | Has a profile | Plays in a band with them | Themselves |
| --- | --- | --- | --- | --- |
| Public profile, their own songs | no | read, follow | read, follow | read, edit |
| Private profile, their own songs | no | no | read, follow | read, edit |
| Date of birth, why they came | no | no | no | read, edit |

New bands are private, new setlists are public. `setlists.visibility` only says who sees
the running order. The event stays as open as the band is, and a song on a private
setlist is still one of the band's songs, which anybody can read.

Songs, setlists and events are archived, never deleted. Archiving a song in the app
also gives its slug a tail, so that another one can have it. Its rows in
`setlist_items` stay, and the app passes over them. To bring a song back, clear its
`archived_at`. Taking a song off a setlist does delete its row there, and with it who
plays it.
Saving a song that somebody else changed meanwhile is refused.

Songs are identified by a uuid. The slug is what the app and the copies on
people's phones call it, and is numbered when two songs in a band share a name.

## Numbers

Events, setlists and songs also have a `number`, which is how they are shared:
`/<band>/<number>`. `private.next_number` gives them out when a row is added, all three
from the sequence `numbers`, seven digits and in no visible order. Nobody can choose or
change one. `find_number` says what a number is and whose, and only to somebody who may
see it. The sequence is in `public` because backups hold what is there: without it, a
restored database would give out the same numbers again.

## Addresses

`/<address>` is a person or a band, so both take theirs from one list, `addresses`.
`profiles.slug` and `bands.slug` are the ones they have now. The list has those and up
to five that each of them had before, which nobody else can take. A trigger keeps it,
and refuses an address that somebody has. Nobody can read the list: `find_address`
says who is at an address, and only if the caller may see them, `check_addresses` says
which ones are free, and `choose_address` moves a person or a band. What the app needs
itself is in `private.is_reserved`.

Somebody's own songs have the address of the person, and are not on the list.

## Places

`city` and `country`, both or neither, on `profiles` and on `bands`. `search` is worked
out from the name, the address and the place, without accents, and is what Discover
looks through.

## Invite only

Anybody can have an account: guests need one to answer to a gig. An account is let
in by joining a band, or by a link from somebody who has a profile (*Invite somebody*
in the menu). Only then does `create_profile` make a profile, and Discover, profiles,
following, new bands and photos all need one. Everybody can have ten links open at a
time. Each works once, for 14 days.

`invites` says who let whom in. To take a link back, delete its row.

## Somebody's own songs

A profile comes with a band of one, `bands.personal_of`, that holds the person's own
songs. A trigger makes it, and keeps its name and parts in step with the profile.
Whoever can see the person can see it. It is on no list of bands and cannot be
followed.

## Photos

Photos of people, bands and events are files in the bucket `photos`, in a folder per
account. The app cuts them and makes them small before they leave the phone, which
also removes where they were taken. Anybody with the address of a photo can open it.
The addresses cannot be guessed, and are only in rows that somebody may read.

## Joining the band

The roster exists without accounts; an account takes over a name on it.

- **Link:** the owner opens the band page, *Members*, *Invites*, and copies a link
  for one person, or one for everybody where people pick their own name. Tapping
  somebody on the stage who has not joined yet opens the same.
- **Email:** the owner saves an address next to a name, and whoever signs in
  with that address gets it. Phone numbers work the same way in the database.

Whoever is new makes a profile next, with the name from the roster filled in, to
correct if it is wrong. From then on their name comes from the profile, and is the
same in every band. Setlist rows and the printed sheet, where several people
share a line, show first names only, with the last name if two share the first.

Links hold a secret of which only the hash is stored, and last 14 days. The very
first owner comes from the command line:

```bash
npm run -s db:owner-invite -- burak https://soundcheck-live.pages.dev > /tmp/invite.sql
npx supabase db query --remote=hrcurmnqyzwwnheapsmw --file /tmp/invite.sql
```

## Sign-in setup

Codes need an email sender. Supabase's built-in one only writes to members of
the Supabase project, and cannot send codes on the free plan.

1. Set up SMTP in each project: **Authentication → Emails → SMTP settings**.
2. Then apply the code email from `supabase/config.jsonc`:

   ```bash
   npx supabase config diff --remote=<ref>
   npx supabase config push --remote=<ref>
   ```

`enable_confirmations` has to stay on: invites are matched by email address.

With custom SMTP a project sends at most 30 codes an hour. Before an event that
many guests will RSVP to, raise it under **Authentication → Rate Limits**; the
CLI does not manage that setting. A personal Gmail sends about 500 a day.

Phone codes need an SMS provider (Twilio, MessageBird or Vonage), which charges
per message. Once one is set up under **Authentication → Providers → Phone**,
set `PHONE_SIGN_IN` in `src/lib/backend.ts` to `true`.

## Changing the schema

Everything about the database is a file in `supabase/`, applied by GitHub. Never
change tables in the dashboard: the files would no longer describe what is there.

1. Add a file to `supabase/migrations/`, named with a time later than the last
   one: `npx supabase migration new <name>`.
2. Try it on a database of your own. This needs Docker, and touches nothing real:

   ```bash
   npx supabase db start      # the first time
   npx supabase db reset      # from nothing, through every migration
   npm run db:test            # who may see and change what
   npm run db:describe        # writes SCHEMA.md and the types the app uses
   ```

   Say what a new table, column or function is for with `comment on` in the same
   migration. `db:describe` refuses to run without.

3. Open a pull request. It builds a fresh database from the files, runs the same
   test, checks that `SCHEMA.md` and the types were updated, and applies the
   migration to dev.
4. Merge. The live database is changed first, then the site. If the migration
   fails, the site stays as it was.

Two things to keep in mind:

- **Phones run the previous version** of the app until somebody taps Update. A
  migration must not break that one: add first, and remove only in a later pull
  request, once nothing uses the old column.
- **A migration that has been pushed is done.** Dev has already run it, so editing
  the file changes nothing there. Correct it with another migration. CI refuses
  changes to those already on `main`.

Dev is shared by all open pull requests. What one added stays there after it is
closed unmerged, until a later migration removes it by hand.

The whole way in, with codes, invites, editing and RSVPs, is checked on the dev
project, cleaning up afterwards:

```bash
SUPABASE_SECRET_KEY=... npm run db:check-sign-in
```

To apply migrations without GitHub:
`SUPABASE_DB_PASSWORD=... scripts/migrate.sh dev` (or `prod`).

## Backups

The free plan has none, so [`backup.yml`](../.github/workflows/backup.yml) saves
the live database every Monday, and keeps each copy for 90 days. Every copy is
restored into an empty database and compared before the run counts as passed.
GitHub emails you when one fails.

A backup holds everything people entered, and the accounts with their email
addresses. **It does not hold photos**: those are files and not rows, and after losing
a whole project everybody falls back to their instrument. It also does not hold the tables, which come from `supabase/migrations/`,
or the sign-in settings. The repository is public, so anybody signed in to GitHub
can download these files. Only `BACKUP_PASSWORD` opens them.

**Before something risky**, take one by hand: **Actions → Back up the live
database → Run workflow**.

**To get something back,** download a file from a run on that page, unzip it, and
load it into a database on your own machine:

```bash
npx supabase db start && npx supabase db reset
BACKUP_PASSWORD=... scripts/restore.sh soundcheck-<date>.sql.gz.gpg
npx supabase db query "select title, updated_at from songs"
```

A backup fits the tables as they were that day. If they have changed since,
build them as they were, load it, and then bring it up to date:

```bash
npx supabase db reset --version <the last migration from before the backup>
BACKUP_PASSWORD=... scripts/restore.sh soundcheck-<date>.sql.gz.gpg
npx supabase migration up
```

Then copy what is missing into the live one. An earlier version of a single song
needs no backup: every save keeps the one before it in `song_revisions`.

**If the whole project is lost,** create a new one, put its address in
`src/lib/backend.ts` and `scripts/database-url.sh`, and:

```bash
export SUPABASE_DB_PASSWORD=... BACKUP_PASSWORD=...
scripts/migrate.sh prod
scripts/restore.sh soundcheck-<date>.sql.gz.gpg "$(scripts/database-url.sh prod)"
```

Set up sign-in as above. People keep their accounts and sign in again with a code.

## Passwords

GitHub needs three, under **Settings → Secrets and variables → Actions**:

| Secret | What it is |
| --- | --- |
| `SUPABASE_DEV_DB_PASSWORD` | database password of `soundcheck-dev` |
| `SUPABASE_PROD_DB_PASSWORD` | database password of `soundcheck-prod` |
| `BACKUP_PASSWORD` | opens the backups; at least 24 random characters |

**Keep `BACKUP_PASSWORD` in a password manager as well.** GitHub never shows a
secret again, and without it the backups cannot be opened by anybody. After
changing it, the old one still opens the older files.

Supabase shows a database password only while it is being set. If nobody wrote it
down, set a new one: open the project, then **Project Settings → Database → Reset
database password**, and put it in the GitHub secret. The app does not use it, so
nothing stops working meanwhile.

## Filling a new database

```bash
npm run -s db:import-sql > /tmp/import.sql     # refuses if the band is there
npx supabase db query --remote=$REF --file /tmp/import.sql
SUPABASE_URL=https://$REF.supabase.co SUPABASE_PUBLISHABLE_KEY=... npm run db:verify
```

`db:verify` compares with `content/`, so it only passes until somebody edits.

## Staying online

The free plan pauses a project after a week without enough activity in its
database. [`keep-online.yml`](../.github/workflows/keep-online.yml) reads a little
from both twice a day, which Supabase says is
[usually enough](https://supabase.com/kb/faqs/platform/free-project-pausing), but
does not promise. Only a paid plan is never paused.

Supabase emails about a week before pausing a project. A paused one is resumed
from the dashboard; until then the app keeps showing the copy on each device, but
nobody can sign in, edit or RSVP.
