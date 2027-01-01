import { Loader2, Pause, Play } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { dustClock } from '@/design/dust/clock'
import { riverSamples, tempoHeat } from '@/design/dust/heat'
import { useDust } from '@/design/dust/useDust'
import { Button, cx, Segmented, Stepper } from '@/design/primitives'
import { instrumentsOf } from '@/features/audio/arrange'
import type { Channel } from '@/features/audio/desk'
import { engine } from '@/features/audio/engine'
import { GROOVES, grooveOf, type StyleId } from '@/features/audio/grooves'
import { scoreOf } from '@/features/music/score'
import { transposeKey } from '@/features/music/transpose'
import { InstrumentIcon } from '@/features/people/InstrumentIcon'
import { tick } from '@/lib/haptic'
import { Facts, Telling } from './Arrive'
import { InTime, Sheet } from './Device'
import { SONG } from './story'
import { AS_WRITTEN, change, hear, hush, loop, tune, useInReach, useSounding, useTune } from './tune'

const STYLES: readonly StyleId[] = ['disco', 'funk', 'rock', 'reggae']
const SEATS: ReadonlyArray<{ channel: Channel; plays: string; label: string }> = [
  { channel: 'drums', plays: 'drums', label: 'Drums' },
  { channel: 'bass', plays: 'bass', label: 'Bass' },
  { channel: 'guitar', plays: 'guitar', label: 'Guitar' },
  { channel: 'keys', plays: 'keys', label: 'Keys' },
]
/** As far as it still sounds like the same instruments. */
const FURTHEST = 6

export function AtHome() {
  return (
    <div className="mx-auto max-w-[1080px] px-5">
      <Telling title="Home alone, with the whole band.">
        Every chart can be played. Drums, bass, guitar and keys play it from top to bottom, in your key and at your tempo. Take yourself out, and play along.
      </Telling>
      <Room />
      <Facts
        className="mt-12 sm:mt-16"
        items={[
          { title: 'Real instruments', body: 'Recordings of drums, basses, guitars and keys, in ten grooves from ballad to hard rock.' },
          { title: 'Yours to slow down', body: 'Learn it at 80, play it at 112. Your tempo and your key stay yours, and the band’s chart stays as it is.' },
          { title: 'A click, if you want one', body: 'With a count-in, and its own volume. Like everybody else on the desk.' },
        ]}
      />
    </div>
  )
}

