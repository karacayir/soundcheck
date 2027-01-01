import { Check, FileAudio, MessageCircle, PenLine, RotateCw, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Song } from '@/content/types'
import { cx } from '@/design/primitives'
import { explain } from '@/lib/backend'
import { Progress, useFilling } from './Filling'
import { justMade, markChecked, tryAgain } from './job'
import { hearingSaid } from './recorded'
import { forgetHearing, hearRecording, useHearing } from './recording'
import { SOUND_FILES } from './sound-file'
import { openingOf } from '@/features/talk/opening'
import { isUnchecked } from './unchecked'

interface Props {
  song: Song
  isMember: boolean
  talking: boolean
  onTalk: () => void
  /** Something was heard, for them to look through. */
  onDraft: () => void
  /** They write it themselves. */
  onWrite: () => void
}

/**
 * On the page of a song that the app wrote down by itself: how far it is, what
 * nobody should rely on yet, and the quickest ways to be sure of it. On the page
 * of an empty one: the ways to get something into it.
 */
export function ReadThrough({ song, isMember, talking, onTalk, onDraft, onWrite }: Props) {
  const filling = useFilling(song.id)
  const hearing = useHearing(song.id)
  const file = useRef<HTMLInputElement>(null)
  const [problem, setProblem] = useState('')
  const unchecked = isUnchecked(song)
  const working = filling && !filling.finished
  const empty = isEmpty(song)

  // It can have been handed over in the window that adds songs, before this page was there.
  const isHearing = hearing?.state === 'working'
  const waited = useRef(false)
  const ready = waited.current && !hearing
  useEffect(() => {
    waited.current = isHearing
    if (ready) onDraft()
  }, [isHearing, ready, onDraft])

  if (!unchecked && !working && !hearing && !(empty && isMember)) return null

  if (working) {
    return (
      <Panel>
        <p role="status" className={cx('m-0 text-[15px] leading-snug font-medium', filling.stuck && 'text-accent')}>
          {filling.said}
        </p>
        {filling.stuck ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <Act strong onClick={() => tryAgain(song.id)}>
              Try again
            </Act>
            {/* A blank one needs no connection for that. */}
            {justMade(song.id) && (
              <Act icon={<PenLine size={15} strokeWidth={2.25} />} onClick={onWrite}>
                Write it down
              </Act>
            )}
          </div>
        ) : (
          <>
            <Progress done={filling.done} className="mt-3" />
            <p className="m-0 mt-2.5 text-[13px] leading-snug text-ink-3">You can already read along, or leave. It goes on by itself.</p>
          </>
        )}
      </Panel>
    )
  }

  if (hearing && isHearing) {
    const { said, done } = hearingSaid(hearing)
    return (
      <Panel>
        <p role="status" className="m-0 text-[15px] leading-snug font-medium">
          {said}
        </p>
        <Progress done={done} className="mt-3" />
      </Panel>
    )
  }

  return (
    <Panel>
      {/* The chat begins with the same words. */}
      {!talking && <p className="m-0 mb-3.5 max-w-[64ch] text-[15px] leading-relaxed">{unchecked ? openingOf(song) : empty ? 'Nothing is written down yet.' : 'Nothing in the song was changed.'}</p>}
      {filling?.again && (
        <p role="status" className="m-0 mb-3.5 max-w-[64ch] text-[13.5px] leading-snug font-medium text-ink-2">
          {filling.said}
        </p>
      )}
      {(hearing?.problem || problem) && (
        <p role="status" className="m-0 mb-3.5 text-[13.5px] leading-snug font-medium text-accent">
          {hearing?.problem || problem}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {isMember && (
          <>
            {!talking && unchecked && (
              <Act strong icon={<MessageCircle size={15} strokeWidth={2.25} />} onClick={onTalk}>
                Ask or change
              </Act>
            )}
            {filling?.again && (
              <Act icon={<RotateCw size={15} strokeWidth={2.25} />} onClick={() => tryAgain(song.id)}>
                Try again
              </Act>
            )}
            {empty && (
              <Act strong={!unchecked} icon={<PenLine size={15} strokeWidth={2.25} />} onClick={onWrite}>
                Write it down
              </Act>
            )}
            <Act icon={<FileAudio size={15} strokeWidth={2.25} />} onClick={() => file.current?.click()}>
              Use a recording
            </Act>
            <input
              ref={file}
              type="file"
              accept={SOUND_FILES}
              aria-label="A recording of this song"
              hidden
              onChange={(e) => {
                const [chosen] = e.target.files ?? []
                e.target.value = ''
                if (chosen) void hearRecording(song.id, chosen)
              }}
            />
            {!empty && unchecked && (
              <Act
                icon={<Check size={15} strokeWidth={2.5} />}
                onClick={() => {
                  setProblem('')
                  forgetHearing(song.id)
                  markChecked(song.id).catch((error: unknown) => setProblem(explain(error)))
                }}
              >
                It’s right
              </Act>
            )}
            {!unchecked && hearing && (
              <Act icon={<X size={15} strokeWidth={2.25} />} onClick={() => forgetHearing(song.id)}>
                Leave it
              </Act>
            )}
          </>
        )}
      </div>
    </Panel>
  )
}

/** Neither words nor chords. */
export const isEmpty = (song: Song) => !song.structure.length && !song.lyrics

function Panel({ children }: { children: ReactNode }) {
  return (
    <section aria-label="Read through" className="mb-6 rounded-lg bg-card px-5 py-4.5" style={{ animation: 'sc-fade 240ms ease-out' }}>
      {children}
    </section>
  )
}

function Act({ strong, icon, onClick, children }: { strong?: boolean; icon?: ReactNode; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        'sc-tight flex h-10 items-center gap-2 rounded-full px-4 text-[14px] font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.97]',
        strong ? 'bg-accent text-on-accent hover:bg-accent-hover' : 'bg-sunk text-ink-2 hover:bg-lift hover:text-ink',
      )}
    >
      {icon}
      {children}
    </button>
  )
}
