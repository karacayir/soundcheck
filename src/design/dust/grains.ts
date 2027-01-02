import type { RefObject } from 'react'
import { rgb, type Ink } from '../palette'
import { goesFirst, onTouch, reducedMotion, scrolling } from './clock'

/**
 * What is written falls into grains, and the same grains become what is written
 * now. It stays warm until it is saved, and then it cools down.
 *
 * The grains are taken out of the letters on the page. Each one knows its whole
 * way from the beginning, so nothing adds up, and a slow phone only sees fewer
 * pictures of the same movement. They live on a canvas inside of what they
 * belong to, so that they scroll along with it without anybody doing anything.
 */

/** `told`: somebody watches it happen. `hand`: they did it themselves, and want to go on. `quick`: only a look at how it was. */
type Pace = 'told' | 'hand' | 'quick'
interface Times {
  /** How long a grain is on its way, and how far it swings out. */
  lasts: number
  sway: number
  /** The old text is gone after this, the new one begins to show after `wait`, and takes `shows`. */
  out: number
  wait: number
  shows: number
  /** From one to the next, as they are read, and for all of them together. */
  apart: number
  most: number
  /** How long something takes to its new place. */
  slides: number
}
const TIMES: Record<Pace, Times> = {
  told: { lasts: 980, sway: 17, out: 130, wait: 380, shows: 660, apart: 150, most: 1700, slides: 620 },
  hand: { lasts: 680, sway: 13, out: 100, wait: 220, shows: 420, apart: 50, most: 600, slides: 420 },
  quick: { lasts: 480, sway: 8, out: 90, wait: 200, shows: 300, apart: 0, most: 0, slides: 320 },
}
/** So long after somebody touched anything, what happens is their own doing. */
const BY_HAND_MS = 700
const COOLS_MS = 900
/** From the first to the last of what cools down. */
const COOLS_APART_MS = 650
const WARMS_MS = 700
/** What is warm lets go of a grain now and then. After this that stops as well, like all dust. */
const WARM_MS = 16_000
const WARM_EVERY_MS = 120
/** More than this nobody can tell apart, and a phone can draw as many. */
const most = () => (onTouch() ? 5000 : 9000)
/** How much of the letters becomes grains. Words have more of them than a chord. */
const SHARE = { one: 0.6, words: 0.4 }
const SMOOTH = 'cubic-bezier(0.22, 1, 0.36, 1)'
const ACCENT = 'var(--color-accent)'

/** Something that is written, as it looks at one moment. */
export interface Look {
  text: string
  /** Where it is on the screen, in pixels of the screen. */
  box: DOMRect
  /** Its dots, from its own corner, in its own pixels: x, y, x, y. */
  dots: number[]
  /** To keep it on the page until its turn, after the page has forgotten it. */
  picture: HTMLCanvasElement | null
  ink: Ink
}

interface Flight {
  from: number
  until: number
  /** Nine numbers for each grain: x, y, where to, when it goes, how long, how far it swings, where it turns, and whether it is the third ink. */
  grains: Float32Array
  a: Ink
  b: Ink
  c: Ink
  /** Comes out of nothing. Into nothing they all go. */
  comes: boolean
}
const EACH = 9
interface Picture {
  of: Element | null
  picture: HTMLCanvasElement
  x: number
  y: number
  width: number
  height: number
  until: number
  out: number
}

/** What is going to happen to one thing. All of it is looked at together, once the page has been drawn. */
type Turn = Change | { how: 'cools'; el: HTMLElement; glows: HTMLElement[] } | { how: 'warms'; el: HTMLElement }
type Change =
  | { how: 'turns'; el: HTMLElement; id: string | undefined; was: Look[]; tone: Tone }
  | { how: 'comes'; el: HTMLElement; id: string | undefined; tone: Tone }
  | { how: 'goes'; el: HTMLElement; id: string | undefined; was: Look[] }
interface Job {
  turn: Change
  is: Is[]
  box: DOMRect
}

export interface Tone {
  /** It is different from what is saved. */
  changed: boolean
  /** Dark letters on something light, as on what is picked. */
  dark: boolean
  /** It is there at once, and only what it was blows away: a number that somebody counts up. */
  atOnce: boolean
  words: boolean
  /** It stands over something else, and comes and goes with that. */
  along: boolean
}

interface Places {
  parts: Map<string, DOMRect>
  /** What is in them, from the corner of its part. */
  items: Map<string, { part: string; x: number; y: number; box: DOMRect }>
}

const smooth = (t: number) => t * t * (3 - 2 * t)
const settle = (t: number) => 1 - (1 - t) ** 3
const INKS: Ink[] = ['paper', 'orange', 'red', 'blue', 'night']
const colours = () => Object.fromEntries(INKS.map((ink) => [ink, `rgb(${rgb(ink).join()})`])) as Record<Ink, string>
let css: Record<Ink, string> | null = null

/** What was touched last, for the whole app. */
let touched = -Infinity
if (typeof window !== 'undefined') {
  for (const type of ['pointerdown', 'pointerup', 'keydown', 'input', 'change'] as const) {
    window.addEventListener(type, () => (touched = performance.now()), { capture: true, passive: true })
  }
}

export class Grains {
  /** Somebody is working on the song. Otherwise what is different is just there. */
  on = false
  /** The page is drawn in another way, which is no change of the song. */
  still = true
  /** What is drawn now is another version of the song. Otherwise nothing came, and nothing went. */
  turns = false
  /** Somebody only has a look at how it was. */
  peeking = false

