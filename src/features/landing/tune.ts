import { useEffect, useSyncExternalStore, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { instrumentsOf } from '@/features/audio/arrange'
import { CHANNELS, type Channel } from '@/features/audio/desk'
import { engine } from '@/features/audio/engine'
import { grooveOf, type StyleId } from '@/features/audio/grooves'
import { applyMixer, mixerStore, useSongBand } from '@/features/audio/useBand'
import { createStore, useStore } from '@/lib/store'
import { Loop } from './playheads'
import { useSeen } from './scroll'
import { BEATS, beatOfSection, SONG } from './story'

/**
 * The band of the landing page. There is one for the whole page: whoever
 * presses play at the top still hears it at the bottom, and what they change
 * about it on the way is heard at once. It is the band of the app, playing
 * recordings that come with the page. Nobody is asked and nothing is paid.
 */
export interface Tune {
  style: StyleId
  /** In semitones. */
  up: number
  tempo: number
  /** Who does not play. */
  out: readonly Channel[]
}

// Nobody asked for a click. It is the one thing that the page turns off.
export const AS_WRITTEN: Tune = { style: SONG.style, up: 0, tempo: SONG.tempo!, out: ['click'] }
export const tune = createStore<Tune>(AS_WRITTEN)
export const useTune = () => useStore(tune)
export const change = (patch: Partial<Tune>) => tune.set((now) => ({ ...now, ...patch }))

export const loop = new Loop(BEATS, beatOfSection('verse-1'), () => tune.get().tempo)

/** Somebody has moved on the page. Until then, no instrument is fetched. */
export const wanted = createStore(false)
/** Play was pressed, and the instruments are on their way. */
const coming = createStore(false)

/** Longer than this nobody waits. The click needs no recording, and the others come in when they are there. */
const PATIENCE_MS = 8000
/** Lines are two bars long. */
const LINE = 8

export async function hear(from?: number): Promise<void> {
  // A phone only allows sound in the same moment as the tap.
  void engine.unlock()
  flushSync(() => {
    wanted.set(true)
    coming.set(true)
  })
  await Promise.race([
    engine.sampler.load(instrumentsOf(grooveOf(tune.get().style))),
    new Promise((resolve) => setTimeout(resolve, PATIENCE_MS)),
  ])
  if (!coming.get()) return
  coming.set(false)
  const beat = from ?? loop.beat ?? loop.cue
  engine.seek(from ?? beat - (beat % LINE))
  await engine.start()
}

export function hush(): void {
  coming.set(false)
  engine.stop()
}

export function useSounding(): 'playing' | 'coming' | 'quiet' {
  const isComing = useStore(coming)
  const playing = useSyncExternalStore(
    (listener) => engine.subscribe(listener),
    () => engine.playing,
  )
  return playing ? 'playing' : isComing ? 'coming' : 'quiet'
}

/** How many buttons that stop the band are on the screen. */
const inReach = createStore(0)
export const useAtHand = () => useStore(inReach) > 0
/** Says so, for the button that `ref` is given to. */
export function useInReach(): RefObject<HTMLButtonElement | null> {
  const [ref, seen] = useSeen<HTMLButtonElement>()
  useEffect(() => {
    if (!seen) return
    inReach.set((now) => now + 1)
    return () => inReach.set((now) => now - 1)
  }, [seen])
  return ref
}

/** Puts the band in the room, for as long as the page is there. */
export function Band(): null {
  const { style, up, tempo, out } = useTune()
  useSongBand(SONG, style, 0, up, tempo)

  // Not through the mixer: that is kept on the phone, for the songs of whoever this is.
  useEffect(() => {
    engine.setLevel('master', 1)
    for (const channel of CHANNELS) engine.setLevel(channel, out.includes(channel) ? 0 : 1)
  }, [out])
  useEffect(
    () => () => {
      coming.set(false)
      tune.set(AS_WRITTEN)
      applyMixer(mixerStore.get())
    },
    [],
  )
  return null
}
