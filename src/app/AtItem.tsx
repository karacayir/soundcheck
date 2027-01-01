import { useMemo } from 'react'
import { useLocation, useParams } from 'react-router-dom'
import { useContent } from '@/content'
import { whatIsAt } from '@/content/at'
import { SetlistScreen } from '@/features/setlist/SetlistScreen'
import { SongScreen } from '@/features/song/SongScreen'
import { PrintScreen } from '@/routes/PrintScreen'
import { Lost } from './Lost'
import { Onward } from './Onward'

/**
 * Everything below a band: an event, a setlist, a song, or a song in one of the
 * two. A number says only which one it is, and not what it is.
 */
export function AtItem({ print = false }: { print?: boolean }) {
  const { item = '', song } = useParams()
  const { pathname, search, hash } = useLocation()
  const content = useContent()
  const here = useMemo(() => whatIsAt(content, item, song), [content, item, song])

  if (!here) return <Lost key={pathname} />
  // There is nothing to print for somebody who may not see it. The event itself says why.
  const paper = print && !here.song && !here.concert.setlistHidden
  const path = paper ? `${here.path}/print` : here.path
  return (
    <>
      {/* The page stays while its address changes: this also happens when a song that was just added gets its number. */}
      {path !== pathname && <Onward to={{ pathname: path, search, hash }} />}
      {paper ? <PrintScreen concert={here.concert} /> : here.song ? <SongScreen here={here} song={here.song} /> : <SetlistScreen here={here} />}
    </>
  )
}
