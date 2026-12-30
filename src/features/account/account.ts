import { useMemo } from 'react'
import { forgetOtherBands, getContent, moveBand, nowAt, useContent } from '@/content'
import { alsoKeepFresh, refreshContent } from '@/content/sync'
import type { Place } from '@/features/people/places'
import type { Profile } from '@/features/people/types'
import { prefsStore, setPrefs } from '@/features/session/prefs'
import { supabase } from '@/lib/backend'
import { createStore, safeStorage, useStore } from '@/lib/store'

export type Contact = { email: string } | { phone: string }

export interface Membership {
  access: 'owner' | 'editor'
  member: { id: string; slug: string } | null
  band: { id: string; slug: string; name: string; photo: string | null; personal: boolean }
}

export interface Account {
  status: 'loading' | 'out' | 'in'
  userId?: string
  /** The address or number they signed in with. */
  contact?: string
  /** Every band this account belongs to, and its own songbook. */
  memberships: Membership[]
  /** Null: there is none, so they were never here or did not finish the welcome. Undefined: not known yet. */
  profile?: Profile | null
}

const OUT: Account = { status: 'out', memberships: [] }

/**
 * Who was here the last time, so that the first screen is the right one and a
 * venue without wifi still knows who you are. The database has the last word.
 */
const KEPT = 'soundcheck:me:v1'
function kept(): Account {
  try {
    const account = JSON.parse(safeStorage.read(KEPT) ?? 'null') as Account | null
    if (account?.userId && Array.isArray(account.memberships)) return { ...account, status: 'in' }
  } catch {
    // Then it is not known yet.
  }
  return { status: 'loading', memberships: [] }
}

const store = createStore<Account>(kept(), (account) => {
  if (account.status === 'in') safeStorage.write(KEPT, JSON.stringify(account))
  else if (account.status === 'out') safeStorage.remove(KEPT)
})
alsoKeepFresh(() => store.get().memberships.map((m) => m.band.slug))

export const getAccount = (): Account => store.get()

const inBand = (account: Account, slug: string) => account.memberships.find((m) => nowAt(m.band.slug) === slug)

/** With `membership`: what they are in the band that is open. Not set for a guest. */
export function useAccount(): Account & { membership?: Membership } {
  const account = useStore(store)
  const { band } = useContent()
  return useMemo(() => ({ ...account, membership: inBand(account, band.slug) }), [account, band.slug])
}

/** Where a band of theirs most likely is as well. */
export function useOwnPlace(): Place | null {
  const { city, country } = useStore(store).profile ?? {}
  return useMemo(() => (city && country ? { city, country } : null), [city, country])
}

/** Never rejects: without a connection the app goes by what it knew. */
export async function loadAccount(): Promise<void> {
  try {
    store.set(await readAccount())
  } catch {
    if (store.get().status !== 'in') store.set(OUT)
  }
  sayWhoIAm()
}

async function readAccount(): Promise<Account> {
  const db = await supabase()
  const { data } = await db.auth.getSession()
  const user = data.session?.user
  if (!user) return OUT
  const [bands, profile] = await Promise.all([
    db.from('band_users').select('access, bands!inner(id, slug, name, photo, personal_of), band_members(id, slug)').eq('user_id', user.id),
    db.from('profiles').select('*, profile_details(born_on, reasons)').eq('user_id', user.id).maybeSingle(),
  ])
  const before = store.get().userId === user.id ? store.get() : null
  // Somebody else in the band can have moved it to another address.
  for (const { bands: band } of bands.data ?? []) {
    const was = before?.memberships.find((m) => m.band.id === band.id)?.band.slug
    if (was && was !== band.slug) moveBand(was, band.slug)
  }
  return {
    status: 'in',
    userId: user.id,
    contact: user.email || (user.phone ? `+${user.phone}` : undefined),
    memberships: bands.error
      ? (before?.memberships ?? [])
      : bands.data.map((row) => ({
          // The database allows only these two (see docs/SCHEMA.md); its types say text.
          access: row.access as Membership['access'],
          member: row.band_members,
          band: { id: row.bands.id, slug: row.bands.slug, name: row.bands.name, photo: row.bands.photo, personal: Boolean(row.bands.personal_of) },
        })),
    profile: profile.error ? before?.profile : (profile.data as Profile | null),
  }
}

/** They just told us who they are; no need to ask again on the setlist. */
export function sayWhoIAm(): void {
  const { band, memberById } = getContent()
  const slug = inBand(store.get(), band.slug)?.member?.slug
  if (slug && !prefsStore.get().memberId && memberById.has(slug)) setPrefs({ memberId: slug, view: null })
}

/** After anything that changes who this account is. */
export async function reloadAccount(): Promise<void> {
  await loadAccount()
  await refreshContent().catch(() => {})
  sayWhoIAm()
}

/** Shown at once. Whoever changes something of it sends it to the database as well. */
export function patchProfile(patch: Partial<Profile>): void {
  store.set((account) => (account.profile ? { ...account, profile: { ...account.profile, ...patch } } : account))
}

/** Moves the page of a band, or their own one, to `/<wanted>`. What has the old address finds the new one. */
export async function chooseAddress(wanted: string, bandId?: string): Promise<void> {
  const { error } = await (await supabase()).rpc('choose_address', { wanted, band: bandId })
  if (error) throw error
  const { memberships } = store.get()
  // Their own songs are below their own address.
  const moved = memberships.find((m) => (bandId ? m.band.id === bandId : m.band.personal))
  if (moved) moveBand(moved.band.slug, wanted)
  store.set((account) => ({
    ...account,
    memberships: account.memberships.map((m) => (m === moved ? { ...m, band: { ...m.band, slug: wanted } } : m)),
    profile: account.profile && !bandId ? { ...account.profile, slug: wanted } : account.profile,
  }))
}

/** Thrown for an address that nobody has invited. */
export const NOT_INVITED = { code: 'not_invited', message: 'There is no account with that address. Soundcheck is invite only: ask somebody who is here for a link.' }

/**
 * `mayJoin`: they came by an invite, or are a guest who answers for a show, so
 * an address that is new here gets an account. Anywhere else it does not,
 * unless a band has invited that very address.
 */
export async function sendCode(contact: Contact, mayJoin = false): Promise<void> {
  const db = await supabase()
  const send = (shouldCreateUser: boolean) => db.auth.signInWithOtp({ ...contact, options: { shouldCreateUser } })
  const { error } = await send(mayJoin)
  if (!error) return
  if (mayJoin || !['otp_disabled', 'signup_disabled', 'user_not_found'].includes(error.code ?? '')) throw error
  const invited = 'email' in contact ? await db.rpc('is_address_invited', { address: contact.email }) : null
  if (!invited?.data) throw NOT_INVITED
  const again = await send(true)
  if (again.error) throw again.error
}

export async function enterCode(contact: Contact, token: string): Promise<void> {
  const db = await supabase()
  const { error } = await db.auth.verifyOtp(
    'email' in contact ? { ...contact, token, type: 'email' } : { ...contact, token, type: 'sms' },
  )
  if (error) throw error
  // Picks up any invite the owner addressed to this email or phone.
  await db.rpc('claim_invites')
  await reloadAccount()
}

export async function signOut(): Promise<void> {
  // 'local': works without a connection, and leaves their other devices alone.
  await (await supabase()).auth.signOut({ scope: 'local' })
  store.set(OUT)
  forgetOtherBands()
  for (const key of safeStorage.keys()) if (key.startsWith('soundcheck:seen:')) safeStorage.remove(key)
}
