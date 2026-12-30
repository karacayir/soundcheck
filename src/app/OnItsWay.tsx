import { GhostPage } from '@/design/Ghost'
import { Page, PageAir, PageHead, TopBar } from './Shell'

/** Nobody knows yet whether there is anything here. With a problem, nobody can find out. */
export function OnItsWay({ problem }: { problem?: string }) {
  return (
    <>
      <TopBar />
      <PageAir />
      <Page>{problem ? <PageHead title="Not right now." lead={problem} /> : <GhostPage />}</Page>
    </>
  )
}
