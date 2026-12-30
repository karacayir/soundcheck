import { useState } from 'react'
import { Button } from '@/design/primitives'
import { patchProfile, useAccount } from '@/features/account/account'
import { tick } from '@/lib/haptic'
import { follow } from './api'

/** It has happened as soon as it is pressed. When the database does not agree, it says so by going back. */
export function FollowButton({
  what,
  id,
  name,
  follows,
  onChange,
}: {
  what: 'person' | 'band'
  id: string
  name: string
  follows: boolean
  /** Also the number next to it changes. */
  onChange: (follows: boolean) => void
}) {
  const { userId, profile } = useAccount()
  const [busy, setBusy] = useState(false)
  if (!userId || !profile || userId === id) return null

  const flip = async () => {
    const on = !follows
    const count = (by: number) => patchProfile({ following: Math.max(0, profile.following + by) })
    tick()
    onChange(on)
    count(on ? 1 : -1)
    setBusy(true)
    try {
      await follow(what, id, on, userId)
    } catch {
      onChange(!on)
      count(0)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Button variant={follows ? 'soft' : 'solid'} aria-pressed={follows} aria-label={`Follow ${name}`} onClick={() => !busy && void flip()} className="min-w-[104px]">
      {follows ? 'Following' : 'Follow'}
    </Button>
  )
}