  private root: HTMLElement | null = null
  private canvas: HTMLCanvasElement | null = null
  private ctx: CanvasRenderingContext2D | null = null
  /** Only what is inside of this can be seen. */
  private within: RefObject<HTMLElement | null> | undefined
  private told: Turn[] = []
  private pace: Pace = 'told'
  private places: Places | null = null
  private flights: Flight[] = []
  private pictures: Picture[] = []
  private raf = 0
  /** What the canvas covers, from the top of the root, and what was drawn on last. */
  private from = 0
  private marks: [number, number, number, number] | null = null
  private moves = new WeakMap<Element, Animation[]>()
  /** Until when something is not done yet. */
  private busy = new WeakMap<Element, number>()
  private warm = new Map<HTMLElement, { text: string; dots: number[] } | null>()
  private warmUntil = 0
  private warming: ReturnType<typeof setInterval> | undefined
  private timers = new Set<ReturnType<typeof setTimeout>>()

  attach(root: HTMLElement, canvas: HTMLCanvasElement, within?: RefObject<HTMLElement | null>): () => void {
    this.root = root
    this.canvas = canvas
    this.within = within
    this.ctx = canvas.getContext('2d')
    return () => this.leave()
  }

  /** The page is gone, and nothing on it has to fall apart for that. */
  leave(): void {
    this.on = false
    this.still = true
    this.told = []
    this.flights = []
    this.pictures = []
    cancelAnimationFrame(this.raf)
    this.raf = 0
    clearInterval(this.warming)
    this.warming = undefined
    for (const timer of this.timers) clearTimeout(timer)
    this.timers.clear()
    this.root = this.canvas = this.ctx = null
  }

  private get listens(): boolean {
    return this.on && !this.still && this.root !== null
  }

  /* ------------------------------------------------ what the page tells it -- */

  /** Before another version is drawn: where everything is. */
  measure(quick: boolean): void {
    this.pace = quick ? 'quick' : performance.now() - touched < BY_HAND_MS ? 'hand' : 'told'
    // While somebody writes on the page itself, what is below makes room with every letter.
    const field = document.activeElement
    const writes = !quick && field?.matches('input, textarea') && this.root?.contains(field)
    this.places = this.listens && !writes && !reducedMotion() ? this.placesNow() : null
  }
  /** Before another version is drawn: how it looks now. Nothing if nobody would see it. */
  look(el: HTMLElement | null, { words, atOnce }: Pick<Tone, 'words' | 'atOnce'>): Look[] {
    if (!el || !this.listens || !this.turns || reducedMotion()) return []
    // Somebody who taps on and on does not wait for the last one, and it does not stay for a moment either.
    const stays = !atOnce && (this.busy.get(el) ?? 0) < performance.now()
    return piecesOf(el).flatMap((piece) => this.lookAt(piece, words, stays) ?? [])
  }
  turn(el: HTMLElement, id: string | undefined, was: Look[], tone: Tone): void {
    if (this.turns) this.tell({ how: 'turns', el, id, was, tone })
  }
  /** It was not there before. While the song is the same, somebody wrote it in this place a moment ago. */
  come(el: HTMLElement, id: string | undefined, tone: Tone): void {
    if (this.turns && tone.along && !tone.changed) return
    if (this.turns) this.tell({ how: 'comes', el, id, tone })
    else if (tone.changed) this.light(el)
  }
  go(el: HTMLElement, id: string | undefined, tone: Tone): void {
    if (this.turns && !tone.along) this.tell({ how: 'goes', el, id, was: this.look(el, tone) })
  }
  /** It was empty, and now it is written, while nothing else is different. */
  write(el: HTMLElement): void {
    this.tell({ how: 'comes', el, id: undefined, tone: { changed: true, dark: false, atOnce: false, words: false, along: false } })
  }
  /** Before it is drawn without a colour: what has one. */
  glows(el: HTMLElement | null): HTMLElement[] {
    return el && this.listens ? inkedIn(el).filter((one) => inkOf(getComputedStyle(one).color) === 'orange') : []
  }
  cool(el: HTMLElement, glows: HTMLElement[]): void {
    this.tell({ how: 'cools', el, glows })
  }
  light(el: HTMLElement): void {
    this.tell({ how: 'warms', el })
  }
  /** As long as it is different from what is saved. */
  keep(el: HTMLElement): () => void {
    this.warm.set(el, null)
    return () => this.warm.delete(el)
  }
  /** It has been drawn. A section may have moved without a letter in it being different. */
  drawn(): void {
    if (this.places && !this.told.length) queueMicrotask(this.settle)
  }

  private tell(turn: Turn): void {
    // While somebody works on the app, React does everything twice.
    if (!this.listens || this.told.some((other) => other.el === turn.el && other.how === turn.how)) return
    this.told.push(turn)
    // After all of the page has been drawn, and before anybody has seen it.
    if (this.told.length === 1) queueMicrotask(this.settle)
  }

  /* -------------------------------------------------------- all of it at once -- */

