import { ArrowRight, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useContent } from '@/content'
import { Page, PageAura, PageHead, TopBar } from '@/app/Shell'
import { Button, Chip, SectionHead, Stats } from '@/design/primitives'
import { useAccount } from '@/features/account/account'
import { PeopleSheet } from '@/features/account/PeopleSheet'
import { ShowRiver } from '@/features/setlist/ShowRiver'
import { NotFound } from './NotFound'

export function BandScreen() {
  const { bandSlug } = useParams()
  const { band, concerts, fullName, roleById, setlistItems } = useContent()
  const { membership } = useAccount()
  const [peopleOpen, setPeopleOpen] = useState(false)
  if (bandSlug !== band.slug) return <NotFound />

  const roster = band.roles.map((role) => ({
    role,
    members: band.members.filter((m) => m.roles.includes(role.id)),
  }))

  return (
    <>
      <TopBar back="/bands" backLabel="Bands" title={band.name} />
      <PageAura />

      <Page>
        <PageHead
          title={band.name}
          lead={band.tagline}
          kicker={
            <>
              <span>{band.members.length} members</span>
              <span className="text-ink-3/50">·</span>
              <span>
                {concerts.length} concert{concerts.length === 1 ? '' : 's'}
              </span>
            </>
          }
        />

        <section className="pb-12">
          <SectionHead title="Shows">
            Each show keeps its own running order and its own lineup.
          </SectionHead>

          <div className="flex flex-col gap-3">
            {concerts.map((concert) => {
              const items = setlistItems(concert)
              const count = items.filter((i) => i.kind === 'song').length
              const breaks = items.length - count
              return (
                <Link
                  key={concert.slug}
                  to={`/bands/${band.slug}/${concert.slug}`}
                  className="sc-card sc-card-hover group relative flex items-center gap-4 overflow-hidden p-6 pb-28"
                >
                  <ShowRiver concert={concert} className="absolute inset-x-0 bottom-2 h-28 w-full" />
                  <div className="relative min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="m-0 text-[26px] leading-tight">{concert.title}</h3>
                      {concert.date ? <Chip>{concert.date}</Chip> : <Chip>Date to be confirmed</Chip>}
                    </div>
                    <p className="m-0 mt-0.5 text-[14px] text-ink-2">
                      {count} songs
                      {breaks > 0 && `, ${breaks} break`}
                      {concert.venue && ` · ${concert.venue}`}
                    </p>
                  </div>
                  <ArrowRight
                    size={18}
                    strokeWidth={2}
                    className="shrink-0 text-ink-3 transition-transform duration-200 ease-[var(--ease-smooth)] group-hover:translate-x-0.5"
                  />
                </Link>
              )
            })}
          </div>
        </section>

        <section>
          <SectionHead
            title="The band"
            action={
              membership?.access === 'owner' && (
                <Button size="sm" onClick={() => setPeopleOpen(true)}>
                  <UserPlus size={14} strokeWidth={2.25} /> Invite
                </Button>
              )
            }
          >
            Who can cover what. Lineups are set per show.
          </SectionHead>

          <div
            className="mb-3 grid gap-3"
            style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }}
          >
            {roster.map(({ role, members }) => (
              <div key={role.id} className="sc-card p-4">
                <div className="sc-label mb-2.5 !text-accent">
                  {roleById.get(role.id)?.label ?? role.id}
                </div>
                <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                  {members.map((m) => (
                    <li key={m.id} className="sc-tight text-[15px] font-medium">
                      {fullName(m.id)}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <Stats
            items={[
              { label: 'Members', value: band.members.length },
              { label: 'Roles', value: band.roles.length },
              { label: 'Shows', value: concerts.length },
            ]}
          />
        </section>
      </Page>

      {membership?.access === 'owner' && (
        <PeopleSheet open={peopleOpen} onClose={() => setPeopleOpen(false)} />
      )}
    </>
  )
}
