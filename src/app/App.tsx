import { useLayoutEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import { BAND_SLUG } from '@/content'
import { Atmosphere } from '@/design/dust/Atmosphere'
import { AccountScreen } from '@/features/account/AccountScreen'
import { JoinScreen } from '@/features/account/JoinScreen'
import { BandScreen } from '@/features/band/BandScreen'
import { OpenBand } from '@/features/band/OpenBand'
import { DiscoverScreen } from '@/features/people/DiscoverScreen'
import { Members } from '@/features/people/Members'
import { ProfileScreen } from '@/features/people/ProfileScreen'
import { SetlistScreen } from '@/features/setlist/SetlistScreen'
import { SongScreen } from '@/features/song/SongScreen'
import { WelcomeScreen } from '@/features/welcome/WelcomeScreen'
import { Home } from '@/routes/Home'
import { NotFound } from '@/routes/NotFound'
import { PrintScreen } from '@/routes/PrintScreen'
import { Panels } from './Panels'
import { UpdatePrompt } from './UpdatePrompt'

export function App() {
  return (
    <BrowserRouter>
      <Atmosphere />
      <FromTheTop />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/welcome" element={<WelcomeScreen />} />
        <Route path="/join" element={<JoinScreen />} />
        <Route path="/account" element={<AccountScreen />} />
        <Route element={<Members />}>
          <Route path="/discover" element={<DiscoverScreen />} />
          <Route path="/people/:handle" element={<ProfileScreen />} />
        </Route>
        <Route path="/bands" element={<Navigate to="/discover" replace />} />
        <Route path="/bands/:bandSlug" element={<OpenBand />}>
          <Route index element={<BandScreen />} />
          <Route path="songs" element={<Navigate to="..?tab=songs" relative="path" replace />} />
          <Route path=":concertSlug" element={<SetlistScreen />} />
          {/* Static segment before the dynamic one so "print" is not read as a song id. */}
          <Route path=":concertSlug/print" element={<PrintScreen />} />
          <Route path=":concertSlug/:songId" element={<SongScreen />} />
          {/* Where editing was a page of its own. */}
          <Route path=":concertSlug/:songId/edit" element={<Navigate to="..?edit" relative="path" replace />} />
        </Route>
        {/* The old flat URLs people may have bookmarked. */}
        <Route path={`/${BAND_SLUG}/*`} element={<LegacyRedirect />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      <Panels />
      <UpdatePrompt />
    </BrowserRouter>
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

/** `/funky-monkey/february/...` → `/bands/funky-monkey/february/...` */
function LegacyRedirect() {
  const path = window.location.pathname.replace(/^\//, '')
  return <Navigate to={`/bands/${path}`} replace />
}
