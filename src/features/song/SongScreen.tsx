import {
  AArrowDown,
  AArrowUp,
  ChevronLeft,
  ChevronRight,
  CornerDownRight,
  LocateFixed,
  Pencil,
  SlidersHorizontal,
  Spotlight,
} from 'lucide-react'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams, type NavigateFunction } from 'react-router-dom'
import { rolesInSong, useContent } from '@/content'
import { numbered, setlistPath, type Here } from '@/content/at'
import { clock } from '@/content/from-database'
import type { SetlistItem, Song } from '@/content/types'
import { ShareButton } from '@/app/ShareButton'
import { Dot, Page, PageAir, TopBar } from '@/app/Shell'
import { BeatGlow } from '@/design/dust/BeatGlow'
import { Ember, Embers } from '@/design/dust/Embers'
import { tempoHeat } from '@/design/dust/heat'
import { PillSelect } from '@/design/form'
import { Button, Chip, Empty, IconButton, Num, Segmented, Stepper, cx } from '@/design/primitives'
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
import { useDeleteSong } from '@/features/band/useDeleteSong'
import { pickup, scoreOf } from '@/features/music/score'
import { offsetLabel, transposeKey } from '@/features/music/transpose'
import { ChordsSection } from '@/features/score/ChordsSection'
import { GrowingText } from '@/features/score/GrowingText'
import { Scar } from '@/features/score/Scar'
import { SongMap } from '@/features/score/SongMap'
import type { Picked, ScoreActions } from '@/features/score/types'
import { useConcert } from '@/features/score/useConcert'
import { useFollow } from '@/features/score/useFollow'
import { useNow } from '@/features/score/useNow'
import { useHeldPlace, WordsSection } from '@/features/score/WordsSection'
import { resolveView, setPrefs, setSongPrefs, usePrefs, useSongPrefs, type ViewMode } from '@/features/session/prefs'
import { ConcertDock } from '@/features/stage/ConcertDock'
import { useWakeLock } from '@/features/stage/useWakeLock'
import { isEmpty, ReadThrough } from '@/features/adding/ReadThrough'
import { stopTalking, useTalk, type Hands } from '@/features/talk/conversation'
import { TalkButton, TalkPanel } from '@/features/talk/TalkPanel'
import { ALL_SONGS, bandPath, eventPath, personPath, songInShow, songPath } from '@/lib/paths'
import { useTyped } from '@/lib/useTyped'
import { docFromSong, insertBars, moveChord, placeLine, setMeter, setWords, songFromDoc, transposeDoc, wordsOfSection, type SongDoc } from './doc'
import { changesOf, marksOf, respell, type Where } from './changes'
import { BlankSheet } from './edit/BlankSheet'
import { startDrag } from './edit/drag'
import { EditDock } from './edit/EditDock'
import { useDockHeight, useEditKeys, useHold, useInView } from './edit/hands'
import { bring, count, show } from './edit/Review'
import { useSongEditing } from './edit/useSongEditing'
import { same } from './merge'
import { without } from './stories'
import { SongDetails } from './SongDetails'
import { COUNT_INS, useSongSound } from './sound'

type SongItem = Extract<SetlistItem, { kind: 'song' }> & { number: number }

export function SongScreen({ here: { concert, setlistOnly }, song }: { here: Here; song: string }) {
  const navigate = useNavigate()
  const { band, setlistItems } = useContent()
  // Stays on from one song to the next.
  const [onStage, setOnStage] = useState(false)

  const items = useMemo(() => setlistItems(concert), [concert, setlistItems])
  const songs = useMemo(() => items.filter((i) => i.kind === 'song') as SongItem[], [items])
  const index = songs.findIndex((i) => i.song === song)
  const item = songs[index]!
  const alone = concert.slug === ALL_SONGS

  return (
    <SongScreenBody
      key={item.song}
      within={alone ? null : setlistOnly ? setlistPath(band.slug, concert) : eventPath(band.slug, concert)}
      concertTitle={concert.title}
      item={item}
      total={songs.length}
      prev={index > 0 ? songs[index - 1]! : null}
      next={index < songs.length - 1 ? songs[index + 1]! : null}
      onNavigate={navigate}
      onStage={onStage}
      setOnStage={setOnStage}
    />
  )
}

