import { useEffect, useState } from 'react'
import { usePlayhead, type Playhead } from '@/features/audio/playhead'
import { placeAt, type Score } from '@/features/music/score'

/** Where the music is, as far as anything on screen has to know. */
export interface Now {
  playing: boolean
  countIn: boolean
  /** The bar that sounds or, while nothing does, the one that play begins on. */
  section: string | null
  pass: number
  bar: number
  /** Which chord of that bar. */
  chord: number
  line: string | null
  /** Bars until the next words, while nobody sings. */
  rest: number | null
  /** Only roughly known, next to a band that plays it live. No bar or word is marked then. */
  loose?: boolean
}

const NOWHERE: Now = { playing: false, countIn: false, section: null, pass: 0, bar: 0, chord: 0, line: null, rest: null }

/** Eyes have to be there before the voice. */
const AHEAD_S = 0.22

function read(score: Score, head: Playhead): Now {
  const { playing, position, beat: sounding, cue } = head
  if (!playing && !cue) return NOWHERE
  const beat = sounding ?? cue
  const place = placeAt(score, beat)
  const early = beat + (position && sounding !== null ? AHEAD_S / position.spb : 0)
  const line = playing
    ? score.lines.findLast((l) => l.from <= early && early < l.to)
    : // The first one that will be sung. Play begins on a whole bar.
      score.lines.find((l) => l.from >= beat && l.from < beat + score.perBar)
  const next = playing && !line ? score.lines.find((l) => l.from > early) : undefined
  return {
    playing,
    countIn: playing && sounding === null,
    section: place?.section.id ?? null,
    pass: place?.pass ?? 0,
    bar: place?.bar ?? 0,
    chord: place ? Math.max(0, place.section.bars[place.bar]!.chords.findLastIndex((c) => c.beat <= place.beat + 0.001)) : 0,
    line: line?.id ?? null,
    rest: next ? Math.max(1, Math.ceil((next.from - beat) / score.perBar - 0.05)) : null,
  }
}

/** Follows the transport, and only says something when it reaches the next chord, bar or line. */
export function useNow(score: Score): Now {
  const head = usePlayhead()
  const [now, setNow] = useState<Now>(() => read(score, head))

  useEffect(() => {
    let raf = 0
    let told: Partial<Now> = {}
    const look = () => {
      const next = read(score, head)
      // Asking React in every frame would keep it from anything that can wait, like another page.
      if ((Object.keys(next) as Array<keyof Now>).some((key) => next[key] !== told[key])) setNow((told = next))
    }
    const loop = () => {
      head.poll()
      look()
      raf = head.playing ? requestAnimationFrame(loop) : 0
    }
    const wake = () => {
      look()
      if (head.playing && !raf) raf = requestAnimationFrame(loop)
    }
    wake()
    const leave = head.subscribe(wake)
    return () => {
      leave()
      cancelAnimationFrame(raf)
    }
  }, [score, head])

  return now
}
