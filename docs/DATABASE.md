# Database and sign-in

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

## Who can do what

| | Signed out | Signed in | Band editor | Band owner |
| --- | --- | --- | --- | --- |
| Songs, setlists, events, roster of a public band | read | read | read, edit | read, edit |
| Lyrics, full names, edit history | no | no | yes | yes |
| RSVP to an event that is open for it | no | own answer | sees all answers | sees all answers |
| Invite or remove people, band name, visibility | no | no | no | yes |

New bands are private. Songs, setlists and events are archived, never deleted.
Saving a song that somebody else changed meanwhile is refused.

Songs are identified by a uuid. The slug is only the readable end of the web
address, and is numbered when two songs in a band share a name.

## Joining the band

The roster exists without accounts; an account takes over a name on it.

- **Link:** the owner opens the band page, *Invite*, and copies a link for one
  person, or one for everybody where people pick their own name.
- **Email:** the owner saves an address next to a name, and whoever signs in
  with that address gets it. Phone numbers work the same way in the database.

Joining asks for a first and last name. Signed-in band members see full names;
everybody else sees the short one from the roster. Full names live in
`member_profiles`, never in `content/`, which is public.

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

Add a file to `supabase/migrations/`; never change tables in the dashboard.
Try it on dev before production.

```bash
npx supabase login
REF=lhqxnqdhwzqvptrsplqq

npx supabase db push --remote=$REF --dry-run
npx supabase db push --remote=$REF

# access rules: success is the error "ALL ACCESS RULES HOLD"
npx supabase db query --remote=$REF --file supabase/tests/access_rules.sql

# codes, invites, editing and RSVPs end to end, on dev, cleaning up afterwards
SUPABASE_SECRET_KEY=... npm run db:check-sign-in
```

A deploy does not apply migrations. Apply them to production before merging code
that needs them, and keep them compatible with the version that is live.

## Filling a new database

```bash
npm run -s db:import-sql > /tmp/import.sql     # refuses if the band is there
npx supabase db query --remote=$REF --file /tmp/import.sql
SUPABASE_URL=https://$REF.supabase.co SUPABASE_PUBLISHABLE_KEY=... npm run db:verify
```

`db:verify` compares with `content/`, so it only passes until somebody edits.

## Not there yet

The free plan has no backups, and pauses a project after about a week with
hardly any use. A paused project is resumed from the dashboard; until then the
app keeps showing the copy on each device.
