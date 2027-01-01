import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { Button, Num, Sheet, cx } from '@/design/primitives'
import type { Fader } from './desk'
import { engine } from './engine'
import { FADERS, isMixerUntouched, NORMAL, resetMixer, setLevel, toggleMute, useMixer } from './useBand'

const NAMES: Record<Fader, string> = {
  master: 'Master',
  click: 'Click',
  drums: 'Drums',
  bass: 'Bass',
  guitar: 'Guitar',
  keys: 'Keys',
}

/** Everybody's own mix: one fader each, side by side. The song is the same for all. */
export function SoundSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Sound">
      <Faders />
    </Sheet>
  )
}

function Faders() {
  const mixer = useMixer()
  const levels = useRef<Partial<Record<Fader, HTMLElement | null>>>({})

  // The light in each fader is what it plays right now. Drawn past React, sixty times a second.
  useEffect(() => {
    let frame = 0
    const shown: Partial<Record<Fader, number>> = {}
    const draw = () => {
      for (const fader of FADERS) {
        const now = engine.loudness(fader)
        // Up at once, down slowly, so that the eye can follow.
        const next = Math.max(now, (shown[fader] ?? 0) - 0.02)
        shown[fader] = next
        const light = levels.current[fader]
        if (light) light.style.transform = `scaleY(${next.toFixed(3)})`
      }
      frame = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [])

  return (
    <div className="flex flex-col gap-5">
      <div className="flex gap-2 sm:gap-3">
        {FADERS.map((fader) => (
          <Strip
            key={fader}
            fader={fader}
            level={mixer.levels[fader]}
            muted={mixer.muted[fader]}
            light={(element) => void (levels.current[fader] = element)}
          />
        ))}
      </div>
      <div className="flex min-h-8 items-center justify-between gap-4">
        <p className="m-0 text-[13.5px] leading-snug text-ink-3">
          Your own mix, kept on this phone. Tap a name to mute it.
        </p>
        {!isMixerUntouched(mixer) && (
          <Button size="sm" onClick={resetMixer}>
            Reset
          </Button>
        )}
      </div>
      <Credits />
    </div>
  )
}

function Strip({
  fader,
  level,
  muted,
  light,
}: {
  fader: Fader
  level: number
  muted: boolean
  light: (element: HTMLElement | null) => void
}) {
  const name = NAMES[fader]
  const percent = Math.round(level * 100)
  const set = (value: number) => setLevel(fader, Math.max(0, Math.min(1, value)))

  const slide = (event: PointerEvent<HTMLDivElement>) => {
    if (event.type === 'pointerdown') event.currentTarget.setPointerCapture(event.pointerId)
    else if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
    const box = event.currentTarget.getBoundingClientRect()
    const value = (box.bottom - event.clientY) / box.height
    // Settles on the mark, which a finger could not hit exactly.
    set(Math.abs(value - NORMAL) < 0.025 ? NORMAL : value)
  }

  const step = (event: KeyboardEvent) => {
    const to = {
      ArrowUp: level + 0.05,
      ArrowRight: level + 0.05,
      ArrowDown: level - 0.05,
      ArrowLeft: level - 0.05,
      Home: 0,
      End: 1,
    }[event.key]
    if (to === undefined) return
    event.preventDefault()
    // The song page moves through the setlist with the same keys.
    event.stopPropagation()
    set(to)
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-2">
      <Num className={cx('text-[12px]', muted ? 'text-ink-3/50' : 'text-ink-3')}>{percent}</Num>
      <div
        role="slider"
        tabIndex={0}
        aria-label={`${name} level`}
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        onPointerDown={slide}
        onPointerMove={slide}
        onKeyDown={step}
        className="relative h-[clamp(150px,34vh,240px)] w-full max-w-16 cursor-ns-resize touch-none overflow-hidden rounded-md bg-sunk"
      >
        <div
          className={cx(
            'absolute inset-x-0 bottom-0 transition-colors duration-200',
            muted ? 'bg-ink-3/12' : fader === 'master' ? 'bg-ink/18' : 'bg-accent/22',
          )}
          style={{ height: `${percent}%` }}
        >
          <div
            ref={light}
            className={cx('absolute inset-0 origin-bottom', fader === 'master' ? 'bg-ink/70' : 'bg-accent/75')}
            style={{ transform: 'scaleY(0)' }}
          />
          <div
            className={cx(
              'absolute inset-x-0 top-0 h-1 transition-colors duration-200',
              muted ? 'bg-ink-3/50' : fader === 'master' ? 'bg-ink' : 'bg-accent',
            )}
          />
        </div>
        {/* As the band was mixed, for finding the way back. */}
        {level !== NORMAL && (
          <div
            aria-hidden
            className="absolute left-1/2 h-0.5 w-3 -translate-x-1/2 rounded-full bg-ink-3"
            style={{ bottom: `${NORMAL * 100}%` }}
          />
        )}
      </div>
      <button
        type="button"
        aria-pressed={!muted}
        onClick={() => toggleMute(fader)}
        className={cx(
          'sc-tight h-9 w-full max-w-16 rounded-full text-[12.5px] font-medium transition-all duration-200',
          'ease-[var(--ease-smooth)] active:scale-95',
          muted ? 'bg-sunk text-ink-3 line-through' : fader === 'master' ? 'bg-ink text-bg' : 'bg-accent text-on-accent',
        )}
      >
        {name}
      </button>
    </div>
  )
}

const LINK = 'underline underline-offset-2 hover:text-ink'

/** Two of the instruments are free on the condition that their makers are named. */
export function Credits() {
  return (
    <details className="text-[12.5px] leading-relaxed text-ink-3">
      <summary className="cursor-pointer select-none">Who recorded the instruments</summary>
      <p className="m-0 mt-2">
        Rhodes by{' '}
        <a className={LINK} href="https://github.com/sfzinstruments/jlearman.jRhodes3d" target="_blank" rel="noreferrer">
          Jeff Learman
        </a>{' '}
        (
        <a className={LINK} href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
          CC BY 4.0
        </a>
        ), Wurlitzer by{' '}
        <a className={LINK} href="http://www.sullivang.net/" target="_blank" rel="noreferrer">
          Greg Sullivan
        </a>{' '}
        (
        <a className={LINK} href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noreferrer">
          CC BY 3.0
        </a>
        ), both shortened and evened out. The rest is in the public domain, thanks to Versilian Studios, Karoryfer,
        FreePats and others.
      </p>
    </details>
  )
}
