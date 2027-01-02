import { Check, Redo2, Undo2 } from 'lucide-react'
import { Button, cx, IconButton } from '@/design/primitives'
import { PlayButton } from '@/features/audio/TransportBar'
import type { Score } from '@/features/music/score'
import { SongMap } from '@/features/score/SongMap'
import type { Picked, ScoreActions } from '@/features/score/types'
import type { Now } from '@/features/score/useNow'
import type { Where } from '../changes'
import { moveSection } from '../doc'
import type { Story } from '../stories'
import { Before, type Peek } from './Before'
import { BlankTools } from './BlankSheet'
import { ChordPad } from './ChordPad'
import { AddPanel, KeyPanel, LinePanel, PanelHead, SectionPanel, TapPanel } from './panels'
import { count, ReviewPanel, Told } from './Review'
import type { EditSession, EditState } from './session'
import type { Editing } from './useSongEditing'

const waiting = (problem: string) =>
  problem.startsWith('No connection') ? 'No connection. This saves by itself once there is one.' : `${problem} What you changed is kept on this device.`

/** What the thumb needs while editing: the tools for whatever is picked, and undo. */
export function EditDock({
  editing,
  session,
  state,
  score,
  now,
  picked,
  actions,
  hear,
  peek,
  onShow,
  onBack,
  onChords,
  onLeave,
}: {
  editing: Pick<Editing, 'changes' | 'stories' | 'marks' | 'clashes'>
  session: EditSession
  state: EditState
  score: Score
  now: Now
  picked: Picked | null
  actions: ScoreActions
  hear: (symbol: string) => void
  peek: Peek
  /** Somebody wants to see the place of a change. */
  onShow: (where: Where) => void
  /** One step back, or forward again. */
  onBack: (how: 'undo' | 'redo') => void
  /** There is no part yet, and they begin with one. */
  onChords: () => void
  onLeave: () => void
}) {
  const { changes, stories, marks, clashes } = editing
  const { doc, status } = state
  const pick = actions.edit!.pick
  const said =
    peek.on ? 'As it was'
    : status === 'saving' ? 'Saving…'
    : status === 'waiting' ? 'Kept here'
    : status === 'clash' && clashes.length ? 'Two versions'
    : stories.length ? count(stories.length)
    : state.saved === 'together' ? "Saved, with somebody else's changes"
    : state.saved ? 'Saved for the band'
    : 'No changes yet'
  const change = session.change.bind(session)
  const shared = { doc, score, pick, change }
  /** Words alone are no parts of it yet. */
  const isWritten = doc.sections.length > 0

  return (
    <div className="sc-sh-lg flex flex-col gap-2.5 rounded-[26px] bg-card p-3">
      {status === 'waiting' && state.problem && <p className="m-0 px-1.5 text-[13px] leading-snug font-medium text-accent">{waiting(state.problem)}</p>}
      {picked?.kind === 'bars' && <ChordPad {...shared} picked={picked} hear={hear} changes={changes} />}
      {picked?.kind === 'section' && <SectionPanel {...shared} id={picked.section} />}
      {picked?.kind === 'line' && <LinePanel {...shared} section={picked.section} line={picked.line} />}
      {picked?.kind === 'add' && <AddPanel {...shared} after={picked.after} />}
      {picked?.kind === 'key' && <KeyPanel {...shared} hear={hear} />}
      {picked?.kind === 'tapping' && <TapPanel {...shared} from={picked.from} />}
      {picked?.kind === 'review' && (
        <ReviewPanel stories={stories} clashes={clashes} change={change} pick={pick} peek={peek} onShow={onShow} onDiscard={() => session.discard()} onLeave={onLeave} />
      )}
      {picked?.kind === 'words' && (
        <PanelHead closeLabel="Done typing" onClose={() => pick(null)}>
          One line for each line that is sung.
        </PanelHead>
      )}
      {!picked && !isWritten && <BlankTools doc={doc} change={change} onChords={onChords} />}
      {!picked && isWritten && !stories.length && <p className="m-0 px-1.5 text-[13px] text-ink-3">Tap a bar, a line or a heading to change it. Hold and drag to move it.</p>}
      {!picked && stories.length > 0 && <WhatHappened stories={stories} peek={peek} onOpen={() => pick({ kind: 'review' })} onShow={onShow} />}
      {isWritten && (!picked || picked.kind === 'section' || picked.kind === 'add') && (
        <SongMap score={score} now={now} picked={picked} actions={actions} marks={peek.on ? null : marks} onMove={(section, to) => session.change((d) => moveSection(d, section, to))} />
      )}
      {picked?.kind !== 'tapping' && (
        <div className="flex items-center gap-1.5">
          <PlayButton disabled={!doc.tempo && !score.bars} />
          <IconButton aria-label="Undo" title="Undo" disabled={!state.canUndo} onClick={() => onBack('undo')}>
            <Undo2 size={16} strokeWidth={2.25} />
          </IconButton>
          <IconButton aria-label="Redo" title="Redo" disabled={!state.canRedo} onClick={() => onBack('redo')}>
            <Redo2 size={16} strokeWidth={2.25} />
          </IconButton>
          <button
            type="button"
            aria-label={`${status === 'clash' ? 'Changed by somebody else too. ' : ''}${count(stories.length)}, look at them`}
            aria-pressed={picked?.kind === 'review'}
            disabled={!changes.length && status !== 'clash'}
            onClick={() => pick(picked?.kind === 'review' ? null : { kind: 'review' })}
            className={cx(
              'sc-tight mx-auto flex h-9 min-w-0 items-center gap-1.5 rounded-full px-3.5 text-[13.5px] font-medium transition-colors',
              picked?.kind === 'review' ? 'bg-ink text-bg' : changes.length ? 'bg-accent-soft text-accent' : 'text-ink-3',
            )}
          >
            <span role="status" className="truncate">
              {said}
            </span>
          </button>
          {changes.length > 0 && status !== 'waiting' ? (
            <Button variant="solid" disabled={status === 'saving'} onClick={() => void session.save()}>
              Save
            </Button>
          ) : (
            <Button variant="solid" onClick={onLeave}>
              <Check size={15} strokeWidth={2.5} /> Done
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

/** What is different on the page, in the words of a band, and a look at how it was. */
function WhatHappened({ stories, peek, onOpen, onShow }: { stories: Story[]; peek: Peek; onOpen: () => void; onShow: (where: Where) => void }) {
  const [first] = stories
  const one = stories.length === 1
  return (
    <div className="flex items-center gap-2 pl-1.5">
      <button type="button" onClick={() => (one ? onShow(first!.where) : onOpen())} className="min-w-0 flex-1 text-left">
        {one ? (
          <Told story={first!} />
        ) : (
          <span className="sc-tight line-clamp-2 text-[14px] leading-snug text-ink-2">{[...new Set(stories.map((story) => story.title))].join(' · ')}</span>
        )}
      </button>
      <Before peek={peek} />
    </div>
  )
}
