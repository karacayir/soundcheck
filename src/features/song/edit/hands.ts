import { useEffect, useRef, type RefObject } from 'react'
import type { ChartBar } from '@/features/music/chart-schema'
import type { Score } from '@/features/music/score'
import type { Picked } from '@/features/score/types'
import { clearBars, copyBars, deleteBars, removeChord, toggleSame, writeBars } from '../doc'
import type { EditSession } from './session'

/** Tells the page how much of it the controls cover, and keeps them above the keyboard of a phone. */
export function useDockHeight(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const root = document.documentElement.style
    const measure = () => root.setProperty('--sc-dock', `${Math.round(ref.current?.offsetHeight ?? 0)}px`)
    const observer = new ResizeObserver(measure)
    if (ref.current) observer.observe(ref.current)

    const view = window.visualViewport
    const lift = () => {
      const covered = view ? window.innerHeight - view.height - view.offsetTop : 0
      // Small differences are the address bar coming and going, and pinching is not a keyboard.
      root.setProperty('--sc-keyboard', covered > 120 && view!.scale === 1 ? `${Math.round(covered)}px` : '0px')
    }
    view?.addEventListener('resize', lift)
    view?.addEventListener('scroll', lift)
    return () => {
      observer.disconnect()
      view?.removeEventListener('resize', lift)
      view?.removeEventListener('scroll', lift)
      root.removeProperty('--sc-dock')
      root.removeProperty('--sc-keyboard')
    }
  }, [ref])
}

/** What somebody picks must not disappear behind the tools for it. */
export function useInView(picked: Picked | null): void {
  useEffect(() => {
    if (!picked || !('section' in picked) || picked.kind === 'words') return
    const id = CSS.escape(picked.section)
    const el = document.querySelector<HTMLElement>(
      picked.kind === 'bars' ? `[data-bar="${id}\\:${picked.to}"]` : `[data-section="${id}"]`,
    )
    if (!el) return
    const box = el.getBoundingClientRect()
    const floor = window.innerHeight - (document.querySelector('[data-dock]')?.getBoundingClientRect().height ?? 0) - 24
    const by = box.top < 72 ? box.top - 96 : Math.min(box.bottom, box.top + 120) > floor ? Math.min(box.bottom, box.top + 120) - floor : 0
    if (by) window.scrollBy({ top: by, behavior: 'smooth' })
  }, [picked])
}

const HOLD_MS = 480

/** A long press on a bar or a line starts editing right there. */
export function useHold(allowed: boolean, onHold: (picked: Picked | null) => void) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const from = useRef({ x: 0, y: 0 })
  useEffect(() => () => clearTimeout(timer.current), [])
  if (!allowed) return {}

  const stop = () => clearTimeout(timer.current)
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return
      const target = e.target as Element
      from.current = { x: e.clientX, y: e.clientY }
      stop()
      timer.current = setTimeout(() => {
        const bar = target.closest<HTMLElement>('[data-bar]')
        const line = target.closest<HTMLElement>('[data-line]')
        if (!bar && !line) return
        navigator.vibrate?.(12)
        // The tap that ends the press is not one on whatever is there by then.
        window.addEventListener('click', (click) => click.stopPropagation(), { capture: true, once: true })
        if (bar) {
          const index = Number(bar.dataset['index'])
          return onHold({ kind: 'bars', section: bar.dataset['sectionId']!, from: index, to: index, beat: 0 })
        }
        const [, section, index] = line!.dataset['line']!.match(/^(.*):(\d+)$/)!
        onHold({ kind: 'words', section: section!, line: Number(index) })
      }, HOLD_MS)
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > 8) stop()
    },
    onPointerUp: stop,
    onPointerCancel: stop,
    onContextMenu: (e: React.MouseEvent) => {
      if ((e.target as Element).closest('[data-bar], [data-line]')) e.preventDefault()
    },
  }
}

/** What was copied stays for the next song too. */
let clipboard: ChartBar[] = []
export const copied = () => clipboard
export const copy = (bars: ChartBar[]) => {
  clipboard = bars
}

