import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { reducedMotion } from '@/design/dust/clock'
import { engine } from '@/features/audio/engine'
import { placeAt, type Score } from '@/features/music/score'
import { movePage, releasePage } from './page'
import type { Now } from './useNow'
import {
  beatAt, beatAtHeight, exactly, glide, heightAt, heightOf, moved, paced, pause, railOf, repeated, row, scrollFor, start, walkAt,
  type Rail, type Stretch, type Walk,
} from './walk'

/** Where on the free part of the screen the song is kept: with more ahead than behind. */
const LINE_AT = 0.36
/** This long after the last movement, the page goes on by itself. */
const LETS_GO_MS = 900
/** Pixels. Less was a tap, or a finger that rested on the screen. */
const SCROLLED = 12
/** How gently the page changes its pace. It looks as far ahead, so that it is not late for it. */
const CRUISE_S = 0.6
/** Quicker, to a place that somebody tapped: when the page is this far from where the band is now. */
const JUMP_S = 0.45
const JUMP = 240

/** What is written where. Read from the page, as only the browser knows how the lines broke. */
export function measure(score: Score, line: number, free: number): { stretches: Stretch[]; loops: Stretch[] } {
  const out: Stretch[] = []
  const loops: Stretch[] = []
  const box = (el: Element) => {
    const { top, bottom } = el.getBoundingClientRect()
    return { top: top + window.scrollY, bottom: bottom + window.scrollY }
  }
  for (const section of score.sections) {
    const el = document.querySelector(`[data-section="${CSS.escape(section.id)}"]`)
    if (!el || !section.beats) continue
    // Words are written as often as they are sung.
    const lines = [...el.querySelectorAll<HTMLElement>('[data-from]')]
    if (lines.length) {
      for (const line of lines) out.push({ from: Number(line.dataset['from']), to: Number(line.dataset['to']), ...box(line) })
      continue
    }
    const whole = { from: section.from, to: section.from + section.beats, ...box(el) }
    if (section.repeat > 1) loops.push(whole)
    const parts = [...el.querySelectorAll<HTMLElement>('[data-row]')].map((el) => {
      const [first, last] = el.dataset['row']!.split(' ').map((bar) => section.from + Number(bar) * score.perBar)
      const { top, bottom } = box(el)
      return row(first!, last!, top, bottom, line)
    })
    if (!parts.length) out.push(whole)
    else if (section.repeat === 1) out.push(...parts)
    else out.push(...repeated(whole, section.repeat, parts, line, free))
  }
  return { stretches: out.sort((a, b) => a.from - b.from), loops }
}

export interface Concert {
  running: boolean
  /** Somebody is scrolling, and it waits for them. */
  held: boolean
  bpm: number
  now: Now
  /** The band is here, now. The bar may be played more than once: then the time that is closest. */
  go: (beat: number, every?: { length: number; times: number }) => void
  toggle: () => void
  /** The next section begins now, or this one once more, or the one before. */
  step: (by: 1 | -1) => void
  pace: (bpm: number) => void
}

/**
 * For the stage: the band plays, the app is silent, and the page moves along
 * by itself. It does not claim to know the beat, so nothing is marked but the
 * section. A scroll by hand takes over, and it goes on from there.
 */
