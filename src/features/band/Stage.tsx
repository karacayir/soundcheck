import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useContent } from '@/content'
import type { Member } from '@/content/types'
import { cx } from '@/design/primitives'
import { InstrumentIcon } from '@/features/people/InstrumentIcon'
import { instrumentOf, type Depth } from '@/features/people/instruments'
import { PersonPhoto } from '@/features/people/Portrait'
import type { Person } from '@/features/people/types'
import { personPath } from '@/lib/paths'

/** From the back of the stage to the front, which is nearer and therefore larger. */
export const ROWS: ReadonlyArray<{ depth: Depth; face: string; width: string }> = [
  { depth: 2, face: 'size-[60px] sm:size-[84px]', width: 'w-[84px] sm:w-[116px]' },
  { depth: 1, face: 'size-[70px] sm:size-[100px]', width: 'w-[92px] sm:w-[132px]' },
  { depth: 0, face: 'size-[82px] sm:size-[118px]', width: 'w-[102px] sm:w-[150px]' },
]

/** Where somebody stands goes by what they mostly play. */
const depthOf = (member: Member): Depth => instrumentOf(member.roles[0] ?? '').depth

/** Neighbours who play the same stand next to each other, in the order the band has its parts. */
export function standing(members: readonly Member[], parts: readonly string[]): Record<Depth, Member[]> {
  const out: Record<Depth, Member[]> = { 0: [], 1: [], 2: [] }
  const place = (m: Member) => (m.roles[0] ? parts.indexOf(m.roles[0]) : parts.length)
  for (const member of [...members].sort((a, b) => place(a) - place(b))) out[depthOf(member)].push(member)
  return out
}

/**
 * The band the way people see it: drums at the back, singers in front. An
 * orchestra sits by the same rule, strings before winds before brass.
 */
export function Stage({
  people,
  onEmptySeat,
  onVacant,
}: {
  people: Record<string, Person>
  /** Somebody on the roster who has no account yet. */
  onEmptySeat?: ((member: Member) => void) | undefined
  /** A part that nobody has. Only shown to whoever can do something about it. */
  onVacant?: ((part: string) => void) | undefined
}) {
  const { band, firstName, fullName, remote, roleById } = useContent()
  const rows = standing(band.members, band.roles.map((r) => r.id))
  const partOf = (id: string) => roleById.get(id)?.label ?? instrumentOf(id).label
  const vacant = onVacant ? band.roles.filter((role) => !band.members.some((m) => m.roles.includes(role.id))) : []
  const vacantAt = (depth: Depth) => vacant.filter((role) => instrumentOf(role.id).depth === depth)
  let i = 0

  return (
    <Floor>
      <ul className="sc-cascade relative m-0 flex list-none flex-col gap-5 p-0 sm:gap-8" aria-label="Members">
        {ROWS.filter(({ depth }) => rows[depth].length || vacantAt(depth).length).map(({ depth, face, width }) => (
          <li key={depth} style={{ '--i': i++ * 3 } as React.CSSProperties}>
            <ul className="m-0 flex list-none flex-wrap items-start justify-center gap-x-1 gap-y-4 p-0 sm:gap-x-3">
              {rows[depth].map((member) => {
                const person = people[remote?.members[member.id] ?? '']
                const seat = (
                  <>
                    <PersonPhoto
                      photo={person?.photo}
                      instruments={member.roles.length ? member.roles : (person?.instruments ?? [])}
                      className={cx(face, 'bg-lift transition-transform duration-200 ease-[var(--ease-smooth)] group-hover:-translate-y-0.5 group-active:scale-95')}
                    />
                    <span className="sc-tight mt-2 block max-w-full truncate text-[14.5px] font-medium sm:text-[16px]" title={fullName(member.id)}>
                      {firstName(member.id)}
                    </span>
                    <span className="mt-1 flex h-4 items-center justify-center gap-1.5 text-ink-3">
                      {member.roles.map((role) => (
                        <span key={role} title={partOf(role)} className="flex">
                          <InstrumentIcon id={role} size={15} weight={1.8} />
                          <span className="sr-only">{partOf(role)}</span>
                        </span>
                      ))}
                    </span>
                  </>
                )
                const box = cx('group flex flex-col items-center text-center', width)
                return (
                  <li key={member.id} data-member={member.id}>
                    {person ? (
                      <Link to={personPath(person.slug)} className={box}>
                        {seat}
                      </Link>
                    ) : onEmptySeat ? (
                      <button type="button" className={box} aria-label={`Invite ${fullName(member.id)}`} onClick={() => onEmptySeat(member)}>
                        {seat}
                      </button>
                    ) : (
                      <div className={box}>{seat}</div>
                    )}
                  </li>
                )
              })}
              {vacantAt(depth).map((role) => (
                <li key={role.id}>
                  <button type="button" className={cx('group flex flex-col items-center text-center', width)} aria-label={`Add somebody for ${role.label}`} onClick={() => onVacant?.(role.id)}>
                    <span className={cx(face, 'flex items-center justify-center rounded-full border-[1.5px] border-dashed border-ink/20 text-ink-3 transition-colors duration-150 group-hover:border-accent group-hover:text-accent group-active:scale-95')}>
                      <InstrumentIcon id={role.id} size="46%" weight={1.4} />
                    </span>
                    <span className="sc-tight mt-2 block max-w-full truncate text-[14px] text-ink-3 group-hover:text-accent">{role.label}?</span>
                  </button>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </Floor>
  )
}

export function Floor({ children }: { children: ReactNode }) {
  return (
    <div className="relative mx-auto max-w-[820px] px-3 pt-2 pb-14 max-sm:-mx-5 sm:px-6">
      {/* The light comes from above, and ends at the edge of the stage. */}
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-full bg-[radial-gradient(50%_46%_at_50%_54%,var(--sc-sunk),transparent)] opacity-80" />
      <svg aria-hidden viewBox="0 0 100 10" preserveAspectRatio="none" className="absolute inset-x-0 bottom-3 h-7 w-full text-ink/30 [mask-image:linear-gradient(to_right,transparent,#000_25%_75%,transparent)]">
        <path d="M2 1 Q50 15 98 1" fill="none" stroke="currentColor" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      </svg>
      {children}
    </div>
  )
}
