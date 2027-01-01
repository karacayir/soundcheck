import { GripVertical } from 'lucide-react'
import { useMemo, useState } from 'react'
import { readable } from '@/design/dust/Atmosphere'
import { River, useRows } from '@/design/dust/River'
import { tempoHeat } from '@/design/dust/heat'
import { cx, Num } from '@/design/primitives'
import { clock } from '@/content/from-database'
import { formatDuration } from '@/features/band/runtime'
import { useReorder } from '@/features/setlist/useReorder'
import { Arrive, Facts, Telling } from './Arrive'
import { NIGHT, type Entry } from './story'

const nameOf = (entry: Entry) => (entry.kind === 'song' ? entry.song : entry.title)

export function TheNight() {
  return (
    <div className="mx-auto max-w-[1080px] px-5">
      <Telling title="The night, in the right order.">
        Drag a song, and it is another evening. The grain along the edge is the tempo: blue is slow, orange is fast, and where it stops there is time for a drink.
      </Telling>
      <Arrive className="mt-10 sm:mt-14">
        <Night />
      </Arrive>
      <Facts
        className="mt-12 sm:mt-16"
        items={[
          { title: 'For everybody, or only for you', body: 'Send the setlist as a link, or keep it in the band until the lights go on.' },
          { title: 'Nobody turns the page', body: 'On stage the words and the chords move along by themselves, at the speed of the band.' },
          { title: 'On paper too', body: 'One button prints it large enough to read from the floor.' },
        ]}
      />
    </div>
  )
}

function Night() {
  const [night, setNight] = useState<readonly Entry[]>(NIGHT)
  const [told, setTold] = useState('')
  const river = useRows(useMemo(() => night.map((entry) => ({ heat: entry.kind === 'song' ? tempoHeat(entry.tempo) : null, presence: 1 })), [night]))

  const move = (from: number, to: number) => {
    if (to < 0 || to >= night.length || to === from) return
    const next = [...night]
    next.splice(to, 0, ...next.splice(from, 1))
    setNight(next)
    setTold(`${nameOf(night[from]!)} is number ${to + 1} now.`)
  }
  const onPointerDown = useReorder(river.ref, true, move)

  const seconds = night.reduce((sum, entry) => sum + (entry.kind === 'song' ? entry.seconds : entry.minutes * 60), 0)
  let number = 0
  return (
    // The cloud of the page stays out of it. The only grain in here is the tempo.
    <div ref={readable}>
      <div className="flex items-baseline justify-between gap-4 pb-3">
        <h3 className="m-0 text-[22px]">Running order</h3>
        <span className="text-[14px] text-ink-3">
          <Num>{night.filter((entry) => entry.kind === 'song').length}</Num> songs, <Num>{formatDuration(seconds)}</Num>
        </span>
      </div>
      <div ref={river.ref} role="list" aria-label="Running order" onPointerDown={onPointerDown} className="sc-sortable relative -mx-5 select-none sm:mx-0">
        <River vertical middle={{ phone: 0, wide: 0.5 }} density={0.5} stretches={river.stretches} length={river.length} className="absolute top-0 left-0 h-full w-[26px] sm:w-[44px]" />
        {night.map((entry, i) => (
          <div
            key={nameOf(entry)}
            role="listitem"
            data-row
            tabIndex={0}
            aria-label={`${nameOf(entry)}. Alt and arrow keys move it.`}
            onKeyDown={(event) => {
              const by = event.altKey ? { ArrowUp: -1, ArrowDown: 1 }[event.key] : undefined
              if (!by) return
              event.preventDefault()
              move(i, i + by)
            }}
            className="group cursor-grab outline-offset-[-3px]"
          >
            {entry.kind === 'break' ? (
              <div className="flex items-baseline gap-3 py-6 pl-[38px] font-mono text-[13px] font-medium text-ink-2 sm:pl-[72px]">
                {entry.title} <span className="text-ink-3">{entry.minutes} min</span>
              </div>
            ) : (
              <div className="sc-rule flex items-center gap-4 bg-bottom py-[15px] pr-5 pl-[38px] sm:pl-[72px]">
                <Num className="relative w-6 text-[13px] font-medium text-ink-3">
                  <span className="transition-opacity duration-200 [@media(hover:hover)]:group-hover:opacity-0">{String(++number).padStart(2, '0')}</span>
                  <GripVertical aria-hidden size={16} strokeWidth={2.25} className="absolute top-1/2 left-0 -translate-y-1/2 opacity-0 transition-opacity duration-200 [@media(hover:hover)]:group-hover:opacity-100" />
                </Num>
                <span className="sc-tight min-w-0 flex-1 truncate text-[19px] font-medium sm:text-[21px]">{entry.song}</span>
                <Num className="text-[13px] text-ink-3 max-sm:hidden">{clock(entry.seconds)}</Num>
                <Num className={cx('w-9 text-right text-[15px] font-semibold')}>{entry.key}</Num>
                <Num className="w-8 text-right text-[13px] text-ink-3">{entry.tempo}</Num>
              </div>
            )}
          </div>
        ))}
      </div>
      <p aria-live="polite" className="sr-only">
        {told}
      </p>
    </div>
  )
}
