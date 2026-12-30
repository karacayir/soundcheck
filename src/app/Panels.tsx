import { useStore } from '@/lib/store'
import { NewBand } from '@/features/band/NewBand'
import { InviteSomebody } from '@/features/people/InviteSomebody'
import { closePanel, panelStore } from './panels'

export function Panels() {
  const panel = useStore(panelStore)
  return (
    <>
      <InviteSomebody open={panel === 'invite'} onClose={closePanel} />
      <NewBand open={panel === 'band'} onClose={closePanel} />
    </>
  )
}