  private settle = (): void => {
    const turns = this.told
    const before = this.places
    this.told = []
    this.places = null
    if (!this.root) return
    if (reducedMotion()) return this.fade(turns)

    const times = TIMES[this.pace]
    // A bar that went to another row is another element, and still the same bar.
    const came = new Map(turns.flatMap((turn) => (turn.how === 'comes' && turn.id ? [[turn.id, turn] as const] : [])))
    const both = new Set<Turn>()
    const plan: Change[] = []
    for (const turn of turns) {
      if (turn.how === 'cools' || turn.how === 'warms') continue
      if (turn.how === 'goes') {
        // It never left: that was React again.
        if (turn.el.isConnected) continue
        const other = turn.id ? came.get(turn.id) : undefined
        if (other) {
          both.add(other)
          if (textsOf(other.el).join(' ') !== turn.was.map((look) => look.text).join(' ')) plan.push({ ...other, how: 'turns', was: turn.was })
          continue
        }
      }
      plan.push(turn)
    }

    // First everything is looked at, and then everything is changed. The other way round the browser would start over for each of them.
    const after = before && this.placesNow()
    const now = performance.now()
    const jobs = plan.flatMap((turn): Job[] => {
      if (turn.how === 'goes') return turn.was.length ? [{ turn, is: [], box: turn.was[0]!.box }] : []
      if (!turn.el.isConnected) return []
      // What is in another row now has not come from anywhere.
      if (both.has(turn)) return []
      const is = piecesOf(turn.el).map((el): Is => ({ el, text: textOf(el), look: this.lookAt(el, turn.tone.words, false) }))
      const box = is.find(({ look }) => look)?.look!.box ?? (turn.how === 'turns' ? turn.was[0]?.box : undefined)
      return box ? [{ turn, is, box }] : []
    })
    jobs.sort((a, b) => (Math.abs(a.box.top - b.box.top) > 8 ? a.box.top - b.box.top : a.box.left - b.box.left))

    const frame = this.frameOf()
    const all = Math.min(times.most, times.apart * (jobs.length - 1))
    // More than can be drawn: then each of them has a few less.
    const dots = jobs.reduce((sum, { turn, is }) => sum + Math.max('was' in turn ? turn.was.reduce((n, look) => n + look.dots.length, 0) : 0, is.reduce((n, { look }) => n + (look?.dots.length ?? 0), 0)) / 2, 0)
    const share = Math.min(1, Math.max(0, most() - this.count) / Math.max(1, dots))
    jobs.forEach(({ turn, is }, i) => this.play(turn, is, now + (jobs.length > 1 ? (all * i) / (jobs.length - 1) : 0), now, times, frame, share))

    if (before && after) this.slide(before, after, times, frame, now)
    this.coolDown(turns)
    for (const turn of turns) if (turn.how === 'warms') this.catchFire(turn.el, frame)
    if (jobs.length || turns.some((turn) => turn.how === 'warms')) this.stayWarm()
    if (jobs.length) goesFirst(now + all + times.lasts)
  }

  /** For somebody who wants nothing to move: it only comes up where the other one was. */
  private fade(turns: Turn[]): void {
    for (const turn of turns) {
      if (turn.how !== 'turns' && turn.how !== 'comes') continue
      for (const el of shownBy(turn.el)) el.animate(hidden(el), { duration: 200 })
    }
  }

  private play(turn: Change, is: Is[], at: number, now: number, times: Times, frame: Frame, share: number): void {
    const was = turn.how === 'comes' ? [] : turn.was
    if (turn.how === 'goes') {
      for (const look of was) this.crumble(look, at, times, frame, share, null)
      return
    }
    const { el, tone } = turn
    // Somebody is writing in it. They see every letter, and nothing may get in the way of the next one.
    const typed = el.contains(document.activeElement) && document.activeElement!.matches('input, textarea')
    const atOnce = typed || tone.atOnce || (this.busy.get(el) ?? 0) > now
    for (const { el: piece } of is) this.stop(piece)
    this.pictures = this.pictures.filter((picture) => picture.of !== el)
    if (atOnce) {
      if (!typed) for (const look of was) this.shed(look, now, frame, share)
      this.busy.set(el, now + times.wait + times.shows)
      return
    }
    this.busy.set(el, at + times.wait + times.shows)

    // What is in both of them only goes to its new place. The others become each other.
    const [olds, news] = [[...was], [...is]]
    const pairs: Array<[Look[], Is[]]> = []
    const keep = (look: Look, piece: Is) => {
      olds.splice(olds.indexOf(look), 1)
      news.splice(news.indexOf(piece), 1)
      if (piece.look) this.glide(piece.el, look.box, piece.look.box, frame, times.slides, at - now)
    }
    if (olds.length === news.length) {
      for (const [i, look] of was.entries()) if (look.text === is[i]!.text) keep(look, is[i]!)
      for (const [i, look] of olds.entries()) pairs.push([[look], [news[i]!]])
    } else {
      for (const look of was) {
        const piece = news.find((one) => one.text === look.text)
        if (piece) keep(look, piece)
      }
      if (olds.length || news.length) pairs.push([olds, news])
    }
    const b: Ink = tone.dark ? 'red' : tone.changed ? 'orange' : 'paper'
    for (const [all, to] of pairs) {
      // Where nothing was written there is nothing to fall apart, and what is written now comes out of the air.
      const from = all.filter((look) => look.dots.length)
      const seen = to.flatMap(({ look }) => (look?.dots.length ? [look] : []))
      if (from.length && seen.length) this.morph(from, seen, b, at, times, frame, share, el)
      else if (from.length) for (const look of from) this.crumble(look, at, times, frame, share, el)
      else for (const look of seen) this.form(look, b, at, times, frame, share)
      for (const { el: piece, look } of to) {
        if (look) this.move(piece, ...shownBy(piece).map((one) => one.animate(hidden(one), { delay: at - now + times.wait, duration: times.shows, fill: 'backwards', easing: 'ease' })))
      }
    }
  }