export function useConcert(on: boolean, score: Score, tempo: number, look: string): Concert {
  const walk = useRef<Walk>(walkAt(tempo))
  const [seen, setSeen] = useState({ running: false, held: false, bpm: tempo, section: null as string | null, pass: 0 })
  const wake = useRef(() => {})
  const settle = useRef(() => {})
  const fresh = useRef(true)
  /** This walk was put on hold, and nobody asked for another place since. */
  const rests = useRef<Walk | null>(null)
  const latest = useRef(score)
  latest.current = score

  // Another tempo was chosen on the page, before it began.
  useEffect(() => {
    walk.current = { ...walkAt(tempo), beat: walk.current.beat }
    setSeen((s) => ({ ...s, bpm: tempo, running: false }))
  }, [tempo])

  useEffect(() => {
    if (!on) {
      fresh.current = true
      walk.current = pause(walk.current, performance.now())
      return setSeen((s) => ({ ...s, running: false, held: false }))
    }
    let raf = 0
    let told: Partial<typeof seen> = {}
    let stretches: Stretch[] = []
    let loops: Stretch[] = []
    /** Moved a little within a part that is played again: the time is still right, and the page finds back by its end. */
    let lean: { by: number; from: number; to: number } | null = null
    let rail: Rail = [[0, 0], [1, 0]]
    let at = window.scrollY
    let speed = 0
    let last = 0
    /** What this set, as the browser rounded it. Anything else is somebody's hand. */
    let expected = window.scrollY
    let hand: { from: number; last: number; touching: boolean } | null = null

    const take = () => {
      const free = window.innerHeight - (document.querySelector('[data-dock]')?.getBoundingClientRect().height ?? 0)
      const line = free * LINE_AT
      ;({ stretches, loops } = measure(latest.current, line, free))
      rail = railOf({
        first: stretches[0]?.top ?? 0,
        last: Math.max(0, ...stretches.map((s) => s.bottom)),
        line,
        end: document.documentElement.scrollHeight - window.innerHeight,
      })
    }

    /** From where they left it. */
    const letGo = (time: number) => {
      const { scrollY } = window
      if (hand && Math.abs(scrollY - hand.from) > SCROLLED) {
        const beat = beatAt(walk.current, time)
        const height = heightAt(rail, scrollY)
        const loop = loops.find((s) => s.from <= beat && beat < s.to && s.top <= height && height <= s.bottom)
        lean = loop ? { by: scrollY - scrollFor(rail, heightOf(stretches, beat)), from: beat, to: loop.to } : null
        if (!loop) walk.current = moved(walk.current, beatAtHeight(stretches, height, beat), time)
      }
      if (hand) [at, speed, expected] = [scrollY, 0, scrollY]
      hand = null
    }

    const step = (time: number) => {
      raf = 0
      const score = latest.current
      const total = score.bars * score.perBar
      const { scrollY } = window
      const seconds = Math.min(0.1, (time - last) / 1000)
      last = time

      if (Math.abs(scrollY - expected) > 2) {
        hand = { from: hand?.from ?? expected, touching: hand?.touching ?? false, last: time }
        expected = scrollY
        releasePage()
      }
      if (hand && !hand.touching && time - hand.last > LETS_GO_MS) letGo(time)

      let beat = beatAt(walk.current, time)
      if (beat >= total && walk.current.running) walk.current = { ...pause(walk.current, time), beat: total }
      beat = Math.min(beat, total)
      const ahead = walk.current.running ? (CRUISE_S * walk.current.bpm) / 60 : 0
      let moving = walk.current.running
      if (hand) {
        // What they are looking at is where it will go on.
        const scrolled = Math.abs(scrollY - hand.from) > SCROLLED
        const height = heightAt(rail, scrollY)
        if (scrolled && !loops.some((s) => s.from <= beat && beat < s.to && s.top <= height && height <= s.bottom)) beat = beatAtHeight(stretches, height, beat)
        moving = true
      } else {
        if (lean && (beat < lean.from || beat >= lean.to)) lean = null
        const off = lean ? lean.by * (1 - (beat - lean.from) / (lean.to - lean.from)) : 0
        const scrollAt = (beat: number) => Math.min(rail.at(-1)![1], Math.max(0, scrollFor(rail, heightOf(stretches, Math.min(total, beat))) + off))
        // Told to hold, it stands still at once, also when it was a little behind.
        const to = walk.current === rests.current ? at : scrollAt(beat + ahead)
        if (walk.current === rests.current) speed = 0
        if (reducedMotion()) {
          // Now and then a jump, in place of moving all the time.
          if (Math.abs(to - scrollY) > window.innerHeight * 0.25 || !walk.current.running) at = to
        } else {
          const far = Math.min(1, Math.abs(scrollAt(beat) - at) / JUMP)
          ;({ at, speed } = glide(at, to, speed, seconds, CRUISE_S + (JUMP_S - CRUISE_S) * far))
          if (Math.abs(to - at) < 0.3 && Math.abs(speed) < 2 && !walk.current.running) at = to
        }
        movePage(at)
        expected = window.scrollY
        moving ||= Math.abs(to - at) > 0.3
      }

      const place = placeAt(score, Math.min(beat, total - 0.01))
      const next = {
        running: walk.current.running,
        held: hand !== null && Math.abs(window.scrollY - hand.from) > SCROLLED,
        bpm: walk.current.bpm,
        section: place?.section.id ?? null,
        pass: place?.pass ?? 0,
      }
      // Asking React in every frame would keep it from ever getting to the next song.
      if ((Object.keys(next) as Array<keyof typeof next>).some((key) => next[key] !== told[key])) setSeen((told = next))
      if (moving && !raf) raf = requestAnimationFrame(step)
    }
    const run = () => {
      if (raf) return
      last = performance.now()
      raf = requestAnimationFrame(step)
    }
    wake.current = run
    settle.current = () => {
      // Scrolled just now, and the next thing is pressed already.
      if (Math.abs(window.scrollY - expected) > 2) hand ??= { from: expected, touching: false, last: 0 }
      letGo(performance.now())
      run()
    }

    const down = (event: TouchEvent | PointerEvent) => {
      if ((event.target as Element | null)?.closest?.('[data-dock]')) return
      const now = performance.now()
      hand = { from: hand?.from ?? window.scrollY, touching: true, last: now }
      run()
    }
    const up = (event: TouchEvent | PointerEvent) => {
      if ('touches' in event && event.touches.length) return
      if (!hand) return
      // A tap has no weight: nothing to wait for.
      const still = Math.abs(window.scrollY - hand.from) <= SCROLLED
      hand = still ? null : { ...hand, touching: false, last: performance.now() }
      run()
    }
    const resized = () => {
      take()
      run()
    }
    take()
    if (fresh.current) {
      // It begins where the reader is: where the app was playing, or what they had scrolled to.
      const beat = engine.playing ? engine.beat : engine.cue
      if (engine.playing) engine.stop()
      walk.current = { ...walk.current, beat: beat || (window.scrollY > SCROLLED ? beatAtHeight(stretches, heightAt(rail, window.scrollY), 0) : 0) }
      fresh.current = false
    }
    run()
    const observer = new ResizeObserver(resized)
    // The whole page: the controls at its end make room for themselves a little later.
    observer.observe(document.body)
    window.addEventListener('resize', resized)
    window.addEventListener('scroll', run, { passive: true })
    window.addEventListener('touchstart', down, { passive: true })
    window.addEventListener('touchend', up, { passive: true })
    window.addEventListener('touchcancel', up, { passive: true })
    return () => {
      wake.current = settle.current = () => {}
      cancelAnimationFrame(raf)
      releasePage()
      observer.disconnect()
      window.removeEventListener('resize', resized)
      window.removeEventListener('scroll', run)
      window.removeEventListener('touchstart', down)
      window.removeEventListener('touchend', up)
      window.removeEventListener('touchcancel', up)
    }
  }, [on, score, look])

  const set = useCallback((how: (walk: Walk, now: number) => Walk) => {
    settle.current()
    walk.current = how(walk.current, performance.now())
    wake.current()
  }, [])
  const go = useCallback<Concert['go']>((beat, every) => {
    set((walk, now) => {
      const near = beatAt(walk, now)
      const times = every ? Array.from({ length: every.times }, (_, i) => beat + i * every.length) : [beat]
      const best = times.reduce((a, b) => (Math.abs(b - near) < Math.abs(a - near) ? b : a))
      return exactly(walk, best, now, latest.current.perBar)
    })
  }, [set])
  const toggle = useCallback(() => {
    set((walk, now) => {
      if (walk.running) return (rests.current = pause(walk, now))
      const { bars, perBar } = latest.current
      return start(walk.beat >= bars * perBar ? { ...walk, beat: 0 } : walk, now)
    })
  }, [set])
  const step = useCallback((by: 1 | -1) => {
    const { sections, perBar } = latest.current
    const parts = sections.filter((s) => s.beats > 0)
    set((walk, now) => {
      const beat = beatAt(walk, now)
      const at = parts.findLastIndex((s) => s.from <= beat)
      // Pressed a moment late, it still means the one before.
      const to = by > 0 ? parts[at + 1] : beat - (parts[at]?.from ?? 0) > perBar ? parts[at] : parts[at - 1]
      return to ? exactly(walk, to.from, now, perBar) : walk
    })
  }, [set])
  const pace = useCallback((bpm: number) => set((walk, now) => paced(walk, Math.min(300, Math.max(30, bpm)), now)), [set])

  const { running, held, bpm, section, pass } = seen
  const now = useMemo<Now>(
    () => ({ playing: running, countIn: false, section, pass, bar: -1, chord: -1, line: null, rest: null, loose: true }),
    [running, section, pass],
  )
  return { running, held, bpm, now, go, toggle, step, pace }
}
