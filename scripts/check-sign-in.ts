#!/usr/bin/env tsx
/**
 * The whole way in, against a real project: a code for a throwaway account, an
 * owner's invite, editing, the RSVP. Codes come from the admin API instead of
 * an inbox. Everything it creates is removed again. Development project only.
 *
 *   SUPABASE_SECRET_KEY=... npm run db:check-sign-in
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import { backendFor } from '../src/lib/backend.ts'

const secret = process.env.SUPABASE_SECRET_KEY
if (!secret) throw new Error('set SUPABASE_SECRET_KEY to the development project secret key')
const { url, key } = backendFor('localhost')
const options = { auth: { persistSession: false } }
const admin = createClient(url, secret, options)

function ok<T>(what: string, result: { data: T; error: unknown }): NonNullable<T> {
  if (result.error) throw new Error(`${what}: ${JSON.stringify(result.error)}`)
  console.log(`✓ ${what}`)
  return result.data as NonNullable<T>
}
function check(what: string, good: boolean): void {
  if (!good) throw new Error(`failed: ${what}`)
  console.log(`✓ ${what}`)
}

const users: string[] = []
async function signIn(email: string): Promise<SupabaseClient> {
  const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email })
  if (error) throw error
  users.push(data.user.id)
  const client = createClient(url, key, options)
  ok(`${email.split('-')[0]} signs in with a code`, await client.auth.verifyOtp({
    email, token: data.properties.email_otp, type: 'email',
  }))
  return client
}

const run = randomUUID().slice(0, 8)
const address = (who: string) => `${who}-${run}@example.test`
let band = ''
try {
  const made = ok('make a throwaway band', await admin.from('bands')
    .insert({ slug: `check-${run}`, name: 'Check', visibility: 'public' }).select().single())
  band = made.id
  const member = ok('add a member', await admin.from('band_members')
    .insert({ band_id: band, slug: 'kim', first_name: 'Kim', position: 0 }).select().single())
  const song = ok('add a song', await admin.from('songs').insert({ band_id: band, title: 'Işık' }).select().single())
  check('the song address is made from its title', song.slug === 'isik')
  const event = ok('add an event', await admin.from('events')
    .insert({ band_id: band, slug: 'gig', title: 'Gig', rsvp_open: true }).select().single())

  const owner = await signIn(address('owner'))
  ok('make the owner', await admin.from('band_users').insert({ band_id: band, user_id: users[0], access: 'owner' }).select())
  ok('owner invites by email', await owner.rpc('create_invite', { band, member: member.id, email: address('kim') }))

  const kim = await signIn(address('kim'))
  check('kim is matched by email', ok('kim claims', await kim.rpc('claim_invites')) === 1)
  const fields = { title: 'Işık 2', meter: '4/4', feel: 'straight', style: 'pop', chart: song.chart }
  ok('kim edits the song', await kim.rpc('save_song', { song: song.id, base_version: 1, fields, lyrics: 'la' }))
  const again = await kim.rpc('save_song', { song: song.id, base_version: 1, fields })
  check('a stale edit is refused with 409', again.status === 409)

  const guest = await signIn(address('guest'))
  const words = await guest.from('song_lyrics').select('*').eq('band_id', band)
  check('a guest gets no lyrics of a private band', words.error === null && words.data.length === 0)
  ok('a guest answers', await guest.from('event_rsvps')
    .upsert({ event_id: event.id, band_id: band, name: 'G', status: 'going', guests: 1 }, { onConflict: 'event_id,user_id' }).select())
  ok('and changes the answer', await guest.from('event_rsvps')
    .upsert({ event_id: event.id, band_id: band, name: 'G', status: 'going', guests: 2 }, { onConflict: 'event_id,user_id' }).select())
  check('the headcount is right', ok('count', await createClient(url, key, options).rpc('event_headcount', { event: event.id })) === 3)
} finally {
  if (band) await admin.from('bands').delete().eq('id', band)
  for (const id of users) await admin.auth.admin.deleteUser(id)
  const left = await admin.from('bands').select('id').eq('slug', `check-${run}`)
  console.log(left.data?.length === 0 ? '✓ cleaned up' : '✗ cleanup left something behind')
}