  private move(of: Element, ...moves: Animation[]): void {
    this.moves.set(of, [...(this.moves.get(of) ?? []).filter((one) => one.playState !== 'finished'), ...moves])
  }
  private stop(of: Element): void {
    for (const move of this.moves.get(of) ?? []) move.cancel()
    this.moves.delete(of)
  }

  /** The same letters, from one place to another. */
  private glide(el: HTMLElement, from: DOMRect, to: DOMRect, { k }: Frame, lasts: number, wait = 0): void {
    const [x, y, size] = [(from.left - to.left) / k, (from.top - to.top) / k, from.height / Math.max(1, to.height)]
    if (Math.abs(x) + Math.abs(y) < 1 && Math.abs(size - 1) < 0.02) return
    const origin = { transformOrigin: 'left top' }
    this.move(el, el.animate([{ ...origin, transform: `translate(${x}px, ${y}px) scale(${size})` }, { ...origin, transform: 'none' }], { duration: lasts, delay: wait, easing: SMOOTH, fill: 'backwards' }))
  }

  /* ------------------------------------------------- what makes room, and what moves up -- */

  private frameOf(): Frame {
    const box = this.root!.getBoundingClientRect()
    return { left: box.left, top: box.top, k: box.width / Math.max(1, this.root!.offsetWidth) || 1 }
  }

  private placesNow(): Places {
    const places: Places = { parts: new Map(), items: new Map() }
    const screen = window.innerHeight
    for (const part of this.root!.querySelectorAll<HTMLElement>('[data-slides]')) {
      const id = part.dataset['slides']!
      const box = part.getBoundingClientRect()
      places.parts.set(id, box)
      // Nobody sees what is in those that are far away.
      if (box.bottom < -screen / 2 || box.top > screen * 1.5) continue
      for (const item of part.querySelectorAll<HTMLElement>('[data-item]')) {
        const own = item.getBoundingClientRect()
        if (own.width) places.items.set(item.dataset['item']!, { part: id, x: own.left - box.left, y: own.top - box.top, box: own })
      }
    }
    return places
  }

  /** What makes room and what moves up can be followed with the eyes. */
  private slide(before: Places, after: Places, times: Times, frame: Frame, now: number): void {
    const how = { duration: times.slides, easing: SMOOTH }
    const sees = ({ top, bottom }: DOMRect) => bottom > -80 && top < window.innerHeight + 80
    /** So much lower everything begins, because of those above it that are still as tall as they were. */
    let lower = 0
    for (const part of this.root!.querySelectorAll<HTMLElement>('[data-slides]')) {
      const id = part.dataset['slides']!
      const [old, is] = [before.parts.get(id), after.parts.get(id)!]
      if (!old) {
        if (sees(is)) part.animate([{ opacity: 0 }, { opacity: 1 }], { ...how, delay: times.slides / 4, fill: 'backwards' })
        continue
      }
      const by = old.top - is.top - lower
      if (Math.abs(by) > 1 && (sees(old) || sees(is))) part.animate([{ transform: `translateY(${by / frame.k}px)` }, { transform: 'none' }], how)
      const taller = old.height - is.height
      if (Math.abs(taller) > 1 && sees(new DOMRect(is.left, old.top, is.width, Math.max(old.height, is.height)))) {
        part.animate([{ height: `${old.height / frame.k}px`, overflow: 'clip' }, { height: `${is.height / frame.k}px`, overflow: 'clip' }], how)
        lower += taller
      }
    }
    for (const [id, box] of before.parts) {
      // Its card goes out while the others close up.
      if (!after.parts.has(id) && id.startsWith('card ') && sees(box)) this.pictures.push({ of: null, picture: card(box.width / frame.k, box.height / frame.k), ...local(box, frame), width: box.width / frame.k, height: box.height / frame.k, until: now, out: times.slides * 0.6 })
    }
    for (const el of this.root!.querySelectorAll<HTMLElement>('[data-item]')) {
      const id = el.dataset['item']!
      const [old, is] = [before.items.get(id), after.items.get(id)]
      if (!old || !is || old.part !== is.part || !sees(is.box)) continue
      const [x, y] = [old.x - is.x, old.y - is.y]
      if (Math.abs(x) + Math.abs(y) < 1) continue
      // Across the page and into another row nobody can follow it.
      const jumps = Math.abs(y) > 12 && Math.abs(x) > 12
      el.animate(jumps ? [{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1 }] : [{ transform: `translate(${x / frame.k}px, ${y / frame.k}px)` }, { transform: 'none' }], how)
    }
    if (this.pictures.length) this.start()
  }

  /* -------------------------------------------------------------- how warm it is -- */

  /** One after the other, as they are read, and a last breath of it goes up. */
  private coolDown(turns: Turn[]): void {
    const all = turns.flatMap((turn) => (turn.how === 'cools' && turn.el.isConnected ? [{ el: turn.el, glows: turn.glows, box: turn.el.getBoundingClientRect() }] : [])).filter(({ box }) => this.sees(box))
    all.sort((a, b) => (Math.abs(a.box.top - b.box.top) > 8 ? a.box.top - b.box.top : a.box.left - b.box.left))
    const share = Math.min(0.16, (most() * 0.2) / Math.max(1, all.length * 90))
    all.forEach(({ el, glows }, i) => {
      const late = (i / Math.max(1, all.length)) * COOLS_APART_MS
      for (const one of glows) one.animate([{ color: ACCENT, offset: 0 }], { duration: COOLS_MS, delay: late, fill: 'backwards', easing: 'ease' })
      const timer = setTimeout(() => {
        this.timers.delete(timer)
        if (!this.root || !el.isConnected) return
        const look = this.lookAt(el, false, false, share)
        if (look) this.rise(look, this.frameOf(), { high: 34, lasts: 1100 })
      }, late)
      this.timers.add(timer)
    })
  }

