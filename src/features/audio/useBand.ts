import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import type { Song } from '@/content/types'
import { createStore, safeStorage, useStore } from '@/lib/store'
import { arrange } from './arrange'
import { bringInstruments, hearChord, installBand } from './band'
import { CHANNELS, type Fader } from './desk'
import { engine } from './engine'

const MIXER_KEY = 'soundcheck:mixer:v2'
export const FADERS = ['master', ...CHANNELS] as const

/** Everybody's own, kept on this phone. Nothing here changes a song. */
export interface MixerState {
  /** From 0 to 1. `NORMAL` is as the band was mixed, above it is louder. */
  levels: Record<Fader, number>
  muted: Record<Fader, boolean>
}

export const NORMAL = 0.75

const all = <T>(value: T) => Object.fromEntries(FADERS.map((fader) => [fader, value])) as Record<Fader, T>
const MIXER_DEFAULTS: MixerState = { levels: all(NORMAL), muted: all(false) }

function loadMixer(): MixerState {
  try {
    const kept = JSON.parse(safeStorage.read(MIXER_KEY) ?? '{}') as Partial<MixerState>
    return { levels: { ...MIXER_DEFAULTS.levels, ...kept.levels }, muted: { ...MIXER_DEFAULTS.muted, ...kept.muted } }
  } catch {
    return MIXER_DEFAULTS
  }
}

export function applyMixer({ levels, muted }: MixerState): void {
  // Squared, so that the same move of the finger sounds like the same step everywhere.
  for (const fader of FADERS) engine.setLevel(fader, muted[fader] ? 0 : (levels[fader] / NORMAL) ** 2)
}

export const mixerStore = createStore<MixerState>(loadMixer(), (value) => {
  safeStorage.write(MIXER_KEY, JSON.stringify(value))
  applyMixer(value)
})
applyMixer(mixerStore.get())

export function useMixer(): MixerState {
  return useStore(mixerStore)
}

/** Moving a fader brings a muted channel back. */
export function setLevel(fader: Fader, level: number): void {
  mixerStore.set((prev) => ({ levels: { ...prev.levels, [fader]: level }, muted: { ...prev.muted, [fader]: false } }))
}

export function toggleMute(fader: Fader): void {
  mixerStore.set((prev) => ({ ...prev, muted: { ...prev.muted, [fader]: !prev.muted[fader] } }))
}

export function resetMixer(): void {
  mixerStore.set(MIXER_DEFAULTS)
}

export const isMixerUntouched = (state: MixerState) =>
  FADERS.every((fader) => state.levels[fader] === NORMAL && !state.muted[fader])

/** Live transport position, re-rendered once per animation frame while playing. */
export function useTransport() {
  const snapshot = useSyncExternalStore(
    (listener) => engine.subscribe(listener),
    () => engine.position,
    () => null,
  )
  const playing = useSyncExternalStore(
    (listener) => engine.subscribe(listener),
    () => engine.playing,
    () => false,
  )

  useEffect(() => {
    if (!playing) return
    let raf = 0
    const loop = () => {
      engine.poll()
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [playing])

  return { position: snapshot, playing }
}

/**
 * Wires a song into the transport: its band, its instruments, tempo, meter and
 * count-in. Gives back a way to hear a single chord on those instruments.
 */
export function useSongBand(song: Song, style: string, countIn: number, keyOffset: number, tempo: number): (symbol: string) => void {
  const arrangement = useMemo(() => arrange(song, style, keyOffset, tempo), [song, style, keyOffset, tempo])

  // A ref so the voices see fresh state without being re-registered each render.
  const current = useRef(arrangement)
  current.current = arrangement
  useEffect(() => installBand(engine, () => current.current), [])

  const { groove, beats, bars } = arrangement
  useEffect(() => void bringInstruments(engine, current.current), [groove])
  useEffect(() => {
    engine.configure({ bpm: tempo, beatsPerBar: beats, countInBars: countIn, totalBars: bars.length })
  }, [tempo, beats, countIn, bars.length])

  // Leaving a song should never leave a click running in someone's pocket.
  useEffect(
    () => () => {
      engine.stop()
      engine.cue = 0
    },
    [song.id],
  )

  return useCallback((symbol) => hearChord(engine, current.current, symbol), [])
}
