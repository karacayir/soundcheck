import type { SetlistItem } from '@/content/types'
import { estimateSeconds } from '@/features/music/chart'

/** How long a set takes, breaks included. Null when that is mostly a guess. */
export function runtimeOf(items: readonly SetlistItem[]): number | null {
  let seconds = 0
  let known = 0
  let unknown = 0
  for (const item of items) {
    if (item.kind === 'break') {
      seconds += (item.minutes ?? 0) * 60
      continue
    }
    const estimate = estimateSeconds(item.song_)
    if (estimate === null) unknown += 1
    else {
      seconds += estimate
      known += 1
    }
  }
  return known > unknown ? seconds : null
}

export function formatDuration(seconds: number): string {
  const total = Math.round(seconds / 60)
  const h = Math.floor(total / 60)
  const m = total % 60
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

export const songsIn = (items: readonly SetlistItem[]): number => items.filter((i) => i.kind === 'song').length
export const songsWord = (n: number): string => `${n} song${n === 1 ? '' : 's'}`