  /** Somebody wrote it where it stands. It does not have to come from anywhere, it only catches fire. */
  private catchFire(el: HTMLElement, frame: Frame): void {
    for (const one of inkedIn(el)) one.animate([{ color: 'var(--color-ink)', offset: 0 }], { duration: WARMS_MS, easing: 'ease' })
    const look = this.lookAt(el, true, false, 0.08)
    if (look) this.rise(look, frame, { high: 22, lasts: 1000 })
  }

  private stayWarm(): void {
    this.warmUntil = performance.now() + WARM_MS
    this.warming ??= setInterval(() => {
      const now = performance.now()
      if (now > this.warmUntil || !this.warm.size || !this.root) {
        clearInterval(this.warming)
        this.warming = undefined
        return
      }
      // Whoever scrolls or looks at something else does not miss it.
      if (this.peeking || scrolling() || document.hidden || reducedMotion()) return
      const all = [...this.warm.keys()]
      const frame = this.frameOf()
      for (let i = 0; i < Math.min(3, 1 + all.length / 6); i++) {
        const el = all[Math.floor(Math.random() * all.length)]!
        const box = el.getBoundingClientRect()
        if (!this.sees(box) || (this.busy.get(el) ?? 0) > now) continue
        const text = textOf(el)
        let known = this.warm.get(el)
        if (known?.text !== text) {
          known = { text, dots: this.lookAt(el, true, false, 0.3)?.dots ?? [] }
          this.warm.set(el, known)
        }
        const n = known.dots.length / 2
        if (!n) continue
        const dots = Array.from({ length: 3 }, () => Math.floor(Math.random() * n)).flatMap((at) => [known.dots[at * 2]!, known.dots[at * 2 + 1]!])
        this.rise({ dots, box }, frame)
      }
    }, WARM_EVERY_MS)
  }

  /* ----------------------------------------------------------- what the grains do -- */

  private get count(): number {
    return this.flights.reduce((sum, flight) => sum + flight.grains.length / EACH, 0)
  }

  private fly(n: number, now: number, inks: [Ink, Ink, Ink?], comes: boolean, grain: (i: number) => [x: number, y: number, tx: number, ty: number, late: number, lasts: number, sway: number]): void {
    if (n <= 0) return
    const grains = new Float32Array(n * EACH)
    let longest = 0
    for (let i = 0; i < n; i++) {
      const own = grain(i)
      longest = Math.max(longest, own[4] + own[5])
      grains.set([...own, Math.random() * 6.28, Math.random()], i * EACH)
    }
    this.flights.push({ from: now, until: now + longest, grains, a: inks[0], b: inks[1], c: inks[2] ?? inks[0], comes })
    this.start()
  }

  /** One thing that is written becomes another. */
  private morph(was: Look[], is: Look[], b: Ink, at: number, { lasts, sway, out }: Times, frame: Frame, share: number, of: Element): void {
    const [from, to] = [mixed(was.flatMap((look) => pointsOf(look, frame))), mixed(is.flatMap((look) => pointsOf(look, frame)))]
    for (const look of was) this.hold(look, at, out, frame, of)
    const n = Math.round(Math.max(from.length, to.length) * share)
    // The one on the left goes first, as it is read.
    const left = Math.min(...from.map(([x]) => x))
    const wide = Math.max(1, Math.max(...from.map(([x]) => x)) - left)
    this.fly(n, at, [was[0]!.ink, b], false, (i) => {
      const [[x, y], [tx, ty]] = [from[i % from.length]!, to[i % to.length]!]
      const late = ((x - left) / wide) * lasts * 0.13 + Math.random() * lasts * 0.11
      return [x, y, tx, ty, late, lasts * (0.72 + Math.random() * 0.28) - late * 0.4, sway * (0.4 + Math.random())]
    })
  }
  /** It falls apart, and a draught takes it. */
  private crumble(look: Look, at: number, { lasts, out }: Times, frame: Frame, share: number, of: Element | null): void {
    const points = pointsOf(look, frame)
    this.hold(look, at, out, frame, of)
    this.fly(Math.round(points.length * share), at, [look.ink, 'red'], false, (i) => {
      const [x, y] = points[i]!
      return [x, y, x + 16 * (0.3 + Math.random() * 1.4), y - 22 * (0.2 + Math.random() * 1.5), Math.random() * lasts * 0.27, lasts * 0.87 * (0.55 + Math.random() * 0.45), 9]
    })
  }
  /** Out of the air it comes together. */
  private form(look: Look, b: Ink, at: number, { lasts }: Times, frame: Frame, share: number): void {
    const points = pointsOf(look, frame)
    this.fly(Math.round(points.length * share), at, ['orange', b, 'red'], true, (i) => {
      const [tx, ty] = points[i]!
      return [tx + (Math.random() - 0.5) * 54, ty - 12 - Math.random() * 30, tx, ty, Math.random() * lasts * 0.18, lasts * 0.92 * (0.7 + Math.random() * 0.3), 12]
    })
  }
  /** What is there next is there already, and this was it. */
  private shed(look: Look, now: number, frame: Frame, share: number): void {
    const points = mixed(pointsOf(look, frame))
    this.fly(Math.round(points.length * 0.4 * share), now, [look.ink === 'night' ? 'red' : 'orange', 'red'], false, (i) => {
      const [x, y] = points[i]!
      return [x, y, x + (Math.random() - 0.5) * 12, y - 8 - Math.random() * 18, Math.random() * 90, 300 + Math.random() * 260, 5]
    })
  }
  /** A few of them come loose and go up, as from something that is still warm. */
  private rise(look: Pick<Look, 'dots' | 'box'>, frame: Frame, { high = 17, lasts = 1900 } = {}): void {
    const points = pointsOf(look, frame)
    if (this.count + points.length > most()) return
    this.fly(points.length, performance.now(), ['orange', 'red'], true, (i) => {
      const [x, y] = points[i]!
      return [x, y, x + (Math.random() - 0.5) * 9, y - high * (0.5 + Math.random()), Math.random() * 300, lasts * (0.6 + Math.random() * 0.6), 4]
    })
  }
  /** What the page has already forgotten is still to be seen until its turn. */
  private hold(look: Look, until: number, out: number, frame: Frame, of: Element | null): void {
    if (look.picture) this.pictures.push({ of, picture: look.picture, ...local(look.box, frame), width: look.box.width / frame.k, height: look.box.height / frame.k, until, out })
  }

