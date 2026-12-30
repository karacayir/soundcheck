import { useState, type CSSProperties } from 'react'
import { cx } from '@/design/primitives'
import { InstrumentIcon } from './InstrumentIcon'
import { photoUrl } from './photo'

/**
 * Everything has a shape of its own, so that a list never has to say what is in
 * it: people are round, bands are square, events are posters.
 */

/** Below this many pixels the small version is sharp enough, also on a phone. */
const SMALL_BELOW = 72

/** It comes in over whatever stands in for it, and only when it is all there. */
function Photo({ path, size, alt = '' }: { path: string; size: number; alt?: string }) {
  const [state, setState] = useState<'loading' | 'here' | 'gone'>('loading')
  if (state === 'gone') return null
  return (
    <img
      key={path}
      src={photoUrl(path, size < SMALL_BELOW ? 'small' : 'large')}
      alt={alt}
      draggable={false}
      decoding="async"
      loading="lazy"
      onLoad={() => setState('here')}
      onError={() => setState('gone')}
      className={cx('absolute inset-0 size-full object-cover transition-opacity duration-300', state === 'loading' && 'opacity-0')}
    />
  )
}

const box = (size: number | undefined): CSSProperties => (size ? { width: size, height: size } : {})

/** Somebody without a photo is what they play. */
export function PersonPhoto({
  photo,
  instruments,
  size,
  className,
}: {
  photo?: string | null
  instruments: readonly string[]
  /** In pixels. Left out: as large as what it is in, by `className`. */
  size?: number
  className?: string
}) {
  return (
    <span
      style={box(size)}
      className={cx('relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-sunk text-ink-2', className)}
    >
      {/* The larger it is, the thinner the line, or a big one looks like a sign on a door. */}
      <InstrumentIcon id={instruments[0] ?? ''} size="52%" weight={size && size < 48 ? 1.8 : 1.25} />
      {photo && <Photo key={photo} path={photo} size={size ?? 200} />}
    </span>
  )
}

/** "Funky Monkey" is FM, "Mor ve Ötesi" is MÖ. */
export function initials(name: string): string {
  const words = name.split(/\s+/).filter(Boolean)
  const big = words.filter((word) => word.charAt(0) !== word.charAt(0).toLocaleLowerCase('tr'))
  const [first, last] = big.length > 1 ? [big[0]!, big.at(-1)!] : [words[0] ?? '', words.length > 1 ? words.at(-1)! : '']
  return (first.charAt(0) + last.charAt(0)).toLocaleUpperCase('tr')
}

export function BandPhoto({ photo, name, size, className }: { photo?: string | null; name: string; size?: number; className?: string }) {
  return (
    <span
      aria-hidden
      style={{ ...box(size), borderRadius: size ? Math.max(8, Math.round(size * 0.22)) : undefined, fontSize: size ? size * 0.36 : undefined }}
      className={cx('sc-tight relative inline-flex shrink-0 items-center justify-center overflow-hidden bg-sunk font-medium text-ink-2', className)}
    >
      {initials(name)}
      {photo && <Photo key={photo} path={photo} size={size ?? 200} />}
    </span>
  )
}

export function PosterPhoto({ photo, className }: { photo: string; className?: string }) {
  return (
    <span aria-hidden className={cx('absolute inset-0 overflow-hidden', className)}>
      <Photo key={photo} path={photo} size={400} />
    </span>
  )
}
