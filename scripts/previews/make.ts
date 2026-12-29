#!/usr/bin/env tsx
/**
 * Draws the pictures chat apps show above a link, in public/previews/. Only
 * needed after changing how they look or what is written on them:
 *
 *   npm run previews
 *
 * JPEG, because dust is close to noise and a PNG of it is several times larger.
 * WhatsApp shows nothing at all for a picture over 600 KB.
 */
import { statSync } from 'node:fs'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'
import { CARDS } from '../../worker/preview.ts'

const server = await createServer({ server: { port: 5199 }, logLevel: 'warn' })
await server.listen()
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
  for (const card of Object.keys(CARDS)) {
    await page.goto(`http://localhost:5199/scripts/previews/card.html?card=${card}`)
    await page.locator('body[data-ready]').waitFor()
    const path = `public/previews/${card}.jpg`
    await page.screenshot({ path, type: 'jpeg', quality: 78 })
    console.log(`wrote ${path}, ${Math.round(statSync(path).size / 1024)} KB`)
  }
} finally {
  await browser.close()
  await server.close()
}
