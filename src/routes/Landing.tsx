import { ArrowRight } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Link } from 'react-router-dom'
import { PageAir, TopBar } from '@/app/Shell'
import { Figures, type Figure } from '@/design/dust/Figures'
import { Button, SectionHead, cx } from '@/design/primitives'
import { useAccount } from '@/features/account/account'
import { lastSetlist } from '@/features/setlist/last'
import { itemAtLine } from '@/lib/reading'

const FEATURES: Array<{ figure: Figure; title: string; body: string }> = [
  {
    figure: 'setlist',
    title: 'Your setlist, not just the setlist',
    body: 'Say who you are once. Your songs get marked, the ones you sit out fade back, and every song opens in the view your instrument needs.',
  },
  {
    figure: 'lyrics',
    title: 'Singers get the words',
    body: 'Lyrics at whatever size reaches your eyes from the stand, with section headings so you can find the second chorus at a glance.',
  },
  {
    figure: 'chart',
    title: 'Players get the chart',
    body: 'Bar-by-bar chords with repeats, cues, and the transitions into and out of every song in the running order.',
  },
  {
    figure: 'dial',
    title: 'Your key, your tempo',
    body: 'Transpose to suit the voice on the night. Every chord respells itself properly — up a semitone from A gives B♭, not A♯.',
  },
  {
    figure: 'pulse',
    title: 'Click and a backing band',
    body: 'A count-in and a rock-solid click, plus keys, bass and drums built from the chart when you want something to rehearse against.',
  },
  {
    figure: 'offline',
    title: 'Fine when the wifi is not',
    body: 'Everything is saved to your phone the first time you open it. Venue internet gets no say in whether you can read your own setlist.',
  },
]

export function Landing() {
  const { status } = useAccount()
  const last = lastSetlist()

  return (
    <>
      <TopBar />
      <PageAir tall density={0.5} spread={1} blob={[0.6, 0.8, 0.95, 0.24]} wideBlob={[0.98, 0.56, 0.46, 0.66]} />

      <section className="sc-appear mx-auto flex min-h-[calc(100dvh-56px)] max-w-[900px] flex-col px-5 pt-8 pb-10 sm:pt-14">
        <h1 className="sc-display m-0 mt-4 max-w-[12ch] text-[clamp(52px,12vw,112px)]">Everything the band needs, on the stand.</h1>

        <p className="mt-6 max-w-[46ch] text-[17.5px] leading-relaxed text-ink-2">
          One place for your songs, your band and your shows. Tap a song and you get exactly your view of it: words if you
          sing, the chart if you play, and the key, tempo and cues either way.
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-4">
          <Link to={status === 'in' ? '/welcome' : '/account'}>
            <Button variant="solid" size="lg" className="!h-13 !px-7 !text-[16.5px]">
              {status === 'in' ? 'Make your profile' : 'Sign in'} <ArrowRight size={17} strokeWidth={2.25} />
            </Button>
          </Link>
          {last && (
            <Link to={last} className="sc-tight text-[15.5px] font-medium text-ink-2 underline decoration-ink/25 underline-offset-4 transition-colors duration-150 hover:text-ink">
              Back to your last setlist
            </Link>
          )}
        </div>
        <p className="m-0 mt-5 max-w-[44ch] text-[14.5px] leading-snug text-ink-3">Invite only. Somebody in your band can let you in, or anybody else who is here.</p>
      </section>

      <Features />

      <section className="mx-auto max-w-[900px] px-5 pt-20 pb-28 sm:pt-28">
        <h2 className="sc-display m-0 max-w-[14ch] text-[clamp(38px,7.5vw,68px)]">Got an invite? Bring your instrument.</h2>
        <Link to={status === 'in' ? '/welcome' : '/account'} className="mt-8 inline-block">
          <Button variant="solid" size="lg" className="!h-13 !px-7 !text-[16.5px]">
            {status === 'in' ? 'Make your profile' : 'Sign in'}
          </Button>
        </Link>
      </section>
    </>
  )
}

/**
 * Six features, one cloud. The words scroll; the dust stays put and becomes a
 * picture of whichever one you have reached, or are pointing at.
 */
function Features() {
  const [reached, setReached] = useState(0)
  const [hovered, setHovered] = useState<number | null>(null)
  const at = hovered ?? reached
  const list = useRef<HTMLOListElement>(null)
  const picture = useRef<HTMLDivElement>(null)
  const mouse = useRef({ x: -1, y: -1 })

  useEffect(() => {
    const update = () => {
      if (!list.current || !picture.current) return
      const items = [...list.current.children].map((item) => item.getBoundingClientRect())
      const cloud = picture.current.getBoundingClientRect()
      // On a phone the cloud is pinned above the words, so the middle that
      // counts is the middle of what is left underneath it.
      const stacked = cloud.left < items[0]!.right && cloud.right > items[0]!.left
      const line = ((stacked ? Math.max(0, cloud.bottom) : 0) + innerHeight) / 2
      const middles = items.map((box) => box.top + box.height / 2)
      setReached((current) => itemAtLine(middles, line, current))
    }
    const onScroll = () => {
      setHovered(null)
      update()
    }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', update)
    }
  }, [])

  // Items sliding under a resting mouse also raise pointer events. Only a
  // mouse that has really moved is pointing at something.
  const onPoint = (event: PointerEvent, i: number) => {
    const { clientX: x, clientY: y, pointerType } = event
    const moved = x !== mouse.current.x || y !== mouse.current.y
    mouse.current = { x, y }
    if (moved && pointerType === 'mouse') setHovered(i)
  }

  return (
    <section className="mx-auto max-w-[900px] px-5 pt-10">
      <SectionHead title="Built for the gig" className="!mb-0">
        For the twenty minutes before a show and the two hours during it.
      </SectionHead>

      {/* Side by side, an item is as tall as the picture and nothing pads the
          list's end, so the picture is let go level with the last item and
          leaves with it. Space below belongs out here, in the margin. */}
      <div className="gap-14 sm:mb-[12vh] sm:grid sm:grid-cols-[1fr_400px]">
        <div
          ref={picture}
          className="sticky top-12 z-10 -mx-5 bg-linear-to-b from-bg from-85% to-transparent pt-2 pb-8 sm:top-[22vh] sm:order-2 sm:mx-0 sm:mt-[8vh] sm:self-start sm:bg-none sm:py-0"
        >
          <Figures figure={FEATURES[at]!.figure} className="h-[230px] w-full sm:h-[320px]" />
        </div>

        <ol ref={list} className="m-0 list-none p-0 pb-[12vh] sm:pt-[8vh] sm:pb-0">
          {FEATURES.map((feature, i) => (
            <li
              key={feature.title}
              data-at={i}
              data-active={i === at}
              onPointerMove={(event) => onPoint(event, i)}
              onPointerLeave={() => setHovered(null)}
              className={cx(
                'flex min-h-[230px] flex-col justify-center transition-colors duration-500 sm:min-h-[320px]',
                i === at ? 'text-ink' : 'text-ink-3',
              )}
            >
              <h3 className="m-0 text-[clamp(28px,4.4vw,38px)] leading-[1.05]">{feature.title}</h3>
              <p className="m-0 mt-3 max-w-[40ch] text-[16px] leading-relaxed">{feature.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