  /* ------------------------------------------------------------------- the canvas -- */

  private sees(box: DOMRect): boolean {
    if (!box.width || !box.height) return false
    const room = this.within?.current?.getBoundingClientRect()
    return box.bottom > Math.max(room?.top ?? 0, 0) - 30 && box.top < Math.min(room?.bottom ?? Infinity, window.innerHeight) + 30
  }

  private start(): void {
    this.raf ||= requestAnimationFrame(this.frame)
  }

  private frame = (now: number): void => {
    const { canvas, ctx, root } = this
    this.raf = 0
    if (!canvas || !ctx || !root) return
    this.flights = this.flights.filter((flight) => now < flight.until)
    this.pictures = this.pictures.filter((picture) => now < picture.until + picture.out)
    if (!this.flights.length && !this.pictures.length) {
      // A canvas that shows nothing is not there, and costs nothing when the page is scrolled.
      canvas.width = canvas.height = 0
      canvas.style.display = 'none'
      this.marks = null
      return
    }
    const sharp = this.fit(canvas, root)
    if (this.marks) ctx.clearRect(...this.marks)
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
    const over = (x: number, y: number, width: number, height: number) => {
      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x + width)
      bottom = Math.max(bottom, y + height)
    }
    for (const { picture, x, y, width, height, until, out } of this.pictures) {
      ctx.globalAlpha = now < until ? 1 : 1 - (now - until) / out
      const place = [(x + BLEED) * sharp, (y - this.from) * sharp, width * sharp, height * sharp] as const
      ctx.drawImage(picture, ...place)
      over(...place)
    }
    // As fine as the screen can show it, and still to be seen.
    const size = sharp < 1.4 ? 1 : 1.5
    css ??= colours()
    for (const { from, grains, a, b, c, comes } of this.flights) {
      if (now < from) continue
      for (const second of [false, true]) {
        ctx.fillStyle = css[second ? b : a]
        for (let i = 0; i < grains.length; i += EACH) {
          const at = (now - from - grains[i + 4]!) / grains[i + 5]!
          if (at >= 1 || (at < 0 && comes)) continue
          const t = Math.max(0, at)
          const turn = grains[i + 7]!
          // Somewhere on the way it catches fire, each at its own moment.
          if (t >= 0.18 + (turn / 6.28) * 0.4 !== second) continue
          if (!second && c !== a) ctx.fillStyle = css[grains[i + 8]! < 0.3 ? c : a]
          const along = comes ? settle(t) : smooth(t)
          const swing = Math.sin(t * Math.PI) * grains[i + 6]!
          const x = grains[i]! + (grains[i + 2]! - grains[i]!) * along + Math.cos(turn + t * 2.4) * swing
          const y = grains[i + 1]! + (grains[i + 3]! - grains[i + 1]!) * along + Math.sin(turn + t * 2.4) * swing * 0.8 - swing * 0.35
          ctx.globalAlpha = Math.min(1, comes ? t / 0.22 : 1, (1 - t) / 0.24)
          const [px, py] = [Math.round((x + BLEED) * sharp), Math.round((y - this.from) * sharp)]
          ctx.fillRect(px, py, size, size)
          over(px, py, size, size)
        }
      }
    }
    this.marks = right > left ? [left - 2, top - 2, right - left + 4, bottom - top + 4] : null
    this.start()
  }

  /** Over what can be seen of the root, and a little more, so that it does not have to follow every pixel of a scroll. */
  private fit(canvas: HTMLCanvasElement, root: HTMLElement): number {
    const { top, k } = this.frameOf()
    const screen = window.innerHeight
    const [all, first, last] = [root.offsetHeight, -top / k, (screen - top) / k]
    const has = canvas.width > 0
    const height = canvas.offsetHeight
    if (!has || (first < this.from && this.from > -BLEED) || (last > this.from + height && this.from + height < all + BLEED)) {
      const from = Math.max(-BLEED, Math.floor(first - ROOM))
      const until = Math.min(all + BLEED, Math.ceil(last + ROOM))
      const sharp = Math.min(2, window.devicePixelRatio || 1) * Math.min(1, k)
      const size = [Math.round((root.offsetWidth + 2 * BLEED) * sharp), Math.max(1, Math.round((until - from) * sharp))] as const
      if (canvas.width !== size[0] || canvas.height !== size[1]) [canvas.width, canvas.height] = size
      else this.ctx!.clearRect(0, 0, ...size)
      Object.assign(canvas.style, { display: 'block', top: `${from}px`, height: `${until - from}px` })
      this.from = from
      this.marks = null
      this.sharp = sharp
    }
    return this.sharp
  }
  private sharp = 1

  /* ------------------------------------------------------------------ the letters -- */

  private lookAt(el: HTMLElement, words: boolean, toKeep: boolean, share: number = words ? SHARE.words : SHARE.one): Look | null {
    const box = el.getBoundingClientRect()
    if (!this.sees(box) || !pen()) return null
    const scale = box.width / Math.max(1, el.offsetWidth) || 1
    return { text: textOf(el), box, ...read(el, box, scale, words, share, toKeep) }
  }
}

