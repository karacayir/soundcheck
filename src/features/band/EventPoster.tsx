import { Link } from 'react-router-dom'
import { cx } from '@/design/primitives'
import { PosterPhoto } from '@/features/people/Portrait'

const part = (date: string, how: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', how).format(new Date(`${date}T12:00`))

export interface Poster {
  to: string
  title: string
  date?: string | null | undefined
  time?: string | null | undefined
  venue?: string | null | undefined
  photo?: string | null | undefined
  /** On a page where it is not clear anyway. */
  band?: string
}

/** Without a picture, the date is the picture. That is what people look for on a poster. */
export function EventPoster({ to, title, date, time, venue, photo, band, className }: Poster & { className?: string }) {
  const where = [time?.slice(0, 5), venue].filter(Boolean).join(', ')
  return (
    <Link
      to={to}
      className={cx(
        'group relative flex aspect-[4/5] flex-col justify-between overflow-hidden rounded-lg bg-card p-4 transition-[background-color,transform] duration-200 ease-out hover:bg-sunk active:scale-[0.985]',
        className,
      )}
    >
      {photo && (
        <>
          <PosterPhoto photo={photo} />
          <span aria-hidden className="absolute inset-0 bg-linear-to-t from-night/90 via-night/25 to-night/35" />
        </>
      )}
      <span className="relative flex items-start justify-between gap-2">
        {date ? (
          <span className={cx('flex flex-col', photo ? 'text-ink' : 'text-accent')}>
            <span className={cx('sc-display', photo ? 'text-[34px]' : 'text-[clamp(56px,34cqw,96px)]')}>{part(date, { day: 'numeric' })}</span>
            <span className="sc-tight mt-1 text-[15px] font-medium">{part(date, { month: 'long' })}</span>
          </span>
        ) : (
          <span className={cx('sc-tight text-[15px] font-medium', photo ? 'text-ink' : 'text-ink-3')}>No date yet</span>
        )}
        {date && <span className="sc-tight text-[13.5px] text-ink-2">{part(date, { weekday: 'short' })}</span>}
      </span>
      <span className="relative block min-w-0">
        <span className="sc-tight block text-[19px] leading-tight font-medium text-balance">{title}</span>
        {(band ?? where) && <span className="mt-1 block truncate text-[13.5px] text-ink-2">{[band, where].filter(Boolean).join(' · ')}</span>}
      </span>
    </Link>
  )
}

/** `Sun 14 February, 20:30` */
export function when(date?: string | null, time?: string | null): string {
  if (!date) return ''
  const before = Number(date.slice(0, 4)) < new Date().getFullYear()
  const day = part(date, { weekday: 'short', day: 'numeric', month: 'long', ...(before && { year: 'numeric' }) }).replace(',', '')
  return time ? `${day}, ${time.slice(0, 5)}` : day
}
