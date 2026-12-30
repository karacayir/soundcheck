/**
 * Runs on Cloudflare for every address but the files listed in
 * public/_routes.json: a band can be anywhere below the domain. It gives
 * every page the preview its link shows in a chat (see preview.ts), and only
 * when a phone has no copy of the app yet: after that the service worker
 * answers. And it asks the services that adding a song needs (see api/).
 * Everything else, and the app itself, is still plain files.
 */
import { backendFor } from '../src/lib/backend.ts'
import { answer, type Keys } from './api/index.ts'
import { membersOf } from './api/members.ts'
import { previewFor, SITE, withPreview, type Ask } from './preview.ts'

interface Env extends Keys {
  /** The files of this deployment. */
  ASSETS: { fetch(request: Request | URL): Promise<Response> }
}

/** Nobody should wait for the app because of a preview. */
const PATIENCE_MS = 1000

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname.startsWith('/api/')) return answer(request, env, membersOf(url.hostname))
    // A file has a dot in its name, and a page never has.
    if (request.method === 'GET' && !/\.[^/]*$/.test(url.pathname)) {
      try {
        const page = await pageWithPreview(url, env)
        if (page.ok) return page
      } catch {
        // Then without a preview: the app has to open whatever happens here.
      }
    }
    return env.ASSETS.fetch(request)
  },
}

async function pageWithPreview(url: URL, env: Env): Promise<Response> {
  const [page, preview] = await Promise.all([
    // By its address alone. With the browser's headers the answer could be
    // "you already have it", and there would be no page to put anything in.
    env.ASSETS.fetch(new URL('/', url)),
    previewFor(url, askAt(url.hostname)).catch(() => SITE),
  ])
  const headers = new Headers(page.headers)
  // These describe the file, not what is made of it here.
  headers.delete('etag')
  headers.delete('content-length')
  return new Response(withPreview(await page.text(), preview, url.origin), { status: page.status, headers })
}

function askAt(hostname: string): Ask {
  const { url, key } = backendFor(hostname)
  // For all that is asked together: one question can lead to another.
  const signal = AbortSignal.timeout(PATIENCE_MS)
  return async (table, query) => {
    const response = await fetch(`${url}/rest/v1/${table}?${new URLSearchParams(query)}`, {
      headers: { apikey: key },
      signal,
      // A link in a group chat is fetched many times within a minute.
      cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 60 } },
    } as RequestInit)
    if (!response.ok) throw new Error(`${table}: ${response.status}`)
    return response.json()
  }
}
