import { useEffect, useState } from 'react'
import { useLocation, useParams } from 'react-router-dom'
import { findNumber, refreshContent } from '@/content/sync'
import { useAccount } from '@/features/account/account'
import { explain } from '@/lib/backend'
import { isNumber } from '@/lib/paths'
import { NotFound } from '@/routes/NotFound'
import { OnItsWay } from './OnItsWay'
import { Onward } from './Onward'

/**
 * This device knows nothing of what a link is about. It can have been made a
 * minute ago. And a number leads to its band from anywhere, whatever the link
 * says in front of it.
 */
export function Lost({ asked = false }: { /** Its band has just been fetched, or cannot be. */ asked?: boolean }) {
  const { address = '', item, song } = useParams()
  const { pathname, search, hash } = useLocation()
  const { userId } = useAccount()
  const [answer, setAnswer] = useState<{ to?: string; problem?: string } | null>(null)

  useEffect(() => {
    if (!item) return
    let gone = false
    const look = async (): Promise<string | undefined> => {
      // Both at once. When it is there now, the page takes over and this is gone.
      const fetched = asked ? null : refreshContent(address)
      fetched?.catch(() => {})
      for (const number of [item, song]) {
        const band = isNumber(number) && (await findNumber(number))
        const to = band && `/${[band, number, number === item && song].filter(Boolean).join('/')}`
        if (to && to !== pathname) return to
      }
      await fetched
    }
    look().then(
      (to) => !gone && setAnswer({ to }),
      (error: unknown) => !gone && setAnswer({ problem: explain(error) }),
    )
    return () => {
      gone = true
    }
    // With an account there is more to see.
  }, [address, item, song, pathname, asked, userId])

  if (!item) return <NotFound />
  if (!answer || answer.problem) return <OnItsWay problem={answer?.problem} />
  if (answer.to) return <Onward to={{ pathname: answer.to, search, hash }} />
  return <NotFound />
}
