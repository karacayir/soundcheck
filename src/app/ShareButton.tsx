import { Check, Share } from 'lucide-react'
import { useContent } from '@/content'
import { cx, IconButton } from '@/design/primitives'
import { useSharing } from '@/lib/share'

/** Passes on an event, a setlist or a song of the band that is open. */
export function ShareButton({ what, path, title, size, forBand, className }: { what: 'event' | 'setlist' | 'song'; path: string; title: string; size?: 'sm'; /** Nobody else can open it. */ forBand?: boolean | undefined; className?: string }) {
  const { band } = useContent()
  const { done, share } = useSharing()
  // Better to hear it now than from whoever got the link.
  const who = band.personal ? 'Only for members' : band.isPrivate || forBand ? 'Only for the band' : ''
  const said = done && [done === 'copied' && 'Link copied', who].filter(Boolean).join('. ')
  const label = `Share this ${what}`
  return (
    <span className={cx('relative inline-flex font-sans', className)}>
      <IconButton size={size} aria-label={label} title={label} onClick={() => void share(path, `${title} · ${band.name}`)}>
        {done ? <Check size={size ? 14 : 16} strokeWidth={2.5} className="text-accent" /> : <Share size={size ? 14 : 16} strokeWidth={2} />}
      </IconButton>
      {said && (
        <span role="status" className={cx('sc-sh-lg sc-tight pointer-events-none absolute top-[calc(100%+6px)] z-20 rounded-full bg-ink px-3 py-1.5 text-[13px] leading-normal font-medium whitespace-nowrap text-bg [animation:sc-fade_150ms]', size ? 'left-0' : 'right-0')}>
          {said}
        </span>
      )}
    </span>
  )
}
