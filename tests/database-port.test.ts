import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/** Linux lends ports from here up to outgoing connections. */
const FIRST_LENT = 32768

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

describe('the local database port', () => {
  const port = Number(/"db": \{[^}]*"port": (\d+)/.exec(read('supabase/config.jsonc'))?.[1])

  it('cannot be taken by an outgoing connection', () => {
    expect(port).toBeGreaterThan(1024)
    expect(port).toBeLessThan(FIRST_LENT)
  })

  it('is the one the backup scripts use', () => {
    for (const script of ['scripts/restore.sh', 'scripts/verify-backup.sh']) {
      const used = [...read(script).matchAll(/127\.0\.0\.1:(\d+)/g)].map((m) => Number(m[1]))
      expect(used, script).toEqual([port])
    }
  })
})
