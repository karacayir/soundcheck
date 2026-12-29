/** Draws the card named in the address with the app's own dust. Opened by make.ts. */
import content from 'virtual:soundcheck-content'
import { dust, type Mode, type Uniforms } from '@/design/dust/gl'
import { riverSamples, tempoHeat } from '@/design/dust/heat'
import { CARDS, type Card } from '../../worker/preview.ts'

/** Pixels to a grain. Coarser than in the app: a phone shows the picture at a third of its size. */
const CELL = 2

interface Drawing {
  mode: Mode
  uniforms: Uniforms
  river?: Uint8Array
  /** Where the dust starts, from the top. Everywhere, if not given. */
  top?: string
  /** Where the words go. */
  words: Partial<CSSStyleDeclaration>
}

const NO_POINTER = [0, 0, 0]

/** The first show's running order, which makes a better river than anything made up. */
const setlist = content.concerts[0]!.setlist
const tempos = setlist.map((entry, i) => ({
  from: i,
  to: i + 1,
  heat: entry.kind === 'song' ? tempoHeat(content.songs[entry.song]!.tempo) : null,
  presence: 1,
}))

const DRAWINGS: Record<Card, Drawing> = {
  site: {
    mode: 'aura',
    uniforms: { uTime: 20, uHeat: 0.5, uSpread: 1.1, uDensity: 1, uBlob: [0.86, 0.42, 0.62, 0.95], uPointer: NO_POINTER },
    words: { bottom: '60px', width: '900px' },
  },
  invite: {
    mode: 'aura',
    uniforms: { uTime: 64, uHeat: 0.72, uSpread: 1, uDensity: 1, uBlob: [0.72, 0.3, 0.62, 0.78], uPointer: NO_POINTER },
    words: { bottom: '56px', fontSize: '196px', whiteSpace: 'nowrap', left: '54px' },
  },
  show: {
    mode: 'river',
    uniforms: { uTime: 12, uVertical: 0, uMiddle: 0.5, uDensity: 1 },
    river: riverSamples(tempos, tempos.length),
    top: '352px',
    words: { top: '150px', width: '900px' },
  },
  song: {
    mode: 'beat',
    uniforms: {
      uTime: 9, uHeat: 0.45, uSpread: 1.2, uDensity: 1, uProgress: 1,
      uBeatAt: [0.14, 0.38, 0.62, 0.88], uBeatForce: [0.25, 0.45, 0.7, 1],
    },
    top: '290px',
    words: { top: '150px', width: '1000px' },
  },
}

const card = new URLSearchParams(location.search).get('card') as Card
const { mode, uniforms, river, top = '0px', words } = DRAWINGS[card]

const headline = document.querySelector('h1')!
headline.textContent = CARDS[card]
Object.assign(headline.style, words)

const canvas = document.querySelector('canvas')!
canvas.style.top = top
canvas.style.height = `calc(100% - ${top})`
canvas.width = Math.round(canvas.clientWidth / CELL)
canvas.height = Math.round(canvas.clientHeight / CELL)
dust().draw(canvas.getContext('2d')!, mode, uniforms, river)

void document.fonts.ready.then(() => document.body.setAttribute('data-ready', ''))
