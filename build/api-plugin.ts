import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import type { ReadableStream } from 'node:stream/web'
import { loadEnv, type Connect, type Plugin } from 'vite'
import { answer, type Keys, type MayEdit } from '../worker/api/index.ts'
import { membersOf } from '../worker/api/members.ts'

/**
 * `/api/*` on this computer, by the same code that answers it on Cloudflare.
 * The keys are read from `.env.ai.local`, which git ignores, and never reach
 * the browser: nothing in there begins with `VITE_`.
 */
// The development server always works on the development database.
export function apiPlugin(mayEdit: MayEdit = membersOf('localhost')): Plugin {
  const serve = (use: (handler: Connect.NextHandleFunction) => void) => {
    const keys: Keys = loadEnv('ai', process.cwd(), ['GEMINI_', 'YOUTUBE_', 'WAVESPEED_'])
    use((req, res, next) => {
      if (!req.url?.startsWith('/api/')) return next()
      answer(requestOf(req), keys, mayEdit).then((response) => send(response, res), next)
    })
  }
  return {
    name: 'soundcheck:api',
    configureServer: (server) => serve((handler) => server.middlewares.use(handler)),
    configurePreviewServer: (server) => serve((handler) => server.middlewares.use(handler)),
  }
}

function requestOf(req: IncomingMessage): Request {
  const headers = new Headers()
  for (const [name, value] of Object.entries(req.headers)) if (typeof value === 'string' && !name.startsWith(':')) headers.set(name, value)
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD'
  return new Request(new URL(req.url!, 'http://localhost'), {
    method: req.method,
    headers,
    ...(hasBody ? { body: Readable.toWeb(req) as globalThis.ReadableStream, duplex: 'half' } : {}),
  } as RequestInit)
}

function send(response: Response, res: ServerResponse): void {
  res.writeHead(response.status, Object.fromEntries(response.headers))
  if (!response.body) return void res.end()
  Readable.fromWeb(response.body as ReadableStream).on('error', () => res.destroy()).pipe(res)
}
