#!/usr/bin/env tsx
/**
 * Everyone is invited by the band's owner, so the first owner has to come from
 * outside the app. Prints the SQL to run on stdout and the link to open on
 * stderr; the link works once, for a day.
 *
 *   npm run -s db:owner-invite -- burak https://dev.soundcheck-live.pages.dev > invite.sql
 */
import { createHash, randomBytes } from 'node:crypto'
import { loadContent } from '../build/load-content.ts'

const [member, site] = process.argv.slice(2)
const { band } = loadContent()
if (!band.members.some((m) => m.id === member) || !site) {
  console.error(`usage: db:owner-invite -- <${band.members.map((m) => m.id).join('|')}> <site url>`)
  process.exit(1)
}

const token = randomBytes(32).toString('hex')
const hash = createHash('sha256').update(token).digest('hex')

console.log(`insert into public.band_invites (band_id, member_id, access, token_hash, expires_at)
select band_id, id, 'owner', '\\x${hash}', now() + interval '1 day'
from public.band_members
where slug = '${member}' and band_id = (select id from public.bands where slug = '${band.slug}')
returning expires_at;`)
console.error(`${new URL(`/join?band=${band.slug}`, site).href}#${token}`)
