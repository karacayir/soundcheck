import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import { contentPlugin } from './build/content-plugin.ts'

// Deliberately not the app's vite.config: tests need the alias and the bundled
// band, not the PWA service worker.
export default defineConfig({
  plugins: [contentPlugin()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
})
