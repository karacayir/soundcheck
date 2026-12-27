import { ArrowRight } from 'lucide-react'
import { Fragment } from 'react'
import { Link } from 'react-router-dom'
import { band, concerts, songs } from '@/content'
import { Page, Swatch, TopBar } from '@/app/Shell'
import { Grain, GrainSeam } from '@/design/Grain'
import type { GrainInk } from '@/design/grain'
import { Button, Chip, Num, SectionHead, cx } from '@/design/primitives'
import { useEffectiveTheme } from '@/features/session/prefs'

const FEATURES = [
  {
    title: 'Your setlist, not just the setlist',
    body: 'Say who you are once. Your songs get marked, the ones you sit out fade back, and every song opens in the view your instrument needs.',
  },
  {
    title: 'Singers get the words',
    body: 'Lyrics at whatever size reaches your eyes from the stand, with section headings so you can find the second chorus at a glance.',
  },
  {
    title: 'Players get the chart',
    body: 'Bar-by-bar chords with repeats, cues, and the transitions into and out of every song in the running order.',
  },
  {
    title: 'Your key, your tempo',
    body: 'Transpose to suit the voice on the night. Every chord respells itself properly — up a semitone from A gives B♭, not A♯.',
  },
  {
    title: 'Click and a backing band',
    body: 'A count-in and a rock-solid click, plus keys, bass and drums built from the chart when you want something to rehearse against.',
  },
  {
    title: 'Fine when the wifi is not',
    body: 'Everything is saved to your phone the first time you open it. Venue internet gets no say in whether you can read your own setlist.',
  },
]

/**
 * One ink per feature, running from the bare page to its opposite.
 * The last ink holds two, so the stack ends on a solid block.
 */
const RUN: Record<'light' | 'dark', GrainInk[]> = {
  light: ['clear', 'orange', 'red', 'blue', 'night', 'night'],
  dark: ['clear', 'blue', 'red', 'orange', 'paper', 'paper'],
}

/** Cream on red falls short of AA at body size, so red takes dark text. */
const BAND: Record<GrainInk, string> = {
  clear: '',
  paper: 'bg-paper text-night',
  orange: 'bg-orange text-night',
  red: 'bg-red text-night',
  blue: 'bg-blue text-paper',
  night: 'bg-night text-paper',
}

export function Landing() {
  const songCount = Object.keys(songs).length
  const next = concerts[0]

  return (
    <>
      <TopBar />

      <section className="relative overflow-hidden pb-[300px] sm:pb-[340px]">
        <Grain className="absolute inset-x-0 bottom-0 h-[300px] w-full sm:h-[440px]" />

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

      <Page className="!pb-0">
        <SectionHead title="Built for the gig" className="pt-14">
          For the twenty minutes before a show and the two hours during it.
        </SectionHead>
      </Page>

      <Features />

      <Page className="pt-16 pb-16">
        <SectionHead title="Bands">Pick a band to see its shows.</SectionHead>

        <Link
          to={`/bands/${band.slug}`}
          className="sc-card sc-card-hover group flex items-center gap-4 p-5"
        >
          <Swatch />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="m-0 text-[22px] leading-tight">{band.name}</h3>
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

/** The features as a stack of ink bands, each scattering into the next. */
function Features() {
  const run = RUN[useEffectiveTheme()]

  return (
    <div>
      {FEATURES.map((feature, i) => {
        const ink = run[i]!
        const above = run[i - 1]
        const seam = above !== undefined && above !== ink
        return (
          <Fragment key={feature.title}>
            {/* Outside the band, so a seam that starts clear shows the page. */}
            {seam && <GrainSeam from={above} to={ink} className="h-20 w-full" />}
            <section className={cx(BAND[ink], i === FEATURES.length - 1 && 'pb-10')}>
              <div
                className={cx(
                  'mx-auto grid max-w-[900px] gap-x-6 gap-y-2 px-5 pb-6 sm:grid-cols-[3rem_1fr_1fr]',
                  seam ? 'pt-2' : 'pt-6',
                )}
              >
                <Num className="text-[13px] font-medium sm:pt-1.5">
                  {String(i + 1).padStart(2, '0')}
                </Num>
                <h3 className="m-0 text-[26px] leading-[1.1]">{feature.title}</h3>
                <p className="m-0 text-[15.5px] leading-relaxed sm:pt-0.5">{feature.body}</p>
              </div>
            </section>
          </Fragment>
        )
      })}
    </div>
  )
}
