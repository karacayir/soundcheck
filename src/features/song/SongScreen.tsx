import {
  ChevronLeft,
  ChevronRight,
  CornerDownRight,
  Maximize2,
  Minimize2,
  MoveVertical,
  Pencil,
  SlidersHorizontal,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { rolesInSong, useContent } from '@/content'
import type { SetlistItem } from '@/content/types'
import { Dot, Page, PageAura, TopBar } from '@/app/Shell'
import { BeatGlow } from '@/design/dust/BeatGlow'
import { tempoHeat } from '@/design/dust/heat'
import { PillSelect } from '@/design/form'
import { Chip, IconButton, Num, Segmented, Stepper, cx } from '@/design/primitives'
import { useAccount } from '@/features/account/account'
import {
  BarCounter,
  BeatIndicator,
  PlayButton,
  useTapTempo,
} from '@/features/audio/TransportBar'
import { engine } from '@/features/audio/engine'
import { GROOVES, STYLE_IDS } from '@/features/audio/grooves'
import { SoundSheet } from '@/features/audio/SoundSheet'
import { useSongBand, useTransport } from '@/features/audio/useBand'
import { MusicianView } from '@/features/musician/MusicianView'
import { beatsPerBar, songToChart, totalBars } from '@/features/music/chart'
import { offsetLabel, transposeKey } from '@/features/music/transpose'
import { resolveView, setPrefs, setSongPrefs, usePrefs, useSongPrefs } from '@/features/session/prefs'
import { SingerView } from '@/features/singer/SingerView'
import { useWakeLock } from '@/features/stage/useWakeLock'
import { NotFound } from '@/routes/NotFound'
import { COUNT_INS, useSongSound } from './sound'

type SongItem = Extract<SetlistItem, { kind: 'song' }> & { number: number }

export function SongScreen() {
  const { bandSlug, concertSlug, songId } = useParams()
  const navigate = useNavigate()
  const { band, getConcert, setlistItems } = useContent()
  const concert = getConcert(concertSlug)

  const items = useMemo(() => (concert ? setlistItems(concert) : []), [concert, setlistItems])
  const songs = useMemo(() => items.filter((i) => i.kind === 'song') as SongItem[], [items])
  const index = songs.findIndex((i) => i.song === songId)
  const item = index >= 0 ? songs[index]! : null

  if (!concert || !item || bandSlug !== band.slug) return <NotFound />

  return (
    <SongScreenBody
      key={item.song}
      concertSlug={concert.slug}
      concertTitle={concert.title}
      item={item}
      total={songs.length}
      prev={index > 0 ? songs[index - 1]! : null}
      next={index < songs.length - 1 ? songs[index + 1]! : null}
      onNavigate={navigate}
    />
  )
}

function SongScreenBody({
  concertSlug,
  concertTitle,
  item,
  total,
  prev,
  next,
  onNavigate,
}: {
  concertSlug: string
  concertTitle: string
  item: SongItem
  total: number
  prev: SongItem | null
  next: SongItem | null
  onNavigate: (to: string) => void
}) {
  const { band } = useContent()
  const { membership } = useAccount()
  const song = item.song_
  const prefs = usePrefs()
  const memberId = prefs.memberId
  const songPrefs = useSongPrefs(song.id)
  const [soundOpen, setSoundOpen] = useState(false)
  const [stage, setStage] = useState(false)
  const [autoScroll, setAutoScroll] = useState(false)
  const sound = useSongSound(song)

  const myRoles = rolesInSong(item, memberId)
  const view = resolveView(prefs, myRoles)

  const tempo = songPrefs.tempo ?? song.tempo ?? 120
  const bpb = beatsPerBar(song.meter)
  const bars = useMemo(() => totalBars(songToChart(song)), [song])

  useSongBand(song, sound.style, sound.countIn, songPrefs.keyOffset, tempo)
  useWakeLock(prefs.keepAwake)

  const { position, playing } = useTransport()
  const playingBar = playing && position && !position.isCountIn ? position.bar : null

  const base = `/bands/${band.slug}/${concertSlug}`

  const goto = useCallback(
    (target: SongItem | null) => {
      if (!target) return
      engine.stop()
      onNavigate(`${base}/${target.song}`)
    },
    [base, onNavigate],
  )

  useKeyboardNav({
    onPrev: () => goto(prev),
    onNext: () => goto(next),
    onToggleAudio: () => void engine.toggle(),
    onToggleStage: () => setStage((s) => !s),
    pageScroll: view === 'singer',
  })

  const transposedKey = transposeKey(song.key, songPrefs.keyOffset)
  const transposed = songPrefs.keyOffset !== 0
  const tempoDiffers = song.tempo !== null && songPrefs.tempo !== null && songPrefs.tempo !== song.tempo

  return (
    <>
      {!stage && <TopBar back={base} backLabel={concertTitle} title={song.title} />}
      {!stage && <PageAura heat={tempoHeat(songPrefs.tempo ?? song.tempo)} spread={0.35} />}

      <Page className={cx('pb-52', stage && 'pt-6')}>
        <header className={cx(stage ? 'pb-8' : 'pt-20 pb-6 sm:pt-24')}>
          {!stage && (
            <div className="mb-2.5 flex flex-wrap items-center gap-2 font-mono text-[13px] font-medium tracking-[-0.02em] text-ink-3">
              <Num>
                {item.number} of {total}
              </Num>
              {song.artist && (
                <>
                  <Dot />
                  <span>{song.artist}</span>
                </>
              )}
              {song.duration && (
                <>
                  <Dot />
                  <Num>{song.duration}</Num>
                </>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <h1 className="sc-display m-0 text-[clamp(38px,7.6vw,68px)]">{song.title}</h1>
            {myRoles.length > 0 && (
              <Chip tone="accent">
                You:{' '}
                {myRoles
                  .map((r) => band.roles.find((role) => role.id === r)?.label ?? r)
                  .join(' + ')}
              </Chip>
            )}
          </div>

          {!stage && (
            <>
              <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-4">
                <div>
                  <div className="sc-label mb-1.5">Key</div>
                  <Stepper
                    decreaseLabel="Down a semitone"
                    increaseLabel="Up a semitone"
                    highlight={transposed}
                    canDecrease={songPrefs.keyOffset > -11}
                    canIncrease={songPrefs.keyOffset < 11}
                    onDecrease={() => setSongPrefs(song.id, { keyOffset: songPrefs.keyOffset - 1 })}
                    onIncrease={() => setSongPrefs(song.id, { keyOffset: songPrefs.keyOffset + 1 })}
                    onReset={transposed ? () => setSongPrefs(song.id, { keyOffset: 0 }) : undefined}
                    value={transposedKey ?? song.key ?? '—'}
                  />
                </div>

                <div>
                  <div className="sc-label mb-1.5">Tempo</div>
                  <TempoControl
                    songId={song.id}
                    written={song.tempo ?? null}
                    tempo={tempo}
                    differs={tempoDiffers}
                  />
                </div>

                <div>
                  <div className="sc-label mb-1.5">Time</div>
                  <div className="sc-num flex h-10 items-center text-[16px] font-semibold">
                    {song.meter}
                  </div>
                </div>

                <label>
                  <span className="sc-label mb-1.5 block">Groove</span>
                  <PillSelect
                    value={sound.style}
                    highlight={sound.onlyHere.style}
                    onChange={(e) => sound.change({ style: e.target.value })}
                  >
                    {STYLE_IDS.map((id) => (
                      <option key={id} value={id}>
                        {GROOVES[id].label}
                      </option>
                    ))}
                  </PillSelect>
                </label>

                <label>
                  <span className="sc-label mb-1.5 block">Count-in</span>
                  <PillSelect
                    value={sound.countIn}
                    highlight={sound.onlyHere.countIn}
                    onChange={(e) => sound.change({ countIn: Number(e.target.value) })}
                  >
                    {COUNT_INS.map((label, bars) => (
                      <option key={bars} value={bars}>
                        {label}
                      </option>
                    ))}
                  </PillSelect>
                </label>

                {membership && (
                  <Link
                    to={`${base}/${song.id}/edit`}
                    className="sc-tight flex h-10 items-center gap-2 self-end rounded-full bg-sunk px-4 text-[14px] font-medium hover:bg-ink hover:text-bg"
                  >
                    <Pencil size={14} strokeWidth={2.25} /> Edit song
                  </Link>
                )}
              </div>

              {transposed && (
                <p className="sc-num mt-3 text-[13px] font-medium text-accent">
                  {song.key} → {transposedKey} ({offsetLabel(songPrefs.keyOffset)})
                </p>
              )}

              {sound.note && (
                <p role="status" className="mt-3 text-[13px] font-medium text-ink-2">
                  {sound.note}
                </p>
              )}

              <Segmented
                className="mt-6 max-w-sm"
                value={view}
                onChange={(nextView) => setPrefs({ view: nextView })}
                options={[
                  { value: 'singer', label: 'Lyrics' },
                  { value: 'musician', label: 'Chords' },
                ]}
              />
            </>
          )}
        </header>

        {view === 'singer' ? (
          <SingerView song={song} autoScroll={autoScroll} />
        ) : (
          <MusicianView
            song={song}
            item={item}
            keyOffset={songPrefs.keyOffset}
            playingBar={playingBar}
            memberId={memberId}
          />
        )}
      </Page>

      <nav className="safe-b pointer-events-none fixed inset-x-0 bottom-0 z-40">
        {/* The page fades out before it reaches the controls. */}
        <div
          aria-hidden
          className="absolute inset-x-0 bottom-0 h-52 bg-linear-to-t from-bg from-40% to-transparent"
        />
        <BeatGlow tempo={tempo} beatsPerBar={bpb} totalBars={bars} />
        <div className="pointer-events-auto relative mx-auto max-w-[900px] px-4 pb-3">
          {next && item.segue && (
            <div className="mb-2 flex justify-center">
              <span className="flex items-center gap-1.5 rounded-full bg-ink px-3 py-1 font-mono text-[12px] font-medium text-bg">
                <CornerDownRight size={11} strokeWidth={2.25} />
                straight into {next.song_.title}
              </span>
            </div>
          )}
          <div className="sc-sh-lg flex items-center gap-2 rounded-full bg-card px-2.5 py-2.5">
            <IconButton onClick={() => goto(prev)} disabled={!prev} aria-label="Previous song" title={prev?.song_.title}>
              <ChevronLeft size={17} strokeWidth={2.25} />
            </IconButton>

            <PlayButton disabled={!song.tempo && !songPrefs.tempo} />

            <div className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
              <BeatIndicator beatsPerBar={bpb} />
              <BarCounter totalBars={bars} />
            </div>

            <IconButton onClick={() => setSoundOpen(true)} aria-label="Sound" title="Sound">
              <SlidersHorizontal size={16} strokeWidth={2} />
            </IconButton>

            {view === 'singer' && (
              <IconButton
                onClick={() => setAutoScroll((s) => !s)}
                active={autoScroll}
                aria-label="Auto-scroll"
                title="Auto-scroll"
              >
                <MoveVertical size={16} strokeWidth={2} />
              </IconButton>
            )}

            <IconButton onClick={() => setStage((s) => !s)} active={stage} aria-label="Stage mode" title="Stage mode">
              {stage ? <Minimize2 size={16} strokeWidth={2} /> : <Maximize2 size={16} strokeWidth={2} />}
            </IconButton>

            <IconButton onClick={() => goto(next)} disabled={!next} aria-label="Next song" title={next?.song_.title}>
              <ChevronRight size={17} strokeWidth={2.25} />
            </IconButton>
          </div>
        </div>
      </nav>

      <SoundSheet open={soundOpen} onClose={() => setSoundOpen(false)} />
      <AudioWarning />
    </>
  )
}

function TempoControl({
  songId,
  written,
  tempo,
  differs,
}: {
  songId: string
  written: number | null
  tempo: number
  differs: boolean
}) {
  const { tap, taps } = useTapTempo((bpm) => setSongPrefs(songId, { tempo: bpm }))

  return (
    <Stepper
      decreaseLabel="Slower"
      increaseLabel="Faster"
      highlight={differs}
      canDecrease={tempo > 30}
      canIncrease={tempo < 300}
      onDecrease={() => setSongPrefs(songId, { tempo: tempo - 1 })}
      onIncrease={() => setSongPrefs(songId, { tempo: tempo + 1 })}
      onReset={differs ? () => setSongPrefs(songId, { tempo: null }) : undefined}
      value={written === null && tempo === 120 ? '—' : tempo}
      trailing={
        <button
          type="button"
          onClick={tap}
          aria-label="Tap tempo"
          className="pr-3.5 pl-2.5 font-mono text-[12.5px] font-medium text-ink-3 transition-colors hover:text-ink"
        >
          {taps > 0 && taps < 4 ? `tap ${taps}` : 'tap'}
        </button>
      }
    />
  )
}

/** A suspended AudioContext looks exactly like silence. Say so. */
function AudioWarning() {
  const { playing } = useTransport()
  const [suspended, setSuspended] = useState(false)

  useEffect(() => {
    if (!playing) {
      setSuspended(false)
      return
    }
    const id = setInterval(() => setSuspended(engine.state === 'suspended'), 500)
    return () => clearInterval(id)
  }, [playing])

  if (!suspended) return null
  return (
    <button
      type="button"
      onClick={() => void engine.unlock()}
      className="sc-sh-lg fixed inset-x-5 bottom-28 z-50 mx-auto max-w-md rounded-full bg-accent px-5 py-3 text-[14px] font-medium text-on-accent"
    >
      Sound was paused by your phone — tap to resume.
    </button>
  )
}

/**
 * Arrow keys move through the setlist; PageUp/PageDown page the lyrics, which
 * is what most Bluetooth page-turner pedals send.
 */
function useKeyboardNav({
  onPrev,
  onNext,
  onToggleAudio,
  onToggleStage,
  pageScroll,
}: {
  onPrev: () => void
  onNext: () => void
  onToggleAudio: () => void
  onToggleStage: () => void
  pageScroll: boolean
}) {
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return

      switch (event.key) {
        case 'ArrowLeft':
          event.preventDefault()
          onPrev()
          break
        case 'ArrowRight':
          event.preventDefault()
          onNext()
          break
        case 'PageUp':
          if (pageScroll) {
            event.preventDefault()
            window.scrollBy({ top: -window.innerHeight * 0.8, behavior: 'smooth' })
          } else onPrev()
          break
        case 'PageDown':
          if (pageScroll) {
            event.preventDefault()
            window.scrollBy({ top: window.innerHeight * 0.8, behavior: 'smooth' })
          } else onNext()
          break
        case ' ':
          event.preventDefault()
          onToggleAudio()
          break
        case 'f':
        case 'F':
          onToggleStage()
          break
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onPrev, onNext, onToggleAudio, onToggleStage, pageScroll])
}
