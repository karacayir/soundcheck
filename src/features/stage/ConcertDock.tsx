import { ChevronLeft, ChevronRight, Pause, Play, X } from 'lucide-react'
import { cx, IconButton } from '@/design/primitives'
import type { Concert } from '@/features/score/useConcert'

const SMALL = 'max-sm:!size-9'

/** On stage: start when the band starts, and hardly anything to hit by mistake. */
export function ConcertDock({
  concert,
  written,
  ready,
  prev,
  next,
  onLeave,
}: {
  concert: Concert
  /** The tempo that it started with. */
  written: number
  /** There are bars to go through. */
  ready: boolean
  prev: { title: string; go: () => void } | null
  next: { title: string; go: () => void } | null
  onLeave: () => void
}) {
  const { running, held } = concert
  const bpm = Math.round(concert.bpm)
  const arrow = 'flex w-10 items-center justify-center text-[19px] text-ink-3 transition-colors hover:text-ink disabled:opacity-25'
  const Icon = running ? Pause : Play
  return (
    <>
      <p role="status" className="m-0 px-3 pb-2 text-center text-[13px] leading-snug text-ink-3">
        {!ready ? 'Without a chart it cannot know how long the parts are. Scroll by hand here.'
        : held ? 'It goes on from here.'
        : running ? ''
        : 'Press start together with the band. Scroll or tap to where you are, and it goes on from there.'}
      </p>
      <div className="sc-sh-lg flex items-center gap-1.5 rounded-full bg-card p-2.5 sm:gap-2">
        <IconButton className={SMALL} onClick={prev?.go} disabled={!prev} aria-label="Previous song" title={prev?.title}>
          <ChevronLeft size={17} strokeWidth={2.25} />
        </IconButton>
        <button
          type="button"
          disabled={!ready}
          onClick={concert.toggle}
          aria-label={running ? 'Hold the page' : 'Start with the band'}
          title={running ? 'Hold the page (Space)' : 'Start with the band (Space)'}
          className={cx(
            'sc-tight flex h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-full px-4 text-[15px] font-medium transition-colors disabled:opacity-30 sm:mx-auto sm:max-w-[20rem]',
            running ? 'bg-sunk text-ink-2 hover:text-ink' : 'bg-accent text-on-accent hover:bg-accent-hover',
          )}
        >
          <Icon size={16} strokeWidth={2.25} fill="currentColor" /> <span className="truncate">{running ? 'Hold' : 'Start'}</span>
        </button>
        <div role="group" aria-label="Pace" className="flex h-12 items-stretch rounded-full bg-sunk">
          <button type="button" aria-label="Slower" disabled={!ready} onClick={() => concert.pace(bpm - 1)} className={arrow}>
            −
          </button>
          <button
            type="button"
            aria-label={`${bpm} beats a minute${bpm === Math.round(written) ? '' : `, back to ${written}`}`}
            title={bpm === Math.round(written) ? 'Beats a minute' : `Back to ${written}`}
            disabled={bpm === Math.round(written)}
            onClick={() => concert.pace(written)}
            className={cx('sc-num min-w-8 text-center text-[16px] font-semibold', bpm === Math.round(written) ? 'text-ink' : 'text-accent')}
          >
            {bpm}
          </button>
          <button type="button" aria-label="Faster" disabled={!ready} onClick={() => concert.pace(bpm + 1)} className={arrow}>
            +
          </button>
        </div>
        <IconButton className={SMALL} onClick={onLeave} aria-label="Leave concert mode" title="Leave concert mode (F)">
          <X size={17} strokeWidth={2.25} />
        </IconButton>
        <IconButton className={SMALL} onClick={next?.go} disabled={!next} aria-label="Next song" title={next?.title}>
          <ChevronRight size={17} strokeWidth={2.25} />
        </IconButton>
      </div>
    </>
  )
}
