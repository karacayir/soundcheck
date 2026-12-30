import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types.ts'

/**
 * One build is deployed to both sites, so which database to use is decided by
 * where the page is running. The keys are the publishable kind: they identify
 * the project and grant nothing by themselves. Row level security does that.
 */
const PRODUCTION = {
  url: 'https://hrcurmnqyzwwnheapsmw.supabase.co',
  key: 'sb_publishable_fNB9lWpRyYB_Twfnm0Y3wg_jrrdn60p',
}
const DEVELOPMENT = {
  url: 'https://lhqxnqdhwzqvptrsplqq.supabase.co',
  key: 'sb_publishable_7Z7N6JKDl1wKF_-tZRo1Zg_eX6PAvHL',
}

export function backendFor(hostname: string): typeof PRODUCTION {
  const development =
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    // `npm run dev` in a codespace, opened in the browser
    hostname.endsWith('.app.github.dev') ||
    // dev.soundcheck-live.pages.dev and every preview; the live site has no prefix
    hostname.endsWith('.soundcheck-live.pages.dev')
  return development ? DEVELOPMENT : PRODUCTION
}

/** Set to true once an SMS provider is configured in Supabase (see docs/DATABASE.md). */
export const PHONE_SIGN_IN = false

let client: Promise<SupabaseClient<Database>> | null = null

/** Loaded on demand, so the client library never delays the first screen. */
export function supabase(): Promise<SupabaseClient<Database>> {
  client ??= import('@supabase/supabase-js').then(({ createClient }) => {
    const { url, key } = import.meta.env.DEV ? DEVELOPMENT : backendFor(window.location.hostname)
    return createClient<Database>(url, key, { auth: { detectSessionInUrl: false } })
  })
  return client
}

/** Turns what Supabase says into something a person can act on. */
export function explain(error: unknown): string {
  const { code, message, name } = (error ?? {}) as { code?: string; message?: string; name?: string }
  if (code === 'over_email_send_rate_limit' || code === 'over_sms_send_rate_limit') {
    return 'Too many codes were sent just now. Wait a minute and try again.'
  }
  if (code === 'otp_expired') return 'That code is wrong or has expired.'
  if (code === '42501') return 'You are not allowed to do that. Are you signed in with the right address?'
  if (name === 'AuthRetryableFetchError' || /fetch|network/i.test(message ?? '')) {
    return 'No connection. Try again when you are online.'
  }
  return message || 'Something went wrong. Try again.'
}
