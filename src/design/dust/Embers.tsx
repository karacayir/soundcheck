import { createContext, useContext, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { cx } from '../primitives'
import { Grains, grainTile, type Look, type Tone } from './grains'

const InHere = createContext<Grains | null>(null)

/**
 * Everything in here that is written with `useEmber` changes with its grains
 * when the song does: whoever did that, with a tap, a word to the chat, undo,
 * or a look at how it was.
 */
export function Embers({
  on,
  version,
  still = '',
  peeking = false,
  within,
  grains,
  className,
  children,
}: {
  /** While somebody is working on the song. */
  on: boolean
  /** The song that is shown. Another one is a change, and whatever else is drawn again is none. */
  version: unknown
  /** How it is shown: when this changes, everything is somewhere else, and nothing is different. */
  still?: string
  /** It is shown as it was. */
  peeking?: boolean
  /** Only what is inside of this can be seen. */
  within?: RefObject<HTMLElement | null>
  /** For what is not written by React. */
  grains?: RefObject<Grains | null>
  className?: string
  children: ReactNode
}) {
  const root = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [engine] = useState(() => new Grains())
  useImperativeHandle(grains, () => engine, [engine])
  const before = useRef({ on: false, version, still, peeking })

  // Here, and not in an effect: now the page is still as it was.
  const was = before.current
  // Whoever leaves sees what they leave behind go as well.
  engine.on = on || was.on
  engine.still = still !== was.still
  engine.turns = version !== was.version
  engine.peeking = peeking
  if (engine.turns) engine.measure(peeking !== was.peeking)

  useLayoutEffect(() => engine.attach(root.current!, canvas.current!, within), [engine, within])
  // Made before it is needed, when nobody waits for anything.
  useEffect(() => {
    if (!on) return
    const timer = setTimeout(grainTile, 400)
    return () => clearTimeout(timer)
  }, [on])
  // Everything in it has said by now what happened to it.
  useLayoutEffect(() => {
    engine.drawn()
    before.current = { on, version, still, peeking }
    engine.on = on
    engine.still = engine.turns = false
  })

  return (
    <InHere value={engine}>
      <div ref={root} className={cx('relative', className)}>
        {children}
        <canvas ref={canvas} aria-hidden style={{ display: 'none' }} className="pointer-events-none absolute -left-5 z-20 w-[calc(100%+2.5rem)] max-w-none print:hidden" />
      </div>
    </InHere>
  )
}

type Said = { [K in keyof Tone]?: Tone[K] | undefined }

/**
 * For the element that holds the text. Parts of it that change by themselves
 * have a `data-piece`, which says what is written there, and it has `data-pieces`.
 */
export function useEmber<T extends HTMLElement>(
  /** What is written. It changes when this does. */
  text: string,
  { id, changed = false, dark = false, atOnce = false, words = false, along = false }: Said & { /** To find it again in another place. */ id?: string | undefined } = {},
): RefObject<T | null> {
  const engine = useContext(InHere)
  const ref = useRef<T>(null)
  const was = useRef({ text, changed })
  const looks = useRef<Look[]>([])
  const glows = useRef<HTMLElement[]>([])
  // Before React writes the new one, the old one can still be looked at.
  if (engine && was.current.text !== text) looks.current = engine.look(ref.current, { words, atOnce })
  else if (engine && was.current.changed && !changed) glows.current = engine.glows(ref.current)
  const tone = useRef<Tone>({ changed, dark, atOnce, words, along })
  tone.current = { changed, dark, atOnce, words, along }

  useLayoutEffect(() => {
    const el = ref.current
    const old = was.current
    was.current = { text, changed }
    if (!engine || !el) return
    if (old.text !== text) engine.turn(el, id, looks.current, tone.current)
    if (old.changed === changed) return
    if (!changed && old.text === text) engine.cool(el, glows.current)
    // Whoever types sees it catch fire, and not fall apart.
    if (changed && (old.text === text || el.contains(document.activeElement))) engine.light(el)
  }, [engine, id, text, changed])
  useLayoutEffect(() => (engine && changed && ref.current ? engine.keep(ref.current) : undefined), [engine, changed])
  useLayoutEffect(() => {
    const el = ref.current
    if (!engine || !el) return
    engine.come(el, id, tone.current)
    return () => engine.go(el, id, tone.current)
  }, [engine, id])

  return ref
}

/** A text that changes with its grains, in the line that it is in. */
export function Ember({ text, className, style, children, ...tone }: Said & { text: string; className?: string; style?: CSSProperties; children?: ReactNode }) {
  const ref = useEmber<HTMLSpanElement>(text, tone)
  return (
    <span ref={ref} data-ember={tone.changed || undefined} style={style} className={cx('inline-block', tone.changed && 'text-accent', className)}>
      {children ?? text}
    </span>
  )
}

/** Where something was taken out, and the page has closed again: a line of grains. */
export function Seam({ upright = false, className }: { upright?: boolean; className?: string }) {
  useLayoutEffect(grainTile, [])
  return (
    <span
      aria-hidden
      data-seam
      className={cx(
        'sc-arrive pointer-events-none block bg-(image:--sc-grains) bg-size-[96px]',
        upright ? 'w-[5px] [mask-image:linear-gradient(to_bottom,transparent,#000_20%_80%,transparent)]' : 'h-[3px] [mask-image:linear-gradient(to_right,transparent,#000_20%_80%,transparent)]',
        className,
      )}
    />
  )
}
