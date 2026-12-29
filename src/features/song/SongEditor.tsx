import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Page, PageHead, TopBar } from '@/app/Shell'
import { useContent } from '@/content'
import type { SongRow } from '@/content/from-database'
import { refreshContent } from '@/content/sync'
import { Field, Input, Problem, Select, TextArea } from '@/design/form'
import { Button, Callout, IconButton, SectionHead } from '@/design/primitives'
import { useAccount } from '@/features/account/account'
import { GROOVES, STYLE_IDS } from '@/features/audio/grooves'
import { isCompound } from '@/features/music/chart'
import { explain, supabase } from '@/lib/backend'
import { NotFound } from '@/routes/NotFound'
import { COUNT_INS } from './sound'
import { draftFromRow, newSection, problemWith, rowFromDraft, type SectionDraft, type SongDraft } from './edit'

const FEELS = ['straight', 'swing', 'shuffle', 'halftime', 'double']

type TextKey = Exclude<keyof SongDraft, 'sections'>

export function SongEditor() {
  const { bandSlug, concertSlug, songId } = useParams()
  const { band, songs, remote } = useContent()
  const account = useAccount()
  const navigate = useNavigate()
  const [loaded, setLoaded] = useState<{ row: SongRow; lyricsVersion: number | null } | null>(null)
  const [draft, setDraft] = useState<SongDraft | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  const id = songId ? remote?.songs[songId] : undefined
  const title = songId ? songs[songId]?.title : undefined
  const canEdit = Boolean(account.membership)
  const back = `/bands/${bandSlug}/${concertSlug}/${songId}`

  // Straight from the database, never the copy on the device: an edit has to
  // start from the newest version or it would be refused on saving.
  useEffect(() => {
    if (!id || !canEdit) return
    let stale = false
    void (async () => {
      const db = await supabase()
      const [song, lyrics] = await Promise.all([
        db.from('songs').select('*').eq('id', id).single(),
        db.from('song_lyrics').select('body, version').eq('song_id', id).maybeSingle(),
      ])
      if (stale) return
      if (song.error || lyrics.error) return setProblem(explain(song.error ?? lyrics.error))
      setLoaded({ row: song.data, lyricsVersion: lyrics.data?.version ?? null })
      setDraft(draftFromRow(song.data, lyrics.data?.body ?? ''))
    })()
    return () => {
      stale = true
    }
  }, [id, canEdit])

  if (bandSlug !== band.slug || !title) return <NotFound />

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!draft || !loaded) return
    const wrong = problemWith(draft)
    if (wrong) return setProblem(wrong)
    setBusy(true)
    setProblem('')
    try {
      const { error } = await (await supabase()).rpc('save_song', {
        song: loaded.row.id,
        base_version: loaded.row.version,
        fields: rowFromDraft(draft, loaded.row),
        lyrics: draft.lyrics,
        base_lyrics_version: loaded.lyricsVersion ?? undefined,
      })
      if (error) throw error
      await refreshContent().catch(() => {})
      navigate(back, { replace: true })
    } catch (error) {
      setProblem(explain(error))
      setBusy(false)
    }
  }

  const text = (key: TextKey) => ({
    value: draft?.[key] ?? '',
    onChange: (e: { target: { value: string } }) => setDraft((d) => d && { ...d, [key]: e.target.value }),
  })
  const setSections = (change: (sections: SectionDraft[]) => SectionDraft[]) =>
    setDraft((d) => d && { ...d, sections: change(d.sections) })

  return (
    <>
      <TopBar back={back} backLabel={title} title="Edit" />
      <Page>
        <PageHead title={`Edit ${title}`} />

        {!canEdit && account.status !== 'loading' && (
          <Callout>Only the band can edit songs. Sign in from the button at the top right.</Callout>
        )}
        {!draft && <Problem>{problem}</Problem>}

        {draft && (
          <form className="flex flex-col gap-10" onSubmit={(e) => void save(e)}>
            <section className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <Field label="Title" className="col-span-2 sm:col-span-3">
                <Input maxLength={300} {...text('title')} />
              </Field>
              <Field label="Artist" className="col-span-2 sm:col-span-3">
                <Input {...text('artist')} />
              </Field>
              <Field label="Key">
                <Input maxLength={20} placeholder="F#m" {...text('key')} />
              </Field>
              <Field label="Time">
                <Input placeholder="4/4" {...text('meter')} />
              </Field>
              <Field label="Tempo" hint={isCompound(draft.meter) && 'Of the dotted beats: two to a bar of 6/8.'}>
                <Input inputMode="numeric" placeholder="120" {...text('tempo')} />
              </Field>
              <Field label="Length">
                <Input placeholder="3:45" {...text('duration')} />
              </Field>
              <Field label="Feel">
                <Select {...text('feel')}>
                  {FEELS.map((feel) => (
                    <option key={feel}>{feel}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Groove">
                <Select {...text('style')}>
                  {STYLE_IDS.map((style) => (
                    <option key={style} value={style}>
                      {GROOVES[style].label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Count-in">
                <Select {...text('countIn')}>
                  {COUNT_INS.map((label, bars) => (
                    <option key={bars} value={bars}>
                      {label}
                    </option>
                  ))}
                </Select>
              </Field>
            </section>

            <section>
              <SectionHead title="Chords">
                A | starts a new bar. Two chords share a bar: | C F |. Same bar again: %. No chord: N.C.
              </SectionHead>
              <div className="flex flex-col gap-3">
                {draft.sections.map((section, i) => {
                  const set = (patch: Partial<SectionDraft>) =>
                    setSections((all) => all.map((s, j) => (j === i ? { ...s, ...patch } : s)))
                  const move = (to: number) =>
                    setSections((all) => {
                      const next = [...all]
                      next.splice(to, 0, ...next.splice(i, 1))
                      return next
                    })
                  const name = section.label || 'new section'
                  return (
                    <div key={section.id} className="sc-card flex flex-col gap-3 p-4">
                      <div className="flex items-end gap-2">
                        <Field label="Section" className="min-w-0 flex-1">
                          <Input
                            className="!bg-bg"
                            placeholder="Verse"
                            value={section.label}
                            onChange={(e) => set({ label: e.target.value })}
                          />
                        </Field>
                        <Field label="Times" className="w-16">
                          <Input
                            className="!bg-bg"
                            inputMode="numeric"
                            value={section.repeat}
                            onChange={(e) => set({ repeat: e.target.value })}
                          />
                        </Field>
                      </div>
                      {section.chords === null ? (
                        <p className="m-0 text-[14px] text-ink-2">
                          These bars use notation this form cannot show yet. They are kept as they are.
                        </p>
                      ) : (
                        <Input
                          className="sc-num !bg-bg"
                          aria-label={`Chords for ${name}`}
                          placeholder="| Am | C F | Am | C G |"
                          value={section.chords}
                          onChange={(e) => set({ chords: e.target.value })}
                        />
                      )}
                      <Input
                        className="!bg-bg"
                        aria-label={`Cue for ${name}`}
                        placeholder="Cue, e.g. Drums out"
                        value={section.cue}
                        onChange={(e) => set({ cue: e.target.value })}
                      />
                      <div className="flex gap-1.5">
                        <IconButton size="sm" aria-label={`Move ${name} up`} disabled={i === 0} onClick={() => move(i - 1)}>
                          <ArrowUp size={15} />
                        </IconButton>
                        <IconButton
                          size="sm"
                          aria-label={`Move ${name} down`}
                          disabled={i === draft.sections.length - 1}
                          onClick={() => move(i + 1)}
                        >
                          <ArrowDown size={15} />
                        </IconButton>
                        <IconButton
                          size="sm"
                          className="ml-auto"
                          aria-label={`Remove ${name}`}
                          onClick={() => setSections((all) => all.filter((_, j) => j !== i))}
                        >
                          <Trash2 size={15} />
                        </IconButton>
                      </div>
                    </div>
                  )
                })}
                <Button className="self-start" onClick={() => setSections((all) => [...all, newSection(all)])}>
                  <Plus size={15} /> Add section
                </Button>
              </div>
            </section>

            <section>
              <SectionHead title="Lyrics">
                Put headings in brackets: [Verse 1]. Chords can go inline: I want your [Am]ugly. Only the band sees these.
              </SectionHead>
              <TextArea rows={14} aria-label="Lyrics" {...text('lyrics')} />
            </section>

            <section className="flex flex-col gap-4">
              <Field label="Coming in">
                <Input {...text('transitionIn')} />
              </Field>
              <Field label="Going out">
                <Input {...text('transitionOut')} />
              </Field>
              <Field label="Notes">
                <TextArea rows={4} {...text('notes')} />
              </Field>
            </section>

            <div className="sticky bottom-0 -mx-5 flex flex-wrap items-center gap-3 bg-bg/90 px-5 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
              <Button type="submit" variant="solid" disabled={busy}>
                Save
              </Button>
              <Button variant="quiet" onClick={() => navigate(back)}>
                Cancel
              </Button>
              <Problem>{problem}</Problem>
            </div>
          </form>
        )}
      </Page>
    </>
  )
}
