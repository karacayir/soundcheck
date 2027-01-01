import { RotateCw, Undo2 } from 'lucide-react'
import { cx } from '@/design/primitives'
import { tryAgain, undo, useJob, type Job } from './job'
import { hearingSaid } from './recorded'

interface FillingProps {
  slug: string
  said: string
  /** From 0 to 1. */
  done: number
  stuck: boolean
  /** There is nothing left to wait for. It can still be taken back. */
  finished: boolean
  /** It is there, but something in it is missing that may be found another time. */
  again: boolean
}

/**
 * What the app is doing for a song that was added from this phone. Null when
 * nothing is. Nobody waits for a blank one, so that only says when it is stuck.
 */
export function useFilling(slug: string): FillingProps | null {
  const job = useJob(slug)
  return job && (job.way !== 'blank' || job.state === 'stuck') ? { slug, ...describe(job) } : null
}

/** Listening is most of it, and the only part that says how far it is. */
export function describe({ state, got, problem, made, way }: Pick<Job, 'state' | 'got' | 'problem' | 'made' | 'way'>): Omit<FillingProps, 'slug'> {
  const parts = { stuck: false, finished: false, again: false }
  if (state === 'stuck') return { ...parts, said: problem, done: 0, stuck: true }
  if (state === 'partly') return { ...parts, finished: true, again: true, done: 1, said: `${way === 'recording' ? 'Added, but still empty. The recording could not be read just now.' : lacking(got)} The app tries again by itself.` }
  if (state === 'done' && got?.problem) return { ...parts, finished: true, done: 1, said: `Added, but empty. ${got.problem}` }
  if (state === 'done') {
    const nothing = made && got?.parts !== 'there' && got?.words !== 'there'
    // Whoever listens never writes down what is sung.
    if (way === 'recording' && !nothing && got?.words !== 'there') return { ...parts, finished: true, done: 1, said: 'Added, without its words. Have a look before you rely on it.' }
    return { ...parts, finished: true, done: 1, said: !made ? 'Added' : nothing ? 'Added. Nothing was found, so it is empty.' : 'Added. Have a look before you rely on it.' }
  }
  if (!made) return { ...parts, said: 'Adding it to the setlist', done: 0.5 }
  if (way === 'recording' && got?.parts !== 'there') return { ...parts, ...hearingSaid({ sent: got?.sent, heard: got?.heard ?? 0, chords: got?.chords === 'there' }) }
  if (!got || got.words === 'waiting') return { ...parts, said: 'Looking for the words', done: 0.06 }
  const chords = got.chords === 'waiting' ? 0 : 0.2
  if (got.parts === 'waiting') {
    return { ...parts, said: got.heard > 0 ? `Listening to the song, ${Math.round(got.heard * 100)}%` : 'Starting to listen', done: 0.15 + 0.55 * got.heard + chords }
  }
  return { ...parts, said: got.chords === 'waiting' ? 'Reading the chords' : 'Putting it together', done: 0.7 + chords }
}

/** Adding a song never fails because of somebody who does not answer. It says what is not there yet. */
function lacking(got: Job['got']): string {
  const { failed = [], words, parts } = got ?? {}
  if (words !== 'there' && parts !== 'there') return 'Added, but still empty. Nobody could be asked about it just now.'
  if (failed.includes('chords')) return 'Added, still without chords. Nobody could look them up just now.'
  if (failed.includes('parts')) return 'Added. Nobody could listen to it just now, so its parts are a guess.'
  return 'Added, still without words. They could not be looked up just now.'
}

export function Progress({ done, className }: { done: number; className?: string }) {
  return (
    <div
      aria-hidden
      className={cx('h-[3px] overflow-hidden rounded-full bg-sunk', className)}
    >
      <div
        className="h-full origin-left rounded-full bg-linear-to-r from-red via-orange to-orange transition-transform duration-700 ease-[var(--ease-smooth)]"
        style={{ transform: `scaleX(${done})` }}
      />
    </div>
  )
}

export function Filling({ slug, said, done, stuck, finished, again, className }: FillingProps & { className?: string }) {
  return (
    <div className={cx('-mt-1.5 flex items-center gap-3', className)}>
      <div className="min-w-0 flex-1">
        <p role="status" className={cx('m-0 text-[13px] leading-snug font-medium', stuck ? 'text-accent' : 'text-ink-2')}>
          {said}
        </p>
        {!finished && !stuck && <Progress done={done} className="mt-2 max-w-[260px]" />}
      </div>
      {(stuck || again) && <Small icon={<RotateCw size={12} strokeWidth={2.5} />} onClick={() => tryAgain(slug)}>Try again</Small>}
      <Small icon={<Undo2 size={12} strokeWidth={2.5} className={cx(stuck && 'hidden')} />} onClick={() => void undo(slug)}>
        {stuck ? 'Remove' : 'Undo'}
      </Small>
    </div>
  )
}

function Small({ icon, onClick, children }: { icon: React.ReactNode; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="sc-tight flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-sunk px-3 text-[12.5px] font-medium text-ink-2 transition-colors hover:bg-lift hover:text-ink"
    >
      {icon}
      {children}
    </button>
  )
}
