import { safeStorage } from '@/lib/store'

/**
 * Whoever plays from a link, without an account, opens the app at the front
 * door. From there it has to be one tap to where they were yesterday.
 */
const KEY = 'soundcheck:last:v1'

export const rememberSetlist = (path: string): void => safeStorage.write(KEY, path)
export function lastSetlist(): string | null {
  const path = safeStorage.read(KEY)
  // A band and an event of it. An address of before also gets there.
  return path && /^\/[^/]+\/[^/]/.test(path) ? path : null
}
