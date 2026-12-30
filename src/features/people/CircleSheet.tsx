import { useEffect, useState } from 'react'
import { Problem } from '@/design/form'
import { Ghost } from '@/design/Ghost'
import { Sheet } from '@/design/primitives'
import { explain } from '@/lib/backend'
import { circle, type Circle } from './api'
import { BandRow, PersonRow } from './lists'

type Found = Awaited<ReturnType<typeof circle>>

/** Who follows, and who is followed. */
export function CircleSheet({ of, count, onClose }: { of: Circle | null; /** Also of those that whoever looks may not see. */ count: number; onClose: () => void }) {
  const [found, setFound] = useState<Found | null>(null)
  const [problem, setProblem] = useState('')
  const key = of && `${of.who} ${of.of}`

  useEffect(() => {
    if (!of) return
    let gone = false
    setFound(null)
    setProblem('')
    circle(of).then(
      (now) => !gone && setFound(now),
      (error: unknown) => !gone && setProblem(explain(error)),
    )
    return () => {
      gone = true
    }
    // `key` is `of`, by value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const hidden = found ? count - found.people.length - found.bands.length : 0
  return (
    <Sheet open={of !== null} onClose={onClose} title={of?.who === 'following' ? 'Following' : 'Followers'}>
      <Problem>{problem}</Problem>
      {!found && !problem && Array.from({ length: Math.min(5, Math.max(1, count)) }, (_, i) => <Ghost key={i} className="mb-2 h-[52px] rounded-md !bg-sunk" />)}
      {found && (
        <div className="sc-appear">
          {found.bands.map((band) => (
            <BandRow key={band.id} band={band} onClick={onClose} />
          ))}
          {found.people.map((person) => (
            <PersonRow key={person.user_id} person={person} onClick={onClose} />
          ))}
          {!found.people.length && !found.bands.length && !hidden && <p className="m-0 py-8 text-center text-[15px] text-ink-3">Nobody yet.</p>}
          {hidden > 0 && <p className="m-0 pt-3 text-[13.5px] text-ink-3">{hidden === 1 ? 'One more is private.' : `${hidden} more are private.`}</p>}
        </div>
      )}
    </Sheet>
  )
}

/** `12 followers`, to tap. */
export function Count({ n, one, many, onClick }: { n: number; one: string; many: string; onClick?: (() => void) | undefined }) {
  const text = (
    <>
      <span className="sc-num font-semibold text-ink">{n}</span> {n === 1 ? one : many}
    </>
  )
  const look = 'text-[14.5px] text-ink-2'
  return onClick ? (
    <button type="button" onClick={onClick} className={`${look} -mx-2 rounded-full px-2 py-1 transition-colors duration-150 hover:bg-sunk`}>
      {text}
    </button>
  ) : (
    <span className={look}>{text}</span>
  )
}
