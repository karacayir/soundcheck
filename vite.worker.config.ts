import { defineConfig } from 'vite'

/**
 * The second half of `npm run build`: worker/ as one file, next to the site it
 * belongs to. After it, so that the service worker does not list it as a file
 * to keep offline.
 */
export default defineConfig({
  publicDir: false,
  build: {
    ssr: 'worker/index.ts',
    outDir: 'dist',
    emptyOutDir: false,
    target: 'es2022',
    rolldownOptions: { output: { entryFileNames: '_worker.js' } },
  },
  ssr: { target: 'webworker', noExternal: true },
})
