import { readable } from '@/design/dust/Atmosphere'
import { ease, passing, useCalm, useScroll } from './scroll'
import { Arrive } from './Arrive'

const KNOWN =
  'Every band knows this week. On Tuesday somebody names a song. The chords are in a screenshot, the words are in the group chat, and the right key is in somebody’s head. On Saturday you play it.'.split(' ')

/** Lights up word by word as it is read, the way words do on the song page. */
export function Opening() {
  const calm = useCalm()
  const ref = useScroll<HTMLParagraphElement>(passing, (at) => {
    const lit = calm ? KNOWN.length : ease(at, 0.14, 0.62) * (KNOWN.length + 6)
    const words = ref.current?.children ?? []
    for (let i = 0; i < words.length; i++) {
      // A few at a time, so that the light has a soft edge.
      const light = (0.16 + 0.84 * Math.min(1, Math.max(0, (lit - i) / 6))).toFixed(2)
      // Most of them are as they were, and the browser has nothing to do for those.
      const { style } = words[i] as HTMLElement
      if (style.opacity !== String(Number(light))) style.opacity = light
    }
  })
  return (
    <div className="mx-auto max-w-[1080px] px-5 pt-(--sc-apart)">
      <div ref={readable} className="w-fit">
        <p ref={ref} className="sc-tight m-0 max-w-[24ch] text-[clamp(31px,5.3vw,60px)] leading-[1.14] font-medium tracking-[-0.035em]">
          {KNOWN.map((word, i) => (
            <span key={i}>{word} </span>
          ))}
        </p>
        <Arrive className="mt-10 sm:mt-14">
          <p className="sc-tight m-0 text-[19px] font-medium text-accent sm:text-[23px]">Here is the same week with Soundcheck.</p>
        </Arrive>
      </div>
    </div>
  )
}
