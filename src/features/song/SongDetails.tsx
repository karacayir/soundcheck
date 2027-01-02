import { ArrowDownLeft, ArrowUpRight, Plus, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { useContent } from '@/content'
import type { SetlistItem, Song } from '@/content/types'
import { Ember, Seam, useEmber } from '@/design/dust/Embers'
import { Callout, Chip, SectionHead, cx } from '@/design/primitives'
import { GrowingText } from '@/features/score/GrowingText'
import { useTyped } from '@/lib/useTyped'
import type { Marks } from './changes'
import { setNote, type SongDoc } from './doc'

type Change = (how: (doc: SongDoc) => SongDoc, tag?: string) => void

/** What is good to know about a song besides its notes. Edited where it stands. */
export function SongDetails({
  song,
  item,
  memberId,
  change,
  marks,
  onDelete,
}: {
  song: Song
  item: Extract<SetlistItem, { kind: 'song' }>
  memberId: string | null
  /** While editing. */
  change: Change | null
  /** What was changed and is not saved yet. */
  marks: Marks | null
  onDelete: () => void
}) {
  const cues = song.cues.map((cue, index) => ({ ...cue, index })).filter((cue) => !cue.at)
  const text = (field: 'transitionIn' | 'transitionOut' | 'notes', label: string, placeholder: string, value: string | undefined) =>
    change ? (
      <GrowingText
        aria-label={label}
        placeholder={placeholder}
        value={value ?? ''}
        onChange={(next) => change((doc) => ({ ...doc, [field]: next }), field)}
      />
    ) : (
      value?.trim()
    )

  return (
    <div data-details className="mt-14 flex flex-col gap-10">
      {(cues.length > 0 || change) && (
        <section>
          <SectionHead title="Don't miss" />
          <div className="flex flex-col gap-2.5">
            {cues.map((cue) => (
              <Callout key={cue.index}>
                <Ember text={cue.text} changed={marks?.cues.has(cue.index)} words className="!block">
                  {change ? <SongNote text={cue.text} onChange={(next) => change((doc) => setNote(doc, {}, next, cue.index), `cue ${cue.index}`)} /> : cue.text}
                </Ember>
              </Callout>
            ))}
            {marks?.was.cues !== undefined && <Seam className="w-28" />}
            {change && (
              <button
                type="button"
                onClick={() => change((doc) => setNote(doc, {}, 'New note'))}
                className="flex items-center gap-2 self-start rounded-full bg-sunk px-4 py-2 text-[14px] text-ink-2 transition-colors hover:bg-lift hover:text-ink"
              >
                <Plus size={14} strokeWidth={2.25} /> Note for the whole song
              </button>
            )}
          </div>
        </section>
      )}

      {(song.transitions.in || song.transitions.out || change) && (
        <section>
          <SectionHead title="Transitions">How this song joins the ones either side of it.</SectionHead>
          <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
            {(song.transitions.in || change) && (
              <TransitionCard icon="in" direction="Coming in" text={song.transitions.in ?? ''} changed={marks?.was.transitionIn !== undefined}>
                {text('transitionIn', 'Coming in', 'How it begins', song.transitions.in)}
              </TransitionCard>
            )}
            {(song.transitions.out || change) && (
              <TransitionCard icon="out" direction="Going out" text={song.transitions.out ?? ''} changed={marks?.was.transitionOut !== undefined}>
                {text('transitionOut', 'Going out', 'How it ends', song.transitions.out)}
              </TransitionCard>
            )}
          </div>
        </section>
      )}

      {(song.notes || change) && (
        <section>
          <SectionHead title="Notes" />
          <div className={cx('text-[15px] leading-relaxed whitespace-pre-wrap text-ink-2', change && 'sc-card p-4')}>
            <Ember text={song.notes ?? ''} changed={marks?.was.notes !== undefined} words className="!block">
              {text('notes', 'Notes', 'Anything else the band should know', song.notes)}
            </Ember>
          </div>
        </section>
      )}

      {/* A song by itself, or one that nobody was put down for, has nothing to say here. */}
      {(item.notes || Object.values(item.lineup).some((people) => people.length > 0)) && (
        <section>
          <SectionHead title="Who's on this">The lineup for this song at this show.</SectionHead>
          <Lineup item={item} memberId={memberId} />
        </section>
      )}

      {change && (
        <button
          type="button"
          onClick={onDelete}
          className="sc-tight flex h-11 items-center gap-2 self-start rounded-full px-4 text-[14.5px] font-medium text-ink-3 transition-colors duration-150 -ml-4 hover:bg-sunk hover:text-ink"
        >
          <Trash2 size={15} strokeWidth={2} /> Delete this song
        </button>
      )}
    </div>
  )
}

/** It may be empty while somebody types. Left empty, it is taken away. */
function SongNote({ text, onChange }: { text: string; onChange: (text: string) => void }) {
  const [typed, setTyped] = useTyped(text)
  return (
    <GrowingText
      aria-label="Note for the whole song"
      placeholder="Leave it empty to take it away."
      value={typed}
      onChange={(next) => {
        setTyped(next)
        if (next.trim()) onChange(next)
      }}
      onDone={() => {
        if (!typed.trim()) onChange('')
      }}
    />
  )
}

function TransitionCard({ icon, direction, text, changed, children }: { icon: 'in' | 'out'; direction: string; text: string; changed: boolean; children: ReactNode }) {
  const Icon = icon === 'in' ? ArrowDownLeft : ArrowUpRight
  const ref = useEmber<HTMLDivElement>(text, { changed, words: true })
  return (
    <div className="sc-card p-4">
      <div className="sc-label mb-1.5 flex items-center gap-1.5">
        <Icon size={13} strokeWidth={2.25} /> {direction}
      </div>
      <div ref={ref} data-ember={changed || undefined} className={cx('text-[15px] leading-snug transition-colors duration-500', changed && 'text-accent')}>
        {children}
      </div>
    </div>
  )
}

function Lineup({ item, memberId }: { item: Extract<SetlistItem, { kind: 'song' }>; memberId: string | null }) {
  const { band, fullName, roleById } = useContent()
  const rows = band.roles
    .map((role) => ({ role, people: item.lineup[role.id] ?? [] }))
    .filter((row) => row.people.length > 0)

  if (rows.length === 0) return null

  return (
    <>
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(158px, 1fr))' }}>
        {rows.map(({ role, people }) => (
          <div key={role.id} className="sc-card p-4">
            <div className="sc-label mb-2 !text-accent">{roleById.get(role.id)?.label ?? role.id}</div>
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
              {people.map((id, index) => (
                <li
                  key={id}
                  className={cx('sc-tight flex items-center gap-2 text-[15px]', id === memberId ? 'font-semibold text-accent' : 'font-medium')}
                >
                  {fullName(id)}
                  {role.id === 'vocals' && index === 0 && people.length > 1 && <Chip>lead</Chip>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {item.notes && <p className="mt-3 text-[14.5px] text-ink-2">{item.notes}</p>}
    </>
  )
}
