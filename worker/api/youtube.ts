import type { Video } from '../../src/features/adding/types.ts'
import { askFor } from './http.ts'

const API = 'https://www.googleapis.com/youtube/v3'

interface Details {
  id: string
  snippet: { title: string; channelTitle: string; liveBroadcastContent: string; thumbnails: Record<string, { url: string }> }
  contentDetails: { duration: string }
  status: { embeddable: boolean }
}

const secondsOf = (iso: string) => {
  const [, d, h, m, s] = iso.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/) ?? []
  return Number(d ?? 0) * 86_400 + Number(h ?? 0) * 3600 + Number(m ?? 0) * 60 + Number(s ?? 0)
}
/** YouTube writes titles for a web page. */
const unescape = (text: string) => text.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")

export async function videosById(ids: string[], key: string): Promise<Video[]> {
  if (!ids.length) return []
  const { items = [] } = await askFor<{ items?: Details[] }>('YouTube', `${API}/videos?part=snippet,contentDetails,status&id=${ids.join(',')}`, {
    headers: { 'X-goog-api-key': key },
    keep: 3600,
  })
  const found = new Map(items.map((item) => [item.id, item]))
  return ids.flatMap((id) => {
    const item = found.get(id)
    if (!item || item.snippet.liveBroadcastContent !== 'none') return []
    const { title, channelTitle, thumbnails } = item.snippet
    return [{ id, title: unescape(title), channel: channelTitle, seconds: secondsOf(item.contentDetails.duration), art: (thumbnails['medium'] ?? thumbnails['default'])!.url }]
  })
}

/** Google allows a hundred of these a day, so the same question is asked once a week. */
export async function searchVideos(query: string, key: string): Promise<Video[]> {
  const { items = [] } = await askFor<{ items?: Array<{ id: { videoId?: string } }> }>(
    'YouTube',
    `${API}/search?part=id&type=video&videoEmbeddable=true&maxResults=15&q=${encodeURIComponent(query)}`,
    { headers: { 'X-goog-api-key': key }, keep: 7 * 86_400 },
  )
  const videos = await videosById(items.flatMap((item) => item.id.videoId ?? []), key)
  // A whole concert is not one song. "Topic" videos are the shops' own, and they are closed to listeners like ours.
  return videos.filter((v) => v.seconds >= 60 && v.seconds <= 15 * 60 && !v.channel.endsWith(' - Topic'))
}
