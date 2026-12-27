import { ArrowRight } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Link } from 'react-router-dom'
import { useContent } from '@/content'
import { Page, TopBar } from '@/app/Shell'
import { Aura } from '@/design/dust/Aura'
import { Figures, type Figure } from '@/design/dust/Figures'
import { Button, Chip, SectionHead, cx } from '@/design/primitives'
import { itemAtLine } from '@/lib/reading'
import { ShowRiver } from '@/features/setlist/ShowRiver'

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
  const { band, concerts, songs } = useContent()
  const songCount = Object.keys(songs).length
  const next = concerts[0]

  return (
    <>
      <TopBar />

      {/* Pulled up under the top bar, so the cloud has no top edge either. */}
      <section className="relative -mt-14 overflow-hidden pt-14 pb-[250px] sm:pb-[170px]">
        <Aura
          spread={1}
          blob={[0.55, 0.84, 0.95, 0.22]}
          wideBlob={[0.98, 0.6, 0.44, 0.7]}
          className="absolute inset-0 size-full"
        />

        <div className="relative mx-auto max-w-[900px] px-5 pt-8 sm:pt-14">
          <div className="sc-label flex items-center justify-between gap-4 !text-ink">
            <span>Live performance companion</span>
            <span className="hidden sm:block">{songCount} songs loaded</span>
          </div>

          <h1 className="sc-display m-0 mt-6 max-w-[12ch] text-[clamp(52px,12vw,112px)]">
            Everything the band needs, on the stand.
          </h1>

          <p className="mt-6 max-w-[46ch] text-[17.5px] leading-relaxed text-ink-2">
            One link the whole band opens at soundcheck. Tap a song and you get exactly your view
            of it — words if you sing, the chart if you play, and the key, tempo and cues either
            way.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link to="/bands">
              <Button variant="solid" size="lg">
                Browse bands <ArrowRight size={16} strokeWidth={2.25} />
              </Button>
            </Link>
            {next && (
              <Link to={`/bands/${band.slug}/${next.slug}`}>
                <Button size="lg">Open {next.title}</Button>
              </Link>
            )}
          </div>
        </div>
      </section>

      <Features />

      <Page className="pt-16 pb-16">
        <SectionHead title="Bands">Pick a band to see its shows.</SectionHead>

        <Link
          to={`/bands/${band.slug}`}
          className="sc-card sc-card-hover group relative flex items-center gap-4 overflow-hidden p-6 pb-28"
        >
          {next && (
            <ShowRiver concert={next} className="absolute inset-x-0 bottom-2 h-28 w-full" />
          )}
          <div className="relative min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="m-0 text-[26px] leading-tight">{band.name}</h3>
              <Chip>{band.members.length} members</Chip>
            </div>
            <p className="m-0 mt-0.5 text-[14px] text-ink-2">
              {songCount} songs · {concerts.length} concert{concerts.length === 1 ? '' : 's'}
            </p>
          </div>
          <ArrowRight
            size={18}
            strokeWidth={2}
            className="shrink-0 text-ink-3 transition-transform duration-200 ease-[var(--ease-smooth)] group-hover:translate-x-0.5"
          />
        </Link>
      </Page>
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