/**
 * With a keyboard: type a chord and it goes into the bar, arrows walk from bar
 * to bar, and the usual shortcuts do the usual things.
 */
export function useEditKeys(session: EditSession | null, picked: Picked | null, pick: (picked: Picked | null) => void, score: Score, stepBack: (how: 'undo' | 'redo') => void): void {
  const latest = useRef({ picked, score, stepBack })
  latest.current = { picked, score, stepBack }

  useEffect(() => {
    if (!session) return
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return
      const { picked, score } = latest.current
      const command = event.metaKey || event.ctrlKey
      const key = event.key.toLowerCase()
      const done = () => {
        event.preventDefault()
        event.stopPropagation()
      }

      if (command && (key === 'z' || key === 'y')) {
        done()
        return latest.current.stepBack(key === 'y' || event.shiftKey ? 'redo' : 'undo')
      }
      if (event.key === 'Escape' && picked) {
        done()
        return pick(null)
      }
      if (picked?.kind === 'section' && (key === 'arrowleft' || key === 'arrowright')) return done()
      if (picked?.kind !== 'bars') {
        // The next song is one arrow away, and nobody means that while editing.
        if (key.startsWith('arrow') && (key === 'arrowleft' || key === 'arrowright')) done()
        return
      }

      const section = score.sections.find((s) => s.id === picked.section)
      if (!section) return
      if (command) {
        if (key === 'c' || key === 'x') {
          done()
          copy(copyBars(session.state.get().doc, picked))
          if (key === 'x') session.change((d) => clearBars(d, picked))
        } else if (key === 'v' && clipboard.length) {
          done()
          session.change((d) => writeBars(d, picked.section, picked.from, clipboard))
        }
        return
      }
      const by = { arrowleft: -1, arrowright: 1, arrowup: -4, arrowdown: 4 }[key]
      if (by !== undefined) {
        done()
        const to = (event.shiftKey ? picked.to : by < 0 ? picked.from : picked.to) + by
        if (event.shiftKey) return pick({ ...picked, to: Math.min(section.bars.length - 1, Math.max(picked.from, to)) })
        const go = (section: string, bar: number) => pick({ kind: 'bars', section, from: bar, to: bar, beat: 0 })
        const last = section.bars.length - 1
        if (to >= 0 && to <= last) return go(section.id, to)
        // The row below is shorter.
        if (by === 4 && picked.to >> 2 < last >> 2) return go(section.id, last)
        // Over the edge into the section before or after, in the same column.
        const other = score.sections[section.index + Math.sign(by)]
        if (!other?.bars.length || other.locked) return
        const end = other.bars.length - 1
        const column = picked.from % 4
        return go(other.id, by === 1 ? 0 : by === -1 ? end : Math.min(end, by === 4 ? column : (end & ~3) + column))
      }
      if (key === 'backspace' || key === 'delete') {
        done()
        const chords = section.bars[picked.from]?.chords ?? []
        if (event.shiftKey) {
          const left = section.bars.length - (picked.to - picked.from + 1)
          session.change((d) => deleteBars(d, picked))
          const at = Math.min(picked.from, left - 1)
          return pick(left > 0 ? { ...picked, from: at, to: at, beat: 0 } : null)
        }
        const one = picked.from === picked.to && chords.length > 1 && chords.some((c) => c.beat === picked.beat)
        return session.change((d) => (one ? removeChord(d, picked.section, picked.from, picked.beat) : clearBars(d, picked)))
      }
      if (event.key === '%') {
        done()
        return session.change((d) => toggleSame(d, picked))
      }
      if (event.key >= '1' && event.key <= String(score.perBar) && event.key.length === 1) {
        done()
        return pick({ ...picked, beat: Number(event.key) - 1 })
      }
      // The first letter of a chord: the rest is typed into the field, which gets this letter too.
      if (/^[a-gn|]$/.test(key) || key === 'enter') {
        const field = document.querySelector<HTMLInputElement>('[data-type-chord]')
        if (key === 'enter') done()
        else event.stopPropagation()
        field?.focus()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [session, pick])
}
