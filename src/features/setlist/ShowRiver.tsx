import { useMemo } from 'react'
import { useContent } from '@/content'
import type { Concert, SetlistItem } from '@/content/types'
import { River } from '@/design/dust/River'
import { tempoHeat, type Stretch } from '@/design/dust/heat'

/** Average heat of a running order: the colour of the night as a whole. */
export function setHeat(items: SetlistItem[]): number {
  const heats = items.flatMap((i) => (i.kind === 'song' && i.song_.tempo ? [tempoHeat(i.song_.tempo)] : []))
  return heats.length > 0 ? heats.reduce((a, b) => a + b, 0) / heats.length : 0.5
}

/**
 * A show at a glance, first song on the left: a thin line along the edge of a
 * card. No two sets draw the same one.
 */
export function ShowRiver({ concert, className }: { concert: Concert; className?: string }) {
  const { setlistItems } = useContent()
  const stretches = useMemo<Stretch[]>(
    () =>
      setlistItems(concert).map((item, i) => ({
        from: i,
        to: i + 1,
        heat: item.kind === 'song' ? tempoHeat(item.song_.tempo) : null,
        presence: 1,
      })),
    [concert, setlistItems],
  )
  return <River stretches={stretches} length={stretches.length} density={0.3} className={className} />
}