interface Frame {
  left: number
  top: number
  /** How much smaller it is shown than it is. */
  k: number
}
/** Something that is written now, and how that looks. Without a look nobody sees it. */
interface Is {
  el: HTMLElement
  text: string
  look: Look | null
}

/** So far outside of the root it can be drawn, and so far outside of the screen it is. */
const BLEED = 20
const ROOM = 160

const local = (box: DOMRect, { left, top, k }: Frame) => ({ x: (box.left - left) / k, y: (box.top - top) / k })
function pointsOf({ dots, box }: Pick<Look, 'dots' | 'box'>, frame: Frame): Array<[number, number]> {
  const { x, y } = local(box, frame)
  const out: Array<[number, number]> = []
  for (let i = 0; i < dots.length; i += 2) out.push([x + dots[i]!, y + dots[i + 1]!])
  return out
}

/** The parts of it that can change by themselves, as the chords of a bar. */
function piecesOf(el: HTMLElement): HTMLElement[] {
  const pieces = [...el.querySelectorAll<HTMLElement>('[data-piece]')]
  return pieces.length ? pieces : el.hasAttribute('data-pieces') ? [] : [el]
}
const textOf = (el: HTMLElement) => el.dataset['piece'] ?? inkedIn(el).map((one) => (isField(one) ? one.value : one.textContent)).join(' ')
/** What is in a field is not in the page's own text. */
const isField = (el: HTMLElement): el is HTMLInputElement => el.matches('textarea, input, select')
const textsOf = (el: HTMLElement) => piecesOf(el).map(textOf)
/** Something that stands in it and is not a part of it, as the chords over the words. */
const isApart = (el: HTMLElement, of: HTMLElement) => {
  const apart = el.closest('[data-apart]')
  return apart !== null && apart !== of && of.contains(apart)
}
/** What has to be hidden for its text not to be seen. What is typed in has a copy that holds its place, and that is never seen. */
function shownBy(el: HTMLElement): HTMLElement[] {
  const fields = [...el.querySelectorAll<HTMLElement>('textarea, input, select')]
  if (fields.length) return fields
  return el.querySelector('[data-apart]') ? inkedIn(el) : [el]
}
/** Where it begins when it comes up. Of a field only the letters do: what they stand on stays there. */
const hidden = (el: HTMLElement): Keyframe[] => (isField(el) ? [{ color: 'transparent', offset: 0 }] : [{ opacity: 0 }, { opacity: 1 }])
/** Everything in it that has letters, and so a colour. */
function inkedIn(el: HTMLElement): HTMLElement[] {
  const all = new Set<HTMLElement>(el.querySelectorAll<HTMLElement>('textarea, input, select'))
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  while (walk.nextNode()) {
    const node = walk.currentNode as Text
    const parent = node.parentElement!
    if (node.data.trim() && !parent.closest('option') && !isApart(parent, el)) all.add(parent)
  }
  return [...all]
}

let pad: CanvasRenderingContext2D | null | undefined
function pen(): CanvasRenderingContext2D | null {
  if (pad === undefined) pad = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  return pad
}

type Letters = Pick<Look, 'dots' | 'picture' | 'ink'>
/** How much finer than the page letters are written to be read. */
const FINE = 2
/** Room around the letters: some reach out of their line. */
const AROUND = 4

/** A chart has the same few chords over and over, and a look back has all of them again. Their colour makes no other dots. */
const known = new Map<string, number[]>()
const KNOWN = 240
/** The page has its own letters now, and they look different from those that were there instead. */
if (typeof document !== 'undefined') document.fonts?.addEventListener?.('loadingdone', () => known.clear())

/** Which dots something that is written is made of, and if it has to stay for a moment, a picture of it. */
function read(el: HTMLElement, own: DOMRect, scale: number, words: boolean, share: number, toKeep: boolean): Letters {
  const [width, height] = [own.width / scale, own.height / scale]
  const { color, fontSize } = getComputedStyle(el.firstElementChild ?? el)
  // What is typed is not in the page's own text, and long texts are never the same.
  const key = !words && el.hasAttribute('data-piece') ? [el.innerHTML, fontSize, Math.round(width), Math.round(height), share].join() : ''
  const had = known.get(key)
  const c = pen()!
  let ink = inkOf(color)
  if (!had || toKeep) {
    c.canvas.width = Math.ceil(width + 2 * AROUND) * FINE
    c.canvas.height = Math.ceil(height + 2 * AROUND) * FINE
    ink = write(c, el, own, scale) ?? ink
  }
  const dots = had ?? dotsOf(c, words, share)
  if (key && !had) {
    known.set(key, dots)
    if (known.size > KNOWN) known.delete(known.keys().next().value!)
  }
  if (!toKeep) return { dots, picture: null, ink }
  // Exactly as large as what it is of: the letters that reach out of it are not missed for a moment.
  const picture = document.createElement('canvas')
  picture.width = Math.max(1, Math.round(width * FINE))
  picture.height = Math.max(1, Math.round(height * FINE))
  picture.getContext('2d')?.drawImage(c.canvas, -AROUND * FINE, -AROUND * FINE)
  return { dots, picture, ink }
}

