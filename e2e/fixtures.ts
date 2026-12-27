import { test as base } from '@playwright/test'

/**
 * Tests never reach a real database. Without an answer from it the app shows
 * its bundled copy, which is also exactly what a phone without wifi does.
 */
export const test = base.extend<{ offlineBackend: void }>({
  offlineBackend: [
    async ({ context }, use) => {
      await context.route(/\.supabase\.co\//, (route) => route.abort())
      await use()
    },
    { auto: true },
  ],
})

export { expect, type Page } from '@playwright/test'