function SongScreenBody({
  within,
  concertTitle,
  item,
  total,
  prev,
  next,
  onNavigate,
  onStage,
  setOnStage,
}: {
  /** Where the event or the setlist is that it is played in. Null for a song by itself. */
  within: string | null
  concertTitle: string
  item: SongItem
  total: number
  prev: SongItem | null
  next: SongItem | null
  onNavigate: NavigateFunction
  /** Concert mode: only the score, next to a band that plays it. */
  onStage: boolean
  setOnStage: React.Dispatch<React.SetStateAction<boolean>>
}) {
  const { band } = useContent()
  const { membership, userId } = useAccount()
  const isMember = Boolean(membership)
  const saved = item.song_
  const prefs = usePrefs()
  const memberId = prefs.memberId
  const songPrefs = useSongPrefs(saved.id)
  const [soundOpen, setSoundOpen] = useState(false)
  const [picked, setPicked] = useState<Picked | null>(null)
  const [talking, setTalking] = useState(false)

  /**
   * One rule for the whole page. As it is, what somebody changes is theirs:
   * their key, their tempo. While editing it is the band's.
   */
  const editing = useSongEditing(saved.id, isMember)
  const { session, state, stories } = editing
  const doc = state?.doc
  /** Somebody has a look at how it was: all of it, or one section that was taken out. */
  const [peeking, setPeeking] = useState<'all' | { section: string } | null>(null)
  const shown = useMemo(() => {
    if (!peeking || !state) return doc
    const story = peeking !== 'all' && stories.find(({ where }) => where.kind === 'gone' && where.section === peeking.section)
    return story ? without(state.doc, story) : state.stored
  }, [peeking, state, doc, stories])
  const marks = useMemo(() => {
    if (!peeking || !state || !shown) return editing.marks
    // With one section back in its place, everything else is still as different as it was.
    return peeking === 'all' ? null : marksOf(changesOf(state.stored, shown), shown)
  }, [peeking, state, shown, editing.marks])
  const song = useMemo(() => (shown ? songFromDoc(shown, saved) : saved), [shown, saved])
  const version = useVersion(shown, saved)
  const triedSound = useSongSound(saved)
  const talk = useTalk(saved.id)
  const keyOffset = doc ? 0 : songPrefs.keyOffset
  const tempo = (shown ? shown.tempo : (songPrefs.tempo ?? song.tempo)) ?? 120
  const sound = doc ? { style: song.style, countIn: song.countIn } : triedSound

  const myRoles = rolesInSong(item, memberId)
  const view = resolveView(prefs, myRoles)
  const score = useMemo(() => scoreOf(song, keyOffset), [song, keyOffset])
  const hear = useSongBand(song, sound.style, sound.countIn, keyOffset, tempo)
  useWakeLock(prefs.keepAwake || onStage)

  const sounding = useNow(score)
  const { following, resume } = useFollow(sounding, view)
  const live = useConcert(onStage, score, tempo, `${view} ${prefs.lyricSize} ${prefs.chordsInLyrics} ${prefs.lyricsInChords}`)
  const now = onStage ? live.now : sounding
  const bpb = score.perBar
  const alone = within === null
  const mine = band.personal !== undefined && band.personal === userId

  const goto = useCallback(
    (target: SongItem | null) => {
      if (!target) return
      engine.stop()
      const to = numbered(target.song_)
      onNavigate(within ? songInShow(within, to) : songPath(band.slug, to))
    },
    [within, band.slug, onNavigate],
  )

  const startEditing = useCallback(
    async (first: Picked | null = null) => {
      setOnStage(false)
      setPicked(first)
      await editing.start()
    },
    [editing.start, setOnStage],
  )
  const stopEditing = () => {
    setPicked(null)
    editing.stop()
  }

  // Somebody's own songs are on their own page.
  const back = within ?? (band.personal ? personPath(band.slug) : bandPath(band.slug))
  /** Once this page is gone: it cannot show a song that is not there. */
  const afterwards = useRef<(() => void) | null>(null)
  useEffect(() => () => afterwards.current?.(), [])
  const { remove, question } = useDeleteSong({
    leave: (then) => {
      afterwards.current = then
      engine.stop()
      onNavigate(back, { replace: true })
    },
  })

  // The chat outlives many drawings of this page, so it asks for what is there now.
  const seen = useRef({ saved, editing })
  seen.current = { saved, editing }
  const hands = useMemo<Hands>(
    () => ({
      song: () => seen.current.saved,
      doc: () => seen.current.editing.now() ?? docFromSong(seen.current.saved),
      session: () => seen.current.editing.start(),
      show,
      bring,
    }),
    [],
  )
  useEffect(() => () => stopTalking(saved.id, band.slug), [saved.id, band.slug])
  const saveFromChat = async () => {
    const session = await editing.start()
    await session?.save()
    // Nobody opened the tools, so nobody has to put them away.
    const left = session?.state.get()
    if (left?.saved && left.status === 'open') stopEditing()
    else if (left?.status === 'clash') setTalking(false)
  }

  // Always the newest state, in functions that stay the same: a bar only has to
  // be drawn again when something about that bar changes.
  const concertGo = onStage ? live.go : null
  const latest = useRef({ score, now, view, doc, picked, concertGo })
  latest.current = { score, now, view, doc, picked, concertGo }
  const isEditing = Boolean(session)
  // A look at how it was ends with whatever they do next.
  useEffect(() => setPeeking(null), [doc, session])
  useEffect(() => {
    if (!peeking) return
    const end = (event: MouseEvent) => {
      if (!(event.target as Element).closest('[data-dock], [data-talk], [data-gone]')) setPeeking(null)
    }
    window.addEventListener('click', end)
    return () => window.removeEventListener('click', end)
  }, [peeking])
  const peek = useMemo(() => ({ on: peeking === 'all', set: (on: boolean) => setPeeking(on ? 'all' : null) }), [peeking])
  const actions = useMemo<ScoreActions>(() => {
    const change = session?.change.bind(session)
    const go = (beat: number) => {
      const { concertGo } = latest.current
      if (concertGo) return concertGo(beat)
      engine.seek(beat)
      resume()
    }
    return {
      onBar: (section, bar, beat) => {
        const { score, now } = latest.current
        const there = score.sections.find((s) => s.id === section)
        if (!there) return
        const { concertGo } = latest.current
        const length = there.bars.length * score.perBar
        if (concertGo) return concertGo(beat ?? there.from + bar * score.perBar, beat === undefined ? { length, times: there.repeat } : undefined)
        const time = now.playing && now.section === section ? now.pass : 0
        go(beat ?? there.from + (time * there.bars.length + bar) * score.perBar)
        if (!change) return
        setPicked({ kind: 'bars', section, from: bar, to: bar, beat: 0 })
        const first = there.bars[bar]?.chords[0]
        // While the band plays, the band is what is heard.
        if (first && !now.playing) hear(first.symbol)
      },
      // While it plays to the very beat: somebody taps the line that they are singing.
      onLine: (line) => go(line.from),
      onChord: ({ section, bar, at, symbol }) => {
        const { score, now } = latest.current
        go(Math.floor(at / score.perBar) * score.perBar)
        if (!change) return
        const start = score.sections.find((s) => s.id === section)!.from
        setPicked({ kind: 'bars', section, from: bar, to: bar, beat: (at - start) % score.perBar })
        if (!now.playing) hear(symbol)
      },
      edit: change && {
        pick: setPicked,
        reach: (section, bar) =>
          setPicked((p) =>
            p?.kind === 'bars' && p.section === section
              ? { ...p, from: Math.min(p.from, bar), to: bar < p.from ? p.to : bar }
              : { kind: 'bars', section, from: bar, to: bar, beat: 0 },
          ),
        addBar: (section) => {
          const count = latest.current.doc?.sections.find((s) => s.id === section)?.bars.length ?? 0
          change((d) => insertBars(d, section, count, [{ chords: [] }]))
          setPicked({ kind: 'bars', section, from: count, to: count, beat: 0 })
        },
        wordsOf: (section) => (latest.current.doc ? wordsOfSection(latest.current.doc, section) : ''),
        typeWords: (section, text) => change((d) => setWords(d, section, text), `words ${section}`),
        dragChord: (event, section, bar, beat, symbol) =>
          startDrag(event, {
            label: symbol,
            onto: ['bar'],
            hold: true,
            snap: (at) => Math.floor(at * latest.current.score.perBar) / latest.current.score.perBar,
            onDrop: ({ data, at }, copy) => {
              const to = { section: data['sectionId']!, bar: Number(data['index']), beat: Math.round(at * latest.current.score.perBar) }
              change((d) => moveChord(d, { section, bar, beat }, to, copy))
              setPicked({ kind: 'bars', section: to.section, from: to.bar, to: to.bar, beat: to.beat })
            },
          }),
        dragLine: (event, line) =>
          startDrag(event, {
            label: line.text,
            onto: ['bar'],
            hold: true,
            snap: (at) => Math.floor(at * latest.current.score.perBar) / latest.current.score.perBar,
            onDrop: ({ data, at }) => {
              const { score } = latest.current
              const target = score.sections.find((s) => s.id === data['sectionId'])!
              const owner = score.sections.find((s) => s.id === line.owner)!
              // In a repeated section: the time through that the line was in.
              const time = target.lines.includes(line)
                ? Math.max(0, Math.floor((line.from - target.from + pickup(score.perBar)) / (target.bars.length * score.perBar)))
                : 0
              const beat = target.from + (time * target.bars.length + Number(data['index'])) * score.perBar + Math.round(at * score.perBar)
              change((d) => placeLine(d, line.owner, line.index, beat - owner.from))
              setPicked({ kind: 'line', section: line.owner, line: line.index })
            },
          }),
      },
    }
  }, [session, hear, resume])

  // Something that was undone, or removed by somebody else, cannot be held any more.
  useEffect(() => {
    if (!doc || !picked || !('section' in picked)) return
    const section = doc.sections.find((s) => s.id === picked.section)
    if (!section || (picked.kind === 'bars' && picked.to >= section.bars.length)) setPicked(null)
  }, [doc, picked])

  // Somebody else was faster, and it takes a decision to go on.
  const clash = state?.status === 'clash'
  useEffect(() => {
    if (clash) setPicked({ kind: 'review' })
  }, [clash])
  // Nothing is left to look through.
  const wasSaved = state?.saved ?? null
  useEffect(() => {
    if (wasSaved) setPicked((p) => (p?.kind === 'review' ? null : p))
  }, [wasSaved])

  const [params, setParams] = useSearchParams()
  useEffect(() => {
    if (!params.has('edit') || !isMember) return
    setParams({}, { replace: true })
    void startEditing()
  }, [params, setParams, isMember, startEditing])

  /** One step back can be about something that nobody sees right now. */
  const stepBack = (how: 'undo' | 'redo') => {
    const before = session?.state.get().doc
    session?.[how]()
    const after = session?.state.get().doc
    const [first] = before && after ? changesOf(before, after) : []
    if (first) requestAnimationFrame(() => show(first.where, true))
  }
  /** Chords are not everywhere on the page with the words, and words not with the chords. */
  const showChange = (where: Where) => {
    setPeeking(null)
    if (where.kind === 'bar' && view === 'singer' && !prefs.chordsInLyrics) setPrefs({ view: 'musician' })
    if (where.kind === 'line' && view === 'musician' && !prefs.lyricsInChords) setPrefs({ view: 'singer' })
    requestAnimationFrame(() => requestAnimationFrame(() => show(where)))
  }

  useKeyboardNav({
    onPrev: () => goto(prev),
    onNext: () => goto(next),
    onToggleAudio: () => (onStage ? live.toggle() : void engine.toggle()),
    onStep: onStage ? live.step : undefined,
    onToggleConcert: () => {
      if (!isEditing) setOnStage(!onStage)
    },
    onEdit: isMember && !isEditing && !onStage ? () => void startEditing() : undefined,
    onTalk: isMember && !onStage && !isEditing ? () => setTalking(true) : undefined,
    pageScroll: view === 'singer',
  })
  useEditKeys(session, picked, setPicked, score, stepBack)

  const dock = useRef<HTMLElement>(null)
  useDockHeight(dock)
  useHeldPlace(`${view} ${isEditing} ${onStage} ${peeking !== null}`)
  useInView(isEditing ? picked : null)

  const holding = useHold(isMember && !isEditing && !onStage, (first) => void startEditing(first))

  const transposedKey = transposeKey(song.key, songPrefs.keyOffset)
  const transposed = keyOffset !== 0
  const written = saved.tempo ?? null
  const differs = !doc && written !== null && songPrefs.tempo !== null && songPrefs.tempo !== written
  const set = <K extends keyof SongDoc>(field: K, value: SongDoc[K]) => session?.change((d) => ({ ...d, [field]: value }), field)
  const was = (field: keyof SongDoc) => marks?.was[field]
  const isOther = (field: keyof SongDoc) => was(field) !== undefined
  const lineSection = score.sections.findIndex((s) => s.lines.some((l) => l.id === now.line))
  const at = lineSection >= 0 ? lineSection : score.sections.findIndex((s) => s.id === now.section)
  const dimmed = now.playing && !now.loose && !now.countIn && following && at >= 0
  const problem = editing.problem || triedSound.note
  /** Sections that were taken out, in the place where they were. */
  const lookedAt = peeking && peeking !== 'all' ? peeking.section : null
  const scarsAfter = (behind: string | null) =>
    marks?.gone
      .filter(({ after }) => after === behind)
      .map(({ id, label }) => <Scar key={`gone ${id}`} id={id} label={label} back={false} onPeek={() => setPeeking({ section: id })} />)
  /** There is nothing to show in either view, and whoever is looking can change that. */
  const unwritten = doc ? doc.sections.length === 0 : isMember && !onStage && isEmpty(saved)

  return (
    <div className="pr-[var(--sc-side)]">
      {!onStage && (
        <TopBar
          back={back}
          backLabel={!alone ? concertTitle : mine ? 'Your songs' : band.name}
          title={song.title}
          shared
        />
      )}
      {!onStage && <PageAir heat={tempoHeat(tempo)} spread={0.35} density={0.24} />}

      <Page className={cx('!pb-[calc(var(--sc-dock,8rem)+5rem+var(--sc-sheet,0px))]', onStage && 'pt-6')}>
        <Embers on={isEditing} version={version} peeking={peeking !== null} still={`${view} ${keyOffset} ${onStage} ${prefs.lyricSize} ${prefs.chordsInLyrics} ${prefs.lyricsInChords}`}>
          <header inert={peeking !== null} className={cx(onStage ? 'pb-8' : 'pt-12 pb-5 sm:pt-16')}>
            {!onStage && (
              <div className="mb-2.5 flex flex-wrap items-center gap-2 font-mono text-[13px] font-medium tracking-[-0.02em] text-ink-3">
                {/* A place in a list from A to Z says nothing. */}
                {!alone && (
                  <Num>
                    {item.number} of {total}
                  </Num>
                )}
                {doc ? (
                  <>
                    {!alone && <Dot />}
                    <Ember text={shown!.artist} changed={isOther('artist')} along>
                      <input
                        aria-label="Artist"
                        placeholder="Artist"
                        value={shown!.artist}
                        onChange={(e) => set('artist', e.target.value)}
                        className={cx(IN_PLACE, isOther('artist') && CHANGED)}
                      />
                    </Ember>
                    <Dot />
                    <LengthInput seconds={shown!.seconds} changed={isOther('seconds')} onChange={(seconds) => set('seconds', seconds)} />
                  </>
                ) : (
                  <>
                    {song.artist && (
                      // With several artists this takes a line of its own, and its dot goes along.
                      <span>
                        {!alone && <Dot />} {song.artist}
                      </span>
                    )}
                    {song.duration && (
                      <span>
                        {(!alone || song.artist) && <Dot />} <Num>{song.duration}</Num>
                      </span>
                    )}
                    <ShareButton what="song" path={songPath(band.slug, numbered(saved))} title={saved.title} className="-my-2.5 ml-auto" />
                  </>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <h1 className={cx('sc-display m-0 text-[clamp(38px,7.6vw,68px)]', doc && 'w-full')}>
                <Ember text={song.title} changed={isOther('title')} words className={cx('transition-colors duration-500', doc ? '!block' : '!inline')}>
                  {doc ? <TitleInput title={song.title} onChange={(title) => set('title', title)} /> : song.title}
                </Ember>
              </h1>
              {isOther('title') && <span className="sc-label -mt-1.5 w-full !text-accent">was {was('title')}</span>}
              {myRoles.length > 0 && !doc && (
                <Chip tone="accent">
                  You:{' '}
                  {myRoles
                    .map((r) => band.roles.find((role) => role.id === r)?.label ?? r)
                    .join(' + ')}
                </Chip>
              )}
            </div>

            {!onStage && (
              <>
                <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-4">
                  <div>
                    <FieldLabel was={was('key')}>Key</FieldLabel>
                    {session && doc ? (
                      <Stepper
                        decreaseLabel="Down a semitone"
                        increaseLabel="Up a semitone"
                        valueLabel="Pick the key"
                        onValue={() => setPicked({ kind: 'key' })}
                        canDecrease={doc.key !== null}
                        canIncrease={doc.key !== null}
                        onDecrease={() => session.change((d) => respell(transposeDoc(d, -1), session.state.get().stored), 'key')}
                        onIncrease={() => session.change((d) => respell(transposeDoc(d, 1), session.state.get().stored), 'key')}
                        highlight={isOther('key')}
                        value={<Ember text={shown!.key ?? 'Pick'} changed={isOther('key')} atOnce />}
                      />
                    ) : (
                      <Stepper
                        decreaseLabel="Down a semitone"
                        increaseLabel="Up a semitone"
                        highlight={transposed}
                        canDecrease={keyOffset > -11}
                        canIncrease={keyOffset < 11}
                        onDecrease={() => setSongPrefs(song.id, { keyOffset: keyOffset - 1 })}
                        onIncrease={() => setSongPrefs(song.id, { keyOffset: keyOffset + 1 })}
                        onReset={transposed ? () => setSongPrefs(song.id, { keyOffset: 0 }) : undefined}
                        value={<Ember text={transposedKey ?? song.key ?? '—'} changed={transposed} atOnce />}
                      />
                    )}
                  </div>

                  <div>
                    <FieldLabel was={was('tempo')}>Tempo</FieldLabel>
                    <TempoControl
                      tempo={tempo}
                      empty={shown ? shown.tempo === null : written === null && songPrefs.tempo === null}
                      differs={differs || isOther('tempo')}
                      onChange={(bpm) => (doc ? set('tempo', bpm) : setSongPrefs(song.id, { tempo: bpm }))}
                      onReset={differs ? () => setSongPrefs(song.id, { tempo: null }) : undefined}
                    />
                  </div>

                  {session && doc ? (
                    <>
                      <label>
                        <FieldLabel was={was('meter')}>Time</FieldLabel>
                        <Ember text={shown!.meter} changed={isOther('meter')} atOnce>
                          <PillSelect aria-label="Time" highlight={isOther('meter')} value={shown!.meter} onChange={(e) => session.change((d) => setMeter(d, e.target.value))}>
                            {[...new Set([shown!.meter, ...METERS])].map((meter) => (
                              <option key={meter}>{meter}</option>
                            ))}
                          </PillSelect>
                        </Ember>
                      </label>
                      <label>
                        <FieldLabel was={FEELS.find(([feel]) => feel === was('feel'))?.[1]}>Feel</FieldLabel>
                        <Ember text={shown!.feel} changed={isOther('feel')} atOnce>
                          <PillSelect aria-label="Feel" highlight={isOther('feel')} value={shown!.feel} onChange={(e) => set('feel', e.target.value)}>
                            {FEELS.map(([feel, label]) => (
                              <option key={feel} value={feel}>
                                {label}
                              </option>
                            ))}
                          </PillSelect>
                        </Ember>
                      </label>
                    </>
                  ) : (
                    <div>
                      <div className="sc-label mb-1.5">Time</div>
                      <div className="sc-num flex h-10 items-center text-[16px] font-semibold">{song.meter}</div>
                    </div>
                  )}

                  <label>
                    <FieldLabel was={was('style') && GROOVES[was('style') as keyof typeof GROOVES]?.label}>Groove</FieldLabel>
                    <Ember text={sound.style} changed={isOther('style')} atOnce>
                      <PillSelect
                        aria-label="Groove"
                        value={sound.style}
                        highlight={doc ? isOther('style') : triedSound.onlyHere.style}
                        onChange={(e) => (doc ? set('style', e.target.value) : triedSound.change({ style: e.target.value }))}
                      >
                        {STYLE_IDS.map((id) => (
                          <option key={id} value={id}>
                            {GROOVES[id].label}
                          </option>
                        ))}
                      </PillSelect>
                    </Ember>
                  </label>

                  <label>
                    <FieldLabel was={was('countIn') && COUNT_INS[Number(was('countIn'))]}>Count-in</FieldLabel>
                    <Ember text={String(sound.countIn)} changed={isOther('countIn')} atOnce>
                      <PillSelect
                        aria-label="Count-in"
                        value={sound.countIn}
                        highlight={doc ? isOther('countIn') : triedSound.onlyHere.countIn}
                        onChange={(e) => (doc ? set('countIn', Number(e.target.value)) : triedSound.change({ countIn: Number(e.target.value) }))}
                      >
                        {COUNT_INS.map((label, bars) => (
                          <option key={bars} value={bars}>
                            {label}
                          </option>
                        ))}
                      </PillSelect>
                    </Ember>
                  </label>
                </div>

                {doc && (
                  <p className="mt-3 text-[13px] font-medium text-signal">
                    You are changing the song for the whole band. They see it when you save.
                    {songPrefs.keyOffset !== 0 && song.key ? ` This is in ${song.key}, and you read it in ${transposedKey} again when you are done.` : ''}
                  </p>
                )}
                {transposed && (
                  <p className="sc-num mt-3 text-[13px] font-medium text-accent">
                    {song.key} → {transposedKey} ({offsetLabel(keyOffset)})
                  </p>
                )}
                {!doc && stories.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void startEditing({ kind: 'review' })}
                    className="sc-tight mt-3.5 flex h-9 items-center gap-2 rounded-full bg-accent-soft px-3.5 text-[13.5px] font-medium text-accent transition-colors hover:bg-accent hover:text-on-accent"
                  >
                    <Pencil size={13} strokeWidth={2.25} />
                    {editing.waiting ? `${count(stories.length)} of yours, saved as soon as there is a connection` : `${count(stories.length)} of yours, not saved yet`}
                  </button>
                )}
                {problem && !doc && (
                  <p role="status" className="mt-3 text-[13px] font-medium text-ink-2">
                    {problem}
                  </p>
                )}
              </>
            )}
          </header>

          {!onStage && (
            <>
              {!doc && <ReadThrough song={saved} isMember={isMember} talking={talking} onTalk={() => setTalking(true)} onDraft={() => void startEditing({ kind: 'review' })} onWrite={() => void startEditing()} />}
              {/* Comes along to the top of the screen, between the way back and the account. */}
              {!unwritten && (
                <div className="pointer-events-none sticky top-2.5 z-30 mb-3 flex justify-center">
                  <Segmented
                    className="pointer-events-auto w-[13rem] max-sm:w-[11.5rem]"
                    value={view}
                    onChange={(nextView) => setPrefs({ view: nextView })}
                    options={[
                      { value: 'singer', label: 'Lyrics' },
                      { value: 'musician', label: 'Chords' },
                    ]}
                  />
                </div>
              )}
              {!unwritten && <ScoreOptions view={view} hasWords={score.lines.length > 0} hasChart={score.bars > 0} editing={isEditing} />}
            </>
          )}

          {unwritten && session && doc && <BlankSheet doc={doc} change={session.change.bind(session)} />}
          {!unwritten && view === 'singer' && score.lines.length === 0 && (
            <div className="pb-8">
              <Empty>Nobody has added the words for this one yet.</Empty>
            </div>
          )}
          {!unwritten && (
            <div {...holding} data-score onClick={letGo} className={cx('flex flex-col', view === 'singer' ? 'gap-9' : 'gap-3.5', now.playing && 'will-change-transform')}>
              {scarsAfter(null)}
              {score.sections.map((section, i) => {
                const shared = {
                  section,
                  perBar: bpb,
                  now: now.section === section.id ? now : null,
                  line: i === lineSection ? now.line : null,
                  picked: picked && 'section' in picked ? picked : null,
                  marks,
                  actions,
                }
                const Section = view === 'singer' ? (
                  <WordsSection
                    {...shared}
                    size={prefs.lyricSize}
                    chords={prefs.chordsInLyrics}
                    dim={!dimmed ? null : i < at ? 'past' : i > at ? 'ahead' : 'here'}
                  />
                ) : (
                  <ChordsSection {...shared} words={prefs.lyricsInChords} />
                )
                return (
                  <Fragment key={section.id}>
                    {/* Shown again for a moment, right below the place where it was. */}
                    {lookedAt === section.id && <Scar id={section.id} label={section.label} back onPeek={() => setPeeking(null)} />}
                    {/* What is on the page does not change while somebody only has a look at it. */}
                    <div inert={peeking !== null}>{Section}</div>
                    {scarsAfter(section.id)}
                  </Fragment>
                )
              })}
            </div>
          )}

          {!unwritten && view === 'musician' && score.bars === 0 && <Empty>Nobody has added chords for this one yet.</Empty>}

          {!onStage && (
            <div inert={peeking !== null}>
              <SongDetails song={song} item={item} memberId={memberId} change={session ? session.change.bind(session) : null} marks={marks} onDelete={() => remove(saved.id)} />
            </div>
          )}
        </Embers>
      </Page>

      <nav ref={dock} data-dock className="safe-b pointer-events-none fixed inset-x-0 bottom-[var(--sc-keyboard,0px)] z-40">
        {/* The page fades out before it reaches the controls. */}
        <div
          aria-hidden
          className="absolute inset-x-0 -top-16 bottom-0 bg-linear-to-t from-bg from-[calc(100%-4.25rem)] to-transparent"
        />
        <BeatGlow tempo={tempo} beatsPerBar={bpb} totalBars={score.bars} />
        <div className="pr-[var(--sc-side)]">
          <div className="pointer-events-auto relative mx-auto max-w-[900px] px-3 pb-3 sm:px-4">
            {sounding.playing && !onStage && !following && (
              <div className="absolute inset-x-0 -top-11 flex justify-center">
                <button
                  type="button"
                  onClick={resume}
                  className="sc-sh-lg sc-tight flex h-9 items-center gap-1.5 rounded-full bg-ink px-4 text-[13.5px] font-medium text-bg"
                >
                  <LocateFixed size={14} strokeWidth={2.25} /> Follow
                </button>
              </div>
            )}
            {isMember && !onStage && !talking && (
              <div className="absolute -top-13 right-4 sm:right-5">
                <TalkButton onOpen={() => setTalking(true)} busy={talk.doing !== null} />
              </div>
            )}
            {session && state ? (
              <EditDock
                editing={editing}
                session={session}
                state={state}
                score={score}
                now={now}
                picked={picked}
                actions={actions}
                hear={hear}
                peek={peek}
                onShow={showChange}
                onBack={stepBack}
                onChords={() => {
                  // Its bars are only on screen there.
                  setPrefs({ view: 'musician' })
                  setPicked({ kind: 'add', after: null })
                }}
                onLeave={stopEditing}
              />
            ) : (
              <>
                {next && item.segue && (
                  <div className="mb-2 flex justify-center">
                    <span className="flex items-center gap-1.5 rounded-full bg-ink px-3 py-1 font-mono text-[12px] font-medium text-bg">
                      <CornerDownRight size={11} strokeWidth={2.25} />
                      straight into {next.song_.title}
                    </span>
                  </div>
                )}
                <SongMap score={score} now={now} picked={null} actions={actions} />
                {onStage ? (
                  <ConcertDock
                    concert={live}
                    written={tempo}
                    ready={score.bars > 0}
                    prev={prev && { title: prev.song_.title, go: () => goto(prev) }}
                    next={next && { title: next.song_.title, go: () => goto(next) }}
                    onLeave={() => setOnStage(false)}
                  />
                ) : (
                  <div className="sc-sh-lg flex items-center gap-1.5 rounded-full bg-card p-2.5 sm:gap-2">
                    <IconButton className={SMALL} onClick={() => goto(prev)} disabled={!prev} aria-label="Previous song" title={prev?.song_.title}>
                      <ChevronLeft size={17} strokeWidth={2.25} />
                    </IconButton>

                    <PlayButton disabled={!song.tempo && !songPrefs.tempo} />

                    <div className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                      <BeatIndicator beatsPerBar={bpb} />
                      <BarCounter totalBars={score.bars} from={!now.playing && now.section ? Math.floor(engine.cue / bpb) + 1 : null} />
                    </div>

                    <IconButton className={SMALL} onClick={() => setSoundOpen(true)} aria-label="Sound" title="Sound">
                      <SlidersHorizontal size={16} strokeWidth={2} />
                    </IconButton>

                    {isMember && (
                      <IconButton
                        className={cx(SMALL, 'relative', editing.opening && 'animate-pulse')}
                        onClick={() => void startEditing()}
                        disabled={editing.opening}
                        aria-label="Edit song"
                        title="Edit song (E)"
                      >
                        <Pencil size={15} strokeWidth={2.25} />
                        {stories.length > 0 && <span aria-hidden className="absolute top-0.5 right-0.5 size-2 rounded-full bg-accent" />}
                      </IconButton>
                    )}

                    <button
                      type="button"
                      onClick={() => setOnStage(true)}
                      aria-label="Concert mode"
                      title="Concert mode: play along with the band (F)"
                      className="sc-tight inline-flex size-9 shrink-0 items-center justify-center gap-1.5 rounded-full bg-sunk text-[14px] font-medium text-ink-2 transition-all duration-200 ease-[var(--ease-smooth)] hover:bg-lift hover:text-ink active:scale-95 sm:h-10 sm:w-auto sm:px-4"
                    >
                      <Spotlight size={17} strokeWidth={2} /> <span className="max-sm:hidden">Concert</span>
                    </button>

                    <IconButton className={SMALL} onClick={() => goto(next)} disabled={!next} aria-label="Next song" title={next?.song_.title}>
                      <ChevronRight size={17} strokeWidth={2.25} />
                    </IconButton>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </nav>

      {question}
      {talking && isMember && !onStage && (
        <TalkPanel song={saved} hands={hands} state={state} stories={stories} peek={peek} onSave={() => void saveFromChat()} onClose={() => setTalking(false)} />
      )}
      <SoundSheet open={soundOpen} onClose={() => setSoundOpen(false)} />
      <AudioWarning />
    </div>
  )
}

/** What a finger tapped does not keep the keyboard, or space would tap it again instead of playing. */
function letGo(event: React.MouseEvent) {
  const focused = document.activeElement
  if (event.detail > 0 && focused instanceof HTMLElement && focused.closest('[data-bar], [data-line], [data-score] button')) focused.blur()
}

const METERS = ['4/4', '3/4', '6/8', '12/8', '2/4', '5/4', '7/8', '9/8']
const FEELS = [['straight', 'Straight'], ['swing', 'Swing'], ['shuffle', 'Shuffle'], ['halftime', 'Half-time'], ['double', 'Double-time']] as const
const SMALL = 'max-sm:!size-9'
/** An input that looks like the text it replaces. */
const IN_PLACE =
  'h-8 min-w-0 rounded-full bg-sunk px-3 text-[16px] tracking-[inherit] text-ink [field-sizing:content] placeholder:text-ink-3 sm:text-[13px]'

const CHANGED = '!bg-accent-soft !text-accent'

/** Counts up with every version of the song that is shown. The same one in another object is none. */
function useVersion(doc: SongDoc | undefined, saved: Song): number {
  const is = useMemo(() => doc ?? docFromSong(saved), [doc, saved])
  const last = useRef({ doc: is, number: 0 })
  if (last.current.doc !== is) last.current = { doc: is, number: last.current.number + (same(last.current.doc, is) ? 0 : 1) }
  return last.current.number
}

/** While editing: what it was, as long as it is not saved. */
function FieldLabel({ was, children }: { was?: string | undefined; children: React.ReactNode }) {
  return (
    <span className="sc-label mb-1.5 block whitespace-nowrap">
      {children}
      {was !== undefined && <span className="text-accent"> · was {was || 'nothing'}</span>}
    </span>
  )
}

function TitleInput({ title, onChange }: { title: string; onChange: (title: string) => void }) {
  const [typed, setTyped] = useTyped(title)
  return (
    <GrowingText
      oneLine
      aria-label="Title"
      maxLength={300}
      value={typed}
      onChange={(next) => {
        setTyped(next)
        if (next.trim()) onChange(next)
      }}
      onDone={() => setTyped(title)}
    />
  )
}

/** `3:45`. Anything else is not taken, and what was there comes back. */
function LengthInput({ seconds, changed, onChange }: { seconds: number | null; changed: boolean; onChange: (seconds: number | null) => void }) {
  const [typed, setTyped] = useTyped(clock(seconds) ?? '')
  return (
    <Ember text={clock(seconds) ?? ''} changed={changed} along>
      <input
        aria-label="Length"
        placeholder="3:45"
        inputMode="numeric"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
        onBlur={() => {
          const match = typed.trim().match(/^(\d{1,2})[:.](\d{2})$/)
          if (!typed.trim()) onChange(null)
          else if (match && Number(match[2]) < 60) onChange(Number(match[1]) * 60 + Number(match[2]))
          else setTyped(clock(seconds) ?? '')
        }}
        className={cx(IN_PLACE, 'w-[4.6rem]', changed && CHANGED)}
      />
    </Ember>
  )
}

/** What each way of reading shows besides itself, and how large. */
function ScoreOptions({
  view,
  hasWords,
  hasChart,
  editing,
}: {
  view: ViewMode
  hasWords: boolean
  hasChart: boolean
  editing: boolean
}) {
  const prefs = usePrefs()
  const size = (by: number) => setPrefs({ lyricSize: Math.min(MAX_SIZE, Math.max(MIN_SIZE, prefs.lyricSize + by)) })
  const other = view === 'singer' ? 'chordsInLyrics' : 'lyricsInChords'
  const label = view === 'singer' ? 'Chords' : 'Lyrics'
  return (
    <div className="mb-5 flex min-h-8 items-center justify-between gap-3">
      <p className="m-0 text-[13px] leading-snug text-ink-3">{hasChart && !editing ? 'Tap anything to go there.' : ''}</p>
      <div className="flex shrink-0 items-center gap-1.5">
        {hasWords && hasChart && (
          <Button size="sm" active={prefs[other]} aria-pressed={prefs[other]} aria-label={`Show ${label.toLowerCase()} too`} onClick={() => setPrefs({ [other]: !prefs[other] })}>
            + {label}
          </Button>
        )}
        {view === 'singer' && hasWords && (
          <>
            <IconButton size="sm" aria-label="Smaller text" disabled={prefs.lyricSize <= MIN_SIZE} onClick={() => size(-3)}>
              <AArrowDown size={15} strokeWidth={2} />
            </IconButton>
            <IconButton size="sm" aria-label="Bigger text" disabled={prefs.lyricSize >= MAX_SIZE} onClick={() => size(3)}>
              <AArrowUp size={15} strokeWidth={2} />
            </IconButton>
          </>
        )}
      </div>
    </div>
  )
}
const MIN_SIZE = 18
const MAX_SIZE = 64

function TempoControl({
  tempo,
  empty,
  differs,
  onChange,
  onReset,
}: {
  tempo: number
  empty: boolean
  differs: boolean
  onChange: (bpm: number) => void
  onReset?: (() => void) | undefined
}) {
  const { tap, taps } = useTapTempo(onChange)

  return (
    <Stepper
      decreaseLabel="Slower"
      increaseLabel="Faster"
      highlight={differs}
      canDecrease={tempo > 30}
      canIncrease={tempo < 300}
      onDecrease={() => onChange(tempo - 1)}
      onIncrease={() => onChange(tempo + 1)}
      {...(onReset ? { onReset } : {})}
      value={<Ember text={empty ? '—' : String(tempo)} changed={differs} atOnce />}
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
  onToggleConcert,
  onStep,
  onEdit,
  onTalk,
  pageScroll,
}: {
  onPrev: () => void
  onNext: () => void
  onToggleAudio: () => void
  onToggleConcert: () => void
  /** Next to a live band, a pedal says that the next section begins. */
  onStep: ((by: 1 | -1) => void) | undefined
  onEdit: (() => void) | undefined
  onTalk: (() => void) | undefined
  pageScroll: boolean
}) {
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (event.defaultPrevented || (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return
      if (event.metaKey || event.ctrlKey || event.altKey) return

      const step = { PageDown: 1, ArrowDown: 1, PageUp: -1, ArrowUp: -1 }[event.key]
      if (onStep && step) {
        event.preventDefault()
        return onStep(step as 1 | -1)
      }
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
          onToggleConcert()
          break
        case 'e':
        case 'E':
          onEdit?.()
          break
        case '/':
          event.preventDefault()
          onTalk?.()
          break
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onPrev, onNext, onToggleAudio, onToggleConcert, onStep, onEdit, onTalk, pageScroll])
}
