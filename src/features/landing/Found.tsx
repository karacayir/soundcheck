import { Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { cx } from '@/design/primitives'
import { EventPoster } from '@/features/band/EventPoster'
import { Floor, ROWS } from '@/features/band/Stage'
import { instrumentOf } from '@/features/people/instruments'
import { playsLine } from '@/features/people/lists'
import { BandPhoto, PersonPhoto } from '@/features/people/Portrait'
import { Arrive, Telling } from './Arrive'
import { face, LOGOS } from './people'
import { useCalm, useSeen } from './scroll'
import { BAND, nextSaturday, PLAYERS } from './story'

export function Found() {
  return (
    <div className="mx-auto max-w-[1080px] px-5">
      <Telling title="“Who was that band?”">
        Bands, musicians and shows all have a page of their own, with a short address to send around. So the audience finds you, and you find the drummer you need next time.
      </Telling>
      <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-4 sm:mt-14 lg:grid-cols-[1.35fr_1fr]">
        <Arrive>
          <OurBand />
        </Arrive>
        <Arrive after={1} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
          <Find />
          <Show />
        </Arrive>
      </div>
    </div>
  )
}

const CARD = 'rounded-2xl bg-card p-5 sm:p-7'

/** Everybody where they stand: drums at the back, the singer in front. */
function OurBand() {
  return (
    <div className={cx(CARD, 'flex h-full flex-col overflow-hidden')}>
      <div className="flex items-center gap-4">
        <BandPhoto name={BAND.name} photo={LOGOS[BAND.name]} size={64} className="!bg-lift" />
        <div className="min-w-0">
          <h3 className="m-0 text-[24px] leading-tight sm:text-[28px]">{BAND.name}</h3>
          <p className="m-0 mt-0.5 text-[14.5px] text-ink-3">{BAND.city}</p>
        </div>
      </div>
      <div className="my-auto pt-9">
        <Floor>
          <ul aria-label="Members" className="relative m-0 flex list-none flex-col gap-5 p-0 sm:gap-7">
            {ROWS.map(({ depth, face: size, width }) => (
              <li key={depth}>
                <ul className="m-0 flex list-none flex-wrap items-start justify-center gap-x-1 p-0 sm:gap-x-3">
                  {PLAYERS.filter((player) => instrumentOf(player.plays).depth === depth).map((player) => (
                    <li key={player.name} className={cx('flex flex-col items-center text-center', width)}>
                      <PersonPhoto instruments={[player.plays]} photo={face(player.name)} className={cx(size, '!bg-lift')} />
                      <span className="sc-tight mt-2 text-[14.5px] font-medium sm:text-[16px]">{player.name}</span>
                      <span className="text-[13px] text-ink-3">{instrumentOf(player.plays).label}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </Floor>
      </div>
    </div>
  )
}

interface Hit {
  name: string
  about: string
  /** What they play, or nothing for a band. */
  plays?: readonly string[]
}
/** People and bands that do not exist, in the places that the search of the app knows. */
const SEARCHES: ReadonlyArray<{ asks: string; finds: readonly Hit[] }> = [
  {
    asks: 'funk bands in lisbon',
    finds: [
      { name: BAND.name, about: 'Funk, soul · Lisbon, PT' },
      { name: 'Corner Brass', about: 'Funk · Lisbon, PT' },
      { name: 'Salt & Static', about: 'Funk, pop · Lisbon, PT' },
    ],
  },
  {
    asks: 'a drummer in london',
    finds: [
      { name: 'Joss Ferreira', plays: ['drums'], about: 'London, UK' },
      { name: 'Priya Lund', plays: ['drums', 'percussion'], about: 'London, UK' },
      { name: 'Wes Okafor', plays: ['percussion', 'drums'], about: 'London, UK' },
    ],
  },
  {
    asks: 'bağlama istanbul',
    finds: [
      { name: 'Deniz Arkan', plays: ['baglama', 'guitar'], about: 'Istanbul, TR' },
      { name: 'Selin Aydem', plays: ['baglama', 'vocals'], about: 'Istanbul, TR' },
    ],
  },
]
const LETTER_MS = 42

function Find() {
  const calm = useCalm()
  const [ref, seen] = useSeen<HTMLDivElement>('-15% 0px', true)
  const [at, setAt] = useState(0)
  const [letters, setLetters] = useState(0)
  const { asks, finds } = SEARCHES[at]!
  const typed = calm ? asks.length : letters
  useEffect(() => {
    if (!seen || letters >= asks.length) return
    const timer = setTimeout(() => setLetters(letters + 1), LETTER_MS)
    return () => clearTimeout(timer)
  }, [seen, letters, asks])
  const found = typed >= asks.length

  return (
    <div ref={ref} className={CARD}>
      <div className="flex h-[50px] items-center gap-3 rounded-full bg-sunk px-5 text-ink-3">
        <Search size={17} strokeWidth={2.1} className="shrink-0" />
        <span aria-live="polite" className="sc-tight min-w-0 truncate text-[17px] text-ink">
          <span className="sr-only">{asks}</span>
          <span aria-hidden>{asks.slice(0, typed)}</span>
        </span>
      </div>
      <ul className="m-0 mt-3 h-[186px] list-none p-0" aria-hidden={!found}>
        {finds.map((hit, i) => (
          <li
            key={hit.name}
            style={{ transitionDelay: found ? `${i * 70}ms` : '0ms' }}
            className={cx('flex h-[62px] items-center gap-3.5 px-1 transition-[opacity,transform] ease-[var(--ease-smooth)]', found ? 'duration-600' : 'translate-y-2 opacity-0 duration-150')}
          >
            {hit.plays ? <PersonPhoto instruments={hit.plays} photo={face(hit.name.split(' ')[0]!)} size={46} /> : <BandPhoto name={hit.name} photo={LOGOS[hit.name]} size={46} />}
            <span className="min-w-0 flex-1">
              <span className="sc-tight block truncate text-[16px] leading-snug font-medium">{hit.name}</span>
              <span className="block truncate text-[13.5px] text-ink-3">{[hit.plays && playsLine(hit.plays), hit.about].filter(Boolean).join(' · ')}</span>
            </span>
          </li>
        ))}
      </ul>
      <div role="group" aria-label="Other searches" className="mt-2 flex flex-wrap gap-1.5">
        {SEARCHES.map((search, i) => (
          <button
            key={search.asks}
            type="button"
            aria-pressed={i === at}
            onClick={() => {
              if (i === at) return
              setAt(i)
              setLetters(0)
            }}
            className={cx('sc-tight h-8 rounded-full px-3 text-[13px] font-medium transition-colors duration-200', i === at ? 'bg-ink text-bg' : 'bg-sunk text-ink-2 hover:bg-lift hover:text-ink')}
          >
            {search.asks}
          </button>
        ))}
      </div>
    </div>
  )
}

const COMING = ['selin', 'wes', 'joss', 'priya']

/** A show that is always next Saturday. */
function Show() {
  return (
    <div className={cx(CARD, 'flex items-center gap-5')}>
      <div inert className="@container w-[116px] shrink-0 sm:w-[132px]">
        <EventPoster to="/" title="Live at the Cellar" date={nextSaturday()} photo={face('cellar')} className="!bg-sunk" />
      </div>
      <div className="min-w-0">
        <h3 className="m-0 text-[19px] leading-snug">Are you coming?</h3>
        <p className="m-0 mt-1.5 text-[15px] leading-relaxed text-pretty text-ink-2">Send the link. Friends open it and say if they will be there, and you see who.</p>
        <div className="mt-3.5 flex flex-wrap items-center gap-y-2 pl-0.5">
          {COMING.map((name) => (
            <PersonPhoto key={name} instruments={['vocals']} photo={face(name)} size={32} className="-mr-2 outline-3 outline-card first:max-sm:hidden" />
          ))}
          <span className="sc-tight ml-4.5 text-[14px] font-medium whitespace-nowrap text-ink-2">41 are coming</span>
        </div>
      </div>
    </div>
  )
}
