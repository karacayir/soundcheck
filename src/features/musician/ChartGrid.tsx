import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Song } from '@/content/types'
import { Playhead, type Box } from '@/design/dust/Playhead'
import { Chip, Num, cx } from '@/design/primitives'
import { flattenBars, songToChart, type ChartSection } from '@/features/music/chart'
import { accidentalFor, transposeChord } from '@/features/music/transpose'
import { ChordSymbol } from './ChordSymbol'

/**
 * The bar grid. Four bars to a row. While the transport runs a block of
 * dust slides from bar to bar under the chords, so you can find your place from across a
 * stage without hunting.
 */
export function ChartGrid({
  song,
  keyOffset,
  playingBar,
}: {
  song: Song
  keyOffset: number
  /** Index into the flattened (repeat-expanded) bar list, or null when stopped. */
  playingBar: number | null
}) {
  const sections = useMemo(() => {
    const accidental = accidentalFor(song.key, keyOffset)
    return songToChart(song).map((section) => ({
      ...section,
      bars: section.bars.map((bar) => ({
        ...bar,
        chords: bar.chords.map((c) => transposeChord(c, keyOffset, accidental)),
      })),
    }))
  }, [song, keyOffset])

  const flat = useMemo(() => flattenBars(sections), [sections])
  const active =
    playingBar === null || flat.length === 0
      ? null
      : flat[((playingBar % flat.length) + flat.length) % flat.length]

  const ref = useRef<HTMLDivElement>(null)
  const box = useBarBox(ref, active ? `${active.sectionId}:${active.index}` : null)

  if (sections.length === 0) return null

  return (
    <div ref={ref} className="relative isolate flex flex-col gap-4">
      <Playhead box={box} />
      {sections.map((section) => (
        <SectionBlock
          key={section.id}
          section={section}
          activeBar={active?.sectionId === section.id ? active.index : null}
        />
      ))}
    </div>
  )
}

/** Where a bar sits inside the chart, tracked through rotation and resizing. */
function useBarBox(ref: React.RefObject<HTMLDivElement | null>, bar: string | null): Box | null {
  const [box, setBox] = useState<Box | null>(null)

  useLayoutEffect(() => {
    const chart = ref.current
    const cell = bar && chart?.querySelector<HTMLElement>(`[data-bar="${CSS.escape(bar)}"]`)
    if (!chart || !cell) {
      setBox(null)
      return
    }
    const measure = () => {
      const outer = chart.getBoundingClientRect()
      const inner = cell.getBoundingClientRect()
      setBox({
        x: inner.left - outer.left,
        y: inner.top - outer.top,
        width: inner.width,
        height: inner.height,
      })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(chart)
    return () => observer.disconnect()
  }, [ref, bar])

  return box
}

function SectionBlock({ section, activeBar }: { section: ChartSection; activeBar: number | null }) {
  const live = activeBar !== null

  return (
    <section className="sc-card pb-2">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 relative z-10 px-5 pt-4 pb-1.5">
        <span
          className={cx(
            'sc-tight text-[18px] font-medium transition-colors',
            live ? 'text-accent' : 'text-ink',
          )}
        >
          {section.label}
        </span>
        <Num className="text-[12px] text-ink-3">{section.bars.length} bars</Num>
        {section.repeat > 1 && <Chip>×{section.repeat}</Chip>}
        {section.cue && (
          <span className="text-[13px] text-ink-2">{section.cue}</span>
        )}
      </div>

      {/* Bars sit straight on the card, separated by barlines the way a chart
          is actually written — no tiles. The chords ride above the playhead. */}
      <div className="grid grid-cols-4 px-2">
        {section.bars.map((bar, i) => {
          const isActive = activeBar === bar.index
          return (
            <div
              key={bar.index}
              data-bar={`${section.id}:${bar.index}`}
              className={cx(
                'flex min-h-[3.75rem] items-center justify-center gap-1.5 px-1 py-3',
                'relative z-10 transition-colors duration-100',
                i % 4 !== 3 && !isActive && 'sc-barline',
                isActive && 'text-on-accent',
              )}
            >
              {bar.chords.length === 0 ? (
                <span className={isActive ? 'text-on-accent/40' : 'text-ink-3/40'}>·</span>
              ) : (
                bar.chords.map((chord, index) => (
                  <ChordSymbol
                    key={`${chord}-${index}`}
                    symbol={chord}
                    muted={isActive ? 'text-on-accent/65' : 'text-ink-3'}
                    className={cx(
                      'sc-tight leading-none font-semibold',
                      bar.chords.length > 2
                        ? 'text-[14px]'
                        : bar.chords.length > 1
                          ? 'text-[16px]'
                          : 'text-[21px]',
                    )}
                  />
                ))
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