/** The band of this page, to play with. Everything here is heard at once, and nothing of it is kept. */
function Room() {
  const { style, up, tempo, out } = useTune()
  const score = useMemo(() => scoreOf(SONG, up), [up])
  const [fetching, setFetching] = useState<StyleId | null>(null)
  const band = useRef<HTMLDivElement>(null)
  const touched = up !== 0 || tempo !== AS_WRITTEN.tempo

  /** The new instruments are there before the old ones go, so the band does not stop for it. */
  const pick = async (next: StyleId) => {
    if (next === tune.get().style && !fetching) return
    setFetching(next)
    const both = [tune.get().style, next].flatMap((id) => instrumentsOf(grooveOf(id)))
    await engine.sampler.load([...new Set(both)])
    setFetching((now) => {
      if (now === next) change({ style: next })
      return now === next ? null : now
    })
  }
  const toggle = (channel: Channel) => {
    tick()
    change({ out: out.includes(channel) ? out.filter((other) => other !== channel) : [...out, channel] })
  }

  const actions = useMemo(() => {
    const go = (beat: number) => (engine.playing ? engine.seek(beat) : void hear(beat))
    return {
      onBar: (id: string, bar: number, beat?: number) => {
        const section = score.sections.find((s) => s.id === id)
        if (section) go(beat ?? section.from + bar * score.perBar)
      },
      onLine: ({ from }: { from: number }) => go(from),
      onChord() {},
    }
  }, [score])

  return (
    <InTime head={loop} className="mt-10 sm:mt-14">
      <div data-room className="overflow-hidden rounded-2xl bg-card">
        <div className="grid lg:grid-cols-[1fr_360px]">
          <div className="relative h-[330px] bg-card px-3 pt-4 sm:h-[440px] sm:px-5">
            {/* Every bar can be played from, which is a long way to go with the Tab key. */}
            <button
              type="button"
              onClick={() => band.current?.focus()}
              className="sr-only !z-20 rounded-full bg-accent px-4 py-2 text-[14px] font-medium text-on-accent focus:not-sr-only focus:!absolute focus:top-3 focus:left-3"
            >
              Skip the chart
            </button>
            <Sheet look={{ view: 'bars', words: true, map: true }} score={score} actions={actions} />
          </div>
          <div ref={band} tabIndex={-1} role="group" aria-label="The band" className="grid grid-cols-2 gap-2 p-3 sm:p-5 lg:grid-cols-1 lg:pl-0">
            {SEATS.map((seat) => (
              <Seat key={seat.channel} {...seat} tempo={tempo} out={out.includes(seat.channel)} onToggle={() => toggle(seat.channel)} />
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-4 bg-sunk/45 p-3 sm:p-5">
          <PlayButton />
          <Segmented
            className="w-full max-w-[380px] sm:w-[340px]"
            value={fetching ?? style}
            onChange={(next) => void pick(next)}
            options={STYLES.map((id) => ({
              value: id,
              label: (
                <>
                  {GROOVES[id].label}
                  {fetching === id && <Loader2 size={12} className="animate-spin" />}
                </>
              ),
            }))}
          />
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-3 sm:gap-x-3 lg:ml-auto">
            <span className="sc-label">Key</span>
            <Stepper
              decreaseLabel="Down a semitone"
              increaseLabel="Up a semitone"
              value={transposeKey(SONG.key, up)}
              highlight={up !== 0}
              canDecrease={up > -FURTHEST}
              canIncrease={up < FURTHEST}
              onDecrease={() => change({ up: up - 1 })}
              onIncrease={() => change({ up: up + 1 })}
              {...(up !== 0 && { onReset: () => change({ up: 0 }) })}
            />
            <span className="sc-label ml-1">Tempo</span>
            <Stepper
              decreaseLabel="Slower"
              increaseLabel="Faster"
              value={tempo}
              highlight={tempo !== AS_WRITTEN.tempo}
              canDecrease={tempo > 60}
              canIncrease={tempo < 160}
              onDecrease={() => change({ tempo: tempo - 4 })}
              onIncrease={() => change({ tempo: tempo + 4 })}
              {...(tempo !== AS_WRITTEN.tempo && { onReset: () => change({ tempo: AS_WRITTEN.tempo }) })}
            />
          </div>
          <p aria-live="polite" className="sr-only">
            {touched ? `${transposeKey(SONG.key, up)}, ${tempo} beats a minute` : ''}
          </p>
        </div>
      </div>
    </InTime>
  )
}

function PlayButton() {
  const sounding = useSounding()
  const on = sounding !== 'quiet'
  const ref = useInReach()
  return (
    <Button ref={ref} size="lg" aria-busy={sounding === 'coming' || undefined} onClick={() => (on ? hush() : void hear())} className="!h-13 !gap-3 !pr-7 !pl-2 !text-[16.5px]">
      <span aria-hidden className={cx('flex size-9 items-center justify-center rounded-full transition-colors duration-300', on ? 'bg-accent text-on-accent' : 'bg-ink text-bg', sounding === 'coming' && 'animate-pulse')}>
        {on ? <Pause size={14} strokeWidth={0} fill="currentColor" /> : <Play size={14} strokeWidth={0} fill="currentColor" className="ml-0.5" />}
      </span>
      {on ? 'Stop' : 'Play'}
    </Button>
  )
}

/** Somebody in the band. The dust under their name is how loud they are right now. */
function Seat({ channel, plays, label, tempo, out, onToggle }: { channel: Channel; plays: string; label: string; tempo: number; out: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={!out}
      aria-label={`${label}, ${out ? 'not playing' : 'playing'}`}
      onClick={onToggle}
      className={cx(
        'group relative flex min-h-[76px] items-center gap-3.5 overflow-hidden rounded-lg px-4 text-left transition-[background-color,transform] duration-200 ease-[var(--ease-smooth)] active:scale-[0.985] lg:min-h-0',
        out ? 'bg-night' : 'bg-sunk hover:bg-lift',
      )}
    >
      <Loudness channel={channel} tempo={tempo} />
      <InstrumentIcon id={plays} size={26} weight={1.5} className={cx('relative transition-colors duration-300', out ? 'text-ink-3' : 'text-ink')} />
      <span className="relative min-w-0 flex-1">
        <span className={cx('sc-tight block text-[16.5px] leading-tight font-medium transition-colors duration-300', out ? 'text-ink-3' : 'text-ink')}>{label}</span>
        <span className={cx('grid text-[13px] leading-snug', out ? 'text-accent' : 'text-ink-3')}>
          <span className={cx('col-start-1 row-start-1 transition-opacity duration-300', out && 'opacity-0')}>
            <span className="[@media(hover:hover)]:hidden">Tap to take out</span>
            <span className="[@media(hover:none)]:hidden">Click to take out</span>
          </span>
          <span className={cx('col-start-1 row-start-1 transition-opacity duration-300', !out && 'opacity-0')}>That’s you</span>
        </span>
      </span>
    </button>
  )
}

/** Falls slower than it rises, as a needle does. */
const FALLS = 0.9
/** As high as it goes: up to the words, and not over them. */
const HIGHEST = 0.42

function Loudness({ channel, tempo }: { channel: Channel; tempo: number }) {
  const level = useRef(0)
  const ref = useDust(
    'river',
    () => {
      const heard = engine.playing ? engine.loudness(channel) : 0
      level.current = Math.max(heard, level.current * FALLS)
      const presence = HIGHEST * Math.min(1, level.current * 1.15) ** 1.5
      return {
        uniforms: { uVertical: 0, uMiddle: 0, uDensity: 0.62 },
        river: riverSamples([{ from: 0, to: 1, heat: tempoHeat(tempo), presence }], 1),
      }
    },
    () => engine.playing || level.current > 0.01,
  )
  useEffect(() => engine.subscribe(() => dustClock().wake()), [])
  return <canvas ref={ref} aria-hidden className="sc-dust absolute inset-0 size-full" />
}
