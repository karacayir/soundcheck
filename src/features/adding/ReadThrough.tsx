import { Check, FileAudio, MessageCircle, RotateCw } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import type { Song } from '@/content/types'
import { cx } from '@/design/primitives'
import { explain } from '@/lib/backend'
import { Progress, useFilling } from './Filling'
import { markChecked, tryAgain } from './job'
import { forgetHearing, hearRecording, useHearing } from './recording'
import { openingOf } from '@/features/talk/opening'
import { isUnchecked } from './unchecked'

/**
 * On the page of a song that the app wrote down by itself: how far it is, what
 * nobody should rely on yet, and the quickest ways to be sure of it.
 */
export function ReadThrough({ song, isMember, talking, onTalk, onDraft }: { song: Song; isMember: boolean; talking: boolean; onTalk: () => void; onDraft: () => void }) {
  const filling = useFilling(song.id)
  const hearing = useHearing(song.id)
  const file = useRef<HTMLInputElement>(null)
  const [problem, setProblem] = useState('')
  const unchecked = isUnchecked(song)
  const working = filling && !filling.finished
  if (!unchecked && !working && !hearing) return null

  if (working) {
    return (
      <Panel>
        <p role="status" className={cx('m-0 text-[15px] leading-snug font-medium', filling.stuck && 'text-accent')}>
          {filling.said}
        </p>
        {filling.stuck ? (
          <div className="mt-3">
            <Act strong onClick={() => tryAgain(song.id)}>
              Try again
            </Act>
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

  if (hearing && hearing.state !== 'stuck') {
    const done = hearing.state === 'sending' ? 0.08 : 0.15 + 0.6 * hearing.heard + (hearing.chords ? 0.25 : 0)
    return (
      <Panel>
        <p role="status" className="m-0 text-[15px] leading-snug font-medium">
          {hearing.state === 'sending' ? 'Sending the recording' : hearing.heard < 1 ? `Listening to your recording, ${Math.round(hearing.heard * 100)}%` : 'Reading every chord. This can take a minute.'}
        </p>
        <Progress done={done} className="mt-3" />
      </Panel>
    )
  }

  const empty = !song.structure.length && !song.lyrics
  return (
    <Panel>
      {/* The chat begins with the same words. */}
      {!talking && <p className="m-0 mb-3.5 max-w-[64ch] text-[15px] leading-relaxed">{openingOf(song)}</p>}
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
            {!talking && (
              <Act strong icon={<MessageCircle size={15} strokeWidth={2.25} />} onClick={onTalk}>
                Ask or change
              </Act>
            )}
            {filling?.again && (
              <Act icon={<RotateCw size={15} strokeWidth={2.25} />} onClick={() => tryAgain(song.id)}>
                Try again
              </Act>
            )}
            <Act icon={<FileAudio size={15} strokeWidth={2.25} />} onClick={() => file.current?.click()}>
              Use a recording
            </Act>
            <input
              ref={file}
              type="file"
              accept="audio/*,.mp3,.m4a,.wav,.flac,.ogg,.aac"
              aria-label="A recording of this song"
              hidden
              onChange={(e) => {
                const [chosen] = e.target.files ?? []
                e.target.value = ''
                if (chosen) void hearRecording(song.id, chosen).then((ready) => ready && onDraft())
              }}
            />
            {!empty && (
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
          </>
        )}
      </div>
    </Panel>
  )
}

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
