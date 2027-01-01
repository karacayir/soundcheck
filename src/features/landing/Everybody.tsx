import { useState } from 'react'
import { readable } from '@/design/dust/Atmosphere'
import { cx } from '@/design/primitives'
import { instrumentOf } from '@/features/people/instruments'
import { PersonPhoto } from '@/features/people/Portrait'
import { PlayheadContext } from '@/features/audio/playhead'
import { Device, SongPage } from './Device'
import { RESTING } from './playheads'
import { pinned, useCalm, useScroll, useSeen } from './scroll'
import { PLAYERS } from './story'
import { loop } from './tune'

/** One song, and the page of everybody in the band, one after the other. */
export function Everybody() {
  const calm = useCalm()
  const [at, setAt] = useState(0)
  /** Who has been looked at. Their page stays, so that going back to it is instant. */
  const [opened, setOpened] = useState<readonly number[]>([0, 1])
  const [seen, isSeen] = useSeen<HTMLDivElement>('80px')
  const show = (i: number) => {
    setAt(i)
    // The next one is ready before anybody is there.
    setOpened((now) => (now.includes(i) && (now.includes(i + 1) || i === PLAYERS.length - 1) ? now : [...new Set([...now, i, Math.min(i + 1, PLAYERS.length - 1)])]))
  }
  const ref = useScroll<HTMLDivElement>(pinned, (way) => {
    if (!calm) show(Math.min(PLAYERS.length - 1, Math.floor(way * PLAYERS.length)))
  })

  const go = (i: number) => {
    if (calm) return show(i)
    const { top, height } = ref.current!.getBoundingClientRect()
    window.scrollTo({ top: window.scrollY + top + ((i + 0.5) / PLAYERS.length) * (height - window.innerHeight), behavior: 'smooth' })
  }

  // It is in the middle of the screen while it stays there. The room that leaves above and below is a part of what is between the scenes.
  return (
    <div ref={ref} className={cx(!calm && 'h-[360svh] max-sm:-mt-[7vh] max-sm:-mb-[4vh] sm:-mt-[calc((100svh+56px-min(80svh,660px))/2)] sm:-mb-[calc((100svh-56px-min(80svh,660px))/2)]')}>
      <div className={cx('mx-auto grid max-w-[1080px] content-center gap-y-5 px-5 sm:grid-cols-[1fr_minmax(0,330px)] sm:items-center sm:gap-x-16', !calm && 'sticky top-0 h-svh pt-14 max-sm:content-end max-sm:pb-7')}>
        <div ref={readable} className="min-w-0">
          <h2 className="sc-display m-0 text-[clamp(38px,5.4vw,66px)] text-balance">
            Same song. <br className="max-sm:hidden" />
            Everybody’s own page.
          </h2>

          <div role="group" aria-label="Whose page" className="mt-6 flex justify-between sm:mt-8 sm:flex-col sm:gap-0">
            {PLAYERS.map((player, i) => {
              const on = i === at
              return (
                <button
                  key={player.name}
                  type="button"
                  aria-pressed={on}
                  onClick={() => go(i)}
                  className="group flex items-start gap-4 rounded-full text-left sm:rounded-lg sm:py-1"
                >
                  <PersonPhoto
                    instruments={[player.plays]}
                    size={46}
                    className={cx('transition-colors duration-300', on ? '!bg-ink !text-bg' : 'group-hover:bg-lift')}
                  />
                  <span className="sr-only sm:hidden">
                    {player.name}, {instrumentOf(player.plays).label.toLowerCase()}
                  </span>
                  <span className="min-w-0 flex-1 max-sm:hidden">
                    <span className={cx('sc-tight flex h-[46px] items-center gap-2.5 text-[20px] font-medium transition-colors duration-300', on ? 'text-ink' : 'text-ink-3 group-hover:text-ink-2')}>
                      {player.name}
                      <span className="text-[15px] font-normal text-ink-3">{instrumentOf(player.plays).label}</span>
                    </span>
                    <span className={cx('grid transition-[grid-template-rows,opacity] duration-500 ease-[var(--ease-smooth)]', on ? 'grid-rows-[1fr]' : 'grid-rows-[0fr] opacity-0')}>
                      <span className="overflow-hidden">
                        <span className="block max-w-[44ch] pb-3 text-[16px] leading-relaxed text-pretty text-ink-2">{player.reads}</span>
                      </span>
                    </span>
                  </span>
                </button>
              )
            })}
          </div>

          {/* On a phone there is room for one of them. */}
          <div className="mt-4 grid sm:hidden">
            {PLAYERS.map((player, i) => (
              <p key={player.name} aria-hidden={i !== at} className={cx('col-start-1 row-start-1 m-0 text-[15.5px] leading-snug text-pretty text-ink-2 transition-opacity duration-400', i !== at && 'opacity-0')}>
                <span className="sc-tight mr-1.5 font-medium text-ink">
                  {player.name}, {instrumentOf(player.plays).label.toLowerCase()}.
                </span>
                {player.reads}
              </p>
            ))}
          </div>
        </div>

        <div ref={seen}>
          <Device across={390} label={`The page of ${PLAYERS[at]!.name}`} className="h-[min(45svh,420px)] w-full sm:h-[min(80svh,660px)]">
            <div className="relative h-full">
              {PLAYERS.map((player, i) =>
                opened.includes(i) ? (
                  <div
                    key={player.name}
                    data-page={player.plays}
                    data-on={i === at || undefined}
                    className={cx('absolute inset-0 transition-[opacity,transform,visibility] duration-500 ease-[var(--ease-smooth)]', i === at ? 'z-10' : cx('invisible opacity-0', i < at ? '-translate-y-3' : 'translate-y-3'))}
                  >
                    <PlayheadContext value={isSeen && i === at ? loop : RESTING}>
                      <SongPage look={player.look} />
                    </PlayheadContext>
                  </div>
                ) : null,
              )}
            </div>
          </Device>
        </div>
      </div>
    </div>
  )
}
