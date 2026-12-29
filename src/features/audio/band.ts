import { instrumentsOf, playBar, type Arrangement, type PlayedNote } from './arrange'
import type { AudioEngine } from './engine'
import { voicingOf } from './harmony'
import { beep } from './sampler'

/** Loads what a song's band plays on. */
export function bringInstruments(engine: AudioEngine, song: Arrangement): Promise<void> {
  engine.setRoom(song.groove.room ?? 1)
  return engine.sampler.load(instrumentsOf(song.groove))
}

/**
 * Puts the click and the band on the engine. Both ask `getSong()` on every
 * beat, so another groove, tempo or key is heard from the next beat on.
 */
export function installBand(engine: AudioEngine, getSong: () => Arrangement): () => void {
  engine.setVoice('click', (event, ctx, into) => {
    const tick = (time: number, pitch: number, force: number) => {
      if (!engine.sampler.click(ctx, into.click, time, force, pitch)) beep(ctx, into.click, time, pitch, force)
    }
    const accent = event.beatInBar === 0
    // The count-in is the one thing you must not miss, so it is louder.
    const force = (event.isCountIn ? 1.4 : 0.85) * (accent ? 1.25 : 1)
    tick(event.time, accent ? 1.5 : 1, force)
    // Dotted beats are far apart, so the eighths between them are ticked too, softly.
    if (!getSong().compound) return
    for (const third of [1, 2]) tick(event.time + (third / 3) * event.spb, 0.8, force * 0.35)
  })

  let known: { song: Arrangement; bar: number; notes: PlayedNote[] } | null = null
  engine.setVoice('band', (event, ctx, into) => {
    if (event.isCountIn) return
    const song = getSong()
    if (known?.song !== song || known.bar !== event.bar) known = { song, bar: event.bar, notes: playBar(song, event.bar) }
    for (const note of known.notes) {
      if (Math.floor(note.at) !== event.beatInBar) continue
      const time = event.time + (note.at - event.beatInBar) * event.spb
      const force = note.force * song.groove.mix[note.part]
      if (note.part === 'drums') engine.sampler.drum(ctx, into.drums, song.groove.kit, note.piece, time, force)
      else engine.sampler.note(ctx, into[note.part], note.sound, note.key, time, note.length * event.spb, force, note.cut)
    }
  })

  return () => {
    engine.setVoice('click', null)
    engine.setVoice('band', null)
  }
}

/** Plays one chord on the keys of this song's band, bass note first. */
export function hearChord(engine: AudioEngine, song: Arrangement, symbol: string): void {
  const keys = voicingOf(symbol, 'wide')
  if (!keys.length) return
  void engine.tryOut((ctx, into, time) => {
    keys.forEach((key, i) => engine.sampler.note(ctx, into.keys, song.groove.keys.sound, key, time + i * 0.012, 1.1, 0.8))
  })
}
