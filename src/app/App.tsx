import { useLayoutEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import { Atmosphere } from '@/design/dust/Atmosphere'
import { AccountScreen } from '@/features/account/AccountScreen'
import { JoinScreen } from '@/features/account/JoinScreen'
import { OpenBand } from '@/features/band/OpenBand'
import { DiscoverScreen } from '@/features/people/DiscoverScreen'
import { Members } from '@/features/people/Members'
import { SetlistScreen } from '@/features/setlist/SetlistScreen'
import { SongScreen } from '@/features/song/SongScreen'
import { WelcomeScreen } from '@/features/welcome/WelcomeScreen'
import { Home } from '@/routes/Home'
import { NotFound } from '@/routes/NotFound'
import { PrintScreen } from '@/routes/PrintScreen'
import { AtAddress } from './AtAddress'
import { Panels } from './Panels'
import { UpdatePrompt } from './UpdatePrompt'

export function App() {
  return (
    <BrowserRouter>
      <Atmosphere />
      <FromTheTop />
      <Pages />
      <Panels />
      <UpdatePrompt />
    </BrowserRouter>
  )
}

function Pages() {
  const { pathname, search, hash } = useLocation()
  // Where bands and people were before they had addresses of their own. What
  // people have saved and sent keeps working. Not a route: `/bands/<band>/<event>`
  // would be read as a song of somebody at `/bands`.
  const [, before] = /^\/(?:bands|people)(\/.+)$/.exec(pathname) ?? []
  if (before) return <Navigate to={{ pathname: before, search, hash }} replace />
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/welcome" element={<WelcomeScreen />} />
      <Route path="/join" element={<JoinScreen />} />
      <Route path="/account" element={<AccountScreen />} />
      <Route element={<Members />}>
        <Route path="/discover" element={<DiscoverScreen />} />
      </Route>
      <Route path="/bands" element={<Navigate to="/discover" replace />} />
      <Route path="/people" element={<Navigate to="/discover" replace />} />
      <Route path="/:address" element={<AtAddress />}>
        <Route element={<OpenBand />}>
          <Route path="songs" element={<Navigate to="..?tab=songs" relative="path" replace />} />
          <Route path=":concertSlug" element={<SetlistScreen />} />
          {/* Static segment before the dynamic one so "print" is not read as a song id. */}
          <Route path=":concertSlug/print" element={<PrintScreen />} />
          <Route path=":concertSlug/:songId" element={<SongScreen />} />
          {/* Where editing was a page of its own. */}
          <Route path=":concertSlug/:songId/edit" element={<Navigate to="..?edit" relative="path" replace />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}

/** A page that somebody opens begins at its top. On the way back, the browser finds the place they left. */
function FromTheTop() {
  const { pathname } = useLocation()
  const way = useNavigationType()
  useLayoutEffect(() => {
    if (way !== 'POP') window.scrollTo(0, 0)
  }, [pathname, way])
  return null
}
