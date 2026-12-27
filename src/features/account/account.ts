import { BAND_SLUG, forgetPrivate, getContent } from '@/content'
import { refreshContent } from '@/content/sync'
import type { PersonName } from '@/content/types'
import { prefsStore, setPrefs } from '@/features/session/prefs'
import { supabase } from '@/lib/backend'
import { createStore, useStore } from '@/lib/store'

export type Contact = { email: string } | { phone: string }

export interface Account {
  status: 'loading' | 'out' | 'in'
  userId?: string
  /** The address or number they signed in with. */
  contact?: string
  /** Set when this account belongs to the band. */
  membership?: { access: 'owner' | 'editor'; member: { id: string; slug: string; name: string } | null }
}

const store = createStore<Account>({ status: 'loading' })

export function useAccount(): Account {
  return useStore(store)
}

/** Never rejects: without a connection the app simply behaves as signed out. */
export async function loadAccount(): Promise<void> {
  try {
    store.set(await readAccount())
  } catch {
    store.set({ status: 'out' })
  }
}

async function readAccount(): Promise<Account> {
  const db = await supabase()
  const { data } = await db.auth.getSession()
  const user = data.session?.user
  if (!user) return { status: 'out' }
  const base: Account = {
    status: 'in',
    userId: user.id,
    contact: user.email || (user.phone ? `+${user.phone}` : undefined),
  }
  const { data: rows } = await db
    .from('band_users')
    .select('access, bands!inner(slug), band_members(id, slug, name)')
    .eq('user_id', user.id)
    .eq('bands.slug', BAND_SLUG)
  const row = rows?.[0] as unknown as
    | { access: 'owner' | 'editor'; band_members: { id: string; slug: string; name: string } | null }
    | undefined
  return row ? { ...base, membership: { access: row.access, member: row.band_members } } : base
}

/** After anything that changes who this account is in the band. */
export async function reloadAccount(): Promise<void> {
  await loadAccount()
  await refreshContent().catch(() => {})
  const slug = store.get().membership?.member?.slug
  // They just told us who they are; no need to ask again on the setlist.
  if (slug && !prefsStore.get().memberId && getContent().memberById.has(slug)) {
    setPrefs({ memberId: slug, view: null })
  }
}

export async function sendCode(contact: Contact): Promise<void> {
  const { error } = await (await supabase()).auth.signInWithOtp(contact)
  if (error) throw error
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
  store.set({ status: 'out' })
  forgetPrivate()
}

export async function saveName(memberId: string, bandId: string, name: PersonName): Promise<void> {
  const { error } = await (await supabase())
    .from('member_profiles')
    .upsert({ member_id: memberId, band_id: bandId, first_name: name.first.trim(), last_name: name.last.trim() || null })
  if (error) throw error
  await refreshContent()
}
