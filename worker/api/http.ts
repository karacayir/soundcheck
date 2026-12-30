/** Something the app can show as it is. */
export class Refused extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

/** Asks another service. Anything but a good answer is an error with its name in it, and never with a key. */
export async function ask(name: string, url: string | URL, init: RequestInit & { patience?: number; keep?: number } = {}): Promise<Response> {
  const { patience = 15_000, keep, ...rest } = init
  const response = await fetch(url, {
    ...rest,
    signal: AbortSignal.timeout(patience),
    // Cloudflare answers the same question again without asking them. Elsewhere this does nothing.
    ...(keep ? { cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': keep } } } : {}),
  } as RequestInit)
  if (response.ok) return response
  const said = (await response.text().catch(() => '')).slice(0, 300)
  console.error(`${name} answered ${response.status}: ${said}`)
  // Asking again does not help before somebody has paid.
  if (response.status === 402 || /insufficient[\s_]*(credit|quota|balance|fund)/i.test(said)) throw new Refused(503, `${name} has no credit left.`)
  throw new Refused(response.status === 429 ? 429 : 502, response.status === 429 ? `${name} is busy. Try again in a moment.` : `${name} did not answer.`)
}

export const askFor = async <T>(...args: Parameters<typeof ask>): Promise<T> => (await (await ask(...args)).json()) as T