function dotsOf(c: CanvasRenderingContext2D, words: boolean, share: number): number[] {
  const { width, height } = c.canvas
  const { data } = c.getImageData(0, 0, width, height)
  const dots: number[] = []
  // Every other dot, like on a chessboard. Of words every fourth: there are more of them than anybody can follow.
  const step = words ? 2 : 1
  for (let y = 0; y < height; y += step) {
    for (let x = (y / step) % 2; x < width; x += 2) {
      if (data[(y * width + x) * 4 + 3]! > 110 && Math.random() < share * step) dots.push(x / FINE - AROUND, y / FINE - AROUND)
    }
  }
  return dots
}

/** Writes the same letters in the same place on a canvas, and says in which ink. */
function write(c: CanvasRenderingContext2D, el: HTMLElement, own: DOMRect, scale: number): Ink | null {
  c.textBaseline = 'alphabetic'
  let ink: Ink | null = null
  const put = (text: string, x: number, y: number, style: CSSStyleDeclaration, middle = false) => {
    c.font = `${style.fontWeight} ${Number.parseFloat(style.fontSize) * FINE}px ${style.fontFamily}`
    c.fillStyle = style.color
    ink = inkOf(style.color)
    const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = c.measureText('M')
    c.fillText(text, (x + AROUND) * FINE, (y + AROUND) * FINE + (middle ? (up - down) / 2 : up))
  }
  const spaced = 'letterSpacing' in c

  for (const field of el.matches('input, select') ? [el] : el.querySelectorAll<HTMLElement>('input, select')) {
    const style = getComputedStyle(field)
    const box = field.getBoundingClientRect()
    const text = field instanceof HTMLSelectElement ? (field.selectedOptions[0]?.text ?? '') : (field as HTMLInputElement).value
    if (spaced) c.letterSpacing = gap(style)
    put(text, (box.left - own.left) / scale + Number.parseFloat(style.paddingLeft), (box.top + box.height / 2 - own.top) / scale, style, true)
  }
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  while (walk.nextNode()) {
    const node = walk.currentNode as Text
    const parent = node.parentElement!
    if (!node.data.trim() || parent.closest('textarea, option') || isApart(parent, el)) continue
    const style = getComputedStyle(parent)
    if (spaced) c.letterSpacing = gap(style)
    const some = (from: number, to: number, line: DOMRect) => put(node.data.slice(from, to), (line.left - own.left) / scale, (line.top - own.top) / scale, style)
    range.selectNodeContents(node)
    const rects = range.getClientRects()
    // All of it in one line, which is most of what there is.
    if (spaced && rects.length === 1) {
      some(0, node.data.length, rects[0]!)
      continue
    }
    let start = 0
    let line: DOMRect | null = null
    for (let i = 0; i < node.data.length; i++) {
      range.setStart(node, i)
      range.setEnd(node, i + 1)
      const box = range.getClientRects()[0]
      if (!box) continue
      // Where the browser cannot space letters on a canvas, each of them is put in its place.
      if (!spaced) some(i, i + 1, box)
      else if (!line) line = box
      else if (Math.abs(box.top - line.top) > 3) {
        some(start, i, line)
        ;[start, line] = [i, box]
      }
    }
    if (spaced && line) some(start, node.data.length, line)
  }
  return ink
}

const gap = ({ letterSpacing }: CSSStyleDeclaration) => (letterSpacing === 'normal' ? '0px' : `${Number.parseFloat(letterSpacing) * FINE}px`)

/** The ink that comes closest. */
function inkOf(colour: string): Ink {
  const [r = 255, g = 255, b = 255] = (colour.match(/[\d.]+/g) ?? []).map(Number)
  // `color(srgb 1 0.5 0.1)`, as some browsers say it.
  const most = colour.startsWith('color') ? 1 : 255
  if (r + g + b < most * 0.6) return 'night'
  return r > most * 0.85 && b < most * 0.35 ? 'orange' : 'paper'
}

/** A card, as it was, to go out. */
function card(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  ;[canvas.width, canvas.height] = [Math.max(1, Math.round(width)), Math.max(1, Math.round(height))]
  const c = canvas.getContext('2d')
  if (!c) return canvas
  c.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--sc-card') || '#10121c'
  c.beginPath()
  c.roundRect(0, 0, canvas.width, canvas.height, 22)
  c.fill()
  return canvas
}

function mixed<T>(list: T[]): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

/**
 * A tile of grains, for lines that stay. It is made once, and the browser moves
 * it for nothing. The page gets its address and not the picture itself, which
 * would be read again for every line.
 */
const TILE = 96
let made = false
export function grainTile(): void {
  if (made) return
  made = true
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = TILE * 2
  const c = canvas.getContext('2d')
  if (!c) return
  c.fillStyle = `rgb(${rgb('orange').join()})`
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      if (Math.random() > 0.45) continue
      c.globalAlpha = 0.55 + Math.random() * 0.45
      c.fillRect(x, y, 1.5, 1.5)
    }
  }
  canvas.toBlob((tile) => tile && document.documentElement.style.setProperty('--sc-grains', `url(${URL.createObjectURL(tile)})`))
}
