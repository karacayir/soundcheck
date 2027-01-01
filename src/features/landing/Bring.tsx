import { readable } from '@/design/dust/Atmosphere'
import { useMemo, useRef, useState } from 'react'
import { scoreOf } from '@/features/music/score'
import { ChordsSection } from '@/features/score/ChordsSection'
import { shortLabel } from '@/features/score/SongMap'
import { docFromSong, sectionsFromWords, songFromDoc } from '@/features/song/doc'
import { Arrive } from './Arrive'
import { Fit, UNTOUCHED } from './Device'
import { arriving, ease, useCalm, useScroll } from './scroll'
import { BEATS, SCORE, SONG } from './story'
import { Waveform } from './Waveform'

const PASTED = `Verse 1
Dm7               Bbmaj7
Window open, end of May
F                 C
Somebody's learning how to play
Dm7               Bbmaj7
Same four bars, the same mistake
Gm7               A7
I put the kettle on and wait`

/** More than this is a mistake, and every letter is read again with every key. */
const LONGEST = 4000

const BLANK = { ...docFromSong(SONG), sections: [], timing: {}, lyrics: '' }

/** What the app makes of a text, with the same code. Nothing is sent anywhere. */
const chartOf = (text: string) => scoreOf(songFromDoc(sectionsFromWords({ ...BLANK, lyrics: text }), SONG))

/** Two more ways in, for what no shop sells. */
export function Bring() {
  return (
    <div className="mx-auto max-w-[1080px] px-5 pt-[calc(var(--sc-apart)*0.8)]">
      <Arrive>
        <h3 ref={readable} className="sc-tight m-0 w-fit max-w-[24ch] text-balance text-[clamp(27px,4.2vw,44px)] leading-[1.06] font-medium tracking-[-0.035em]">Wrote it yourselves? Bring what you have.</h3>
      </Arrive>
      <div className="mt-8 grid gap-4 sm:mt-10 lg:grid-cols-[1.9fr_1fr]">
        <Arrive>
          <Paste />
        </Arrive>
        <Arrive after={1}>
          <Listen />
        </Arrive>
      </div>
    </div>
  )
}

const CARD = 'flex h-full flex-col rounded-2xl bg-card p-6 sm:p-8'
const TITLE = 'm-0 text-[21px] leading-snug sm:text-[23px]'
const BODY = 'm-0 mt-1.5 text-[15.5px] leading-relaxed text-pretty text-ink-2'

function Paste() {
  const [text, setText] = useState(PASTED)
  const score = useMemo(() => chartOf(text), [text])
  return (
    <div className={CARD}>
      <h4 className={TITLE}>Paste it</h4>
      <p className={BODY}>However you wrote it down, it comes out as a chart. Try it: this one is yours to change.</p>
      <div className="mt-6 grid min-h-0 flex-1 gap-3 sm:grid-cols-[1fr_1.12fr]">
        {/* A phone zooms into any field with small letters. These are large, and made smaller as a whole. */}
        <div className="relative h-[214px] overflow-hidden rounded-lg bg-sunk sm:h-[240px]">
          <textarea
            aria-label="Words and chords"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            maxLength={LONGEST}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="sc-scroll-x absolute inset-0 h-[133.4%] w-[133.4%] origin-top-left scale-75 resize-none overflow-auto rounded-[inherit] bg-transparent p-5 font-mono text-[16px] leading-[1.6] tracking-[-0.02em] whitespace-pre text-ink-2 outline-none transition-colors duration-200 focus:text-ink focus-visible:outline-2 focus-visible:outline-offset-[-3px]"
          />
        </div>
        <Fit across={400} className="h-[250px] rounded-lg [--sc-card:var(--sc-night)] sm:h-[240px] [mask-image:linear-gradient(to_bottom,#000_82%,transparent)]">
          <div data-made className="flex flex-col gap-2">
            {score.sections.map((section) => (
              <ChordsSection key={section.id} section={section} perBar={score.perBar} words now={null} line={null} picked={null} marked={null} actions={UNTOUCHED} />
            ))}
          </div>
        </Fit>
      </div>
    </div>
  )
}

function Listen() {
  const calm = useCalm()
  const heard = useRef<HTMLDivElement>(null)
  const names = useRef<HTMLDivElement>(null)
  const ref = useScroll<HTMLDivElement>(arriving, (at) => {
    const until = calm ? 1 : ease(at, 0.35, 1)
    if (heard.current) heard.current.style.clipPath = `inset(0 ${(1 - until) * 100}% 0 0)`
    ;[...(names.current?.children ?? [])].forEach((el, i) => {
      const section = SCORE.sections[i]!
      ;(el as HTMLElement).style.opacity = String(0.15 + 0.85 * ease(until, section.from / BEATS, (section.from + 12) / BEATS))
    })
  })
  return (
    <div ref={ref} className={CARD}>
      <h4 className={TITLE}>Or record it</h4>
      <p className={BODY}>Upload the demo from rehearsal. It listens, and writes down the parts, the tempo and the chords.</p>
      <div className="mt-auto pt-10" aria-hidden>
        <div className="relative h-[120px]">
          <Waveform className="absolute inset-0 size-full" />
          <div ref={heard} className="absolute inset-0">
            <Waveform lit className="size-full" />
          </div>
        </div>
        <div ref={names} className="mt-3 flex gap-[3px]">
          {SCORE.sections.map((section) => (
            <span key={section.id} style={{ flexGrow: section.beats, flexBasis: 0 }} className="sc-num min-w-0 overflow-hidden rounded-[5px] bg-sunk text-center text-[10.5px] leading-6 font-medium text-ink-2">
              {shortLabel(section.label)}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}
