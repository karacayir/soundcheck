import { useLayoutEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import { BAND_SLUG } from '@/content'
import { AccountScreen } from '@/features/account/AccountScreen'
import { JoinScreen } from '@/features/account/JoinScreen'
import { SetlistScreen } from '@/features/setlist/SetlistScreen'
import { SongScreen } from '@/features/song/SongScreen'
import { BandScreen } from '@/routes/BandScreen'
import { BandsScreen } from '@/routes/BandsScreen'
import { Landing } from '@/routes/Landing'
import { NotFound } from '@/routes/NotFound'
import { PrintScreen } from '@/routes/PrintScreen'
import { Veil } from '@/design/dust/Veil'
import { UpdatePrompt } from './UpdatePrompt'

export function App() {
  return (
    <BrowserRouter>
      <FromTheTop />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/account" element={<AccountScreen />} />
        <Route path="/join" element={<JoinScreen />} />
        <Route path="/bands" element={<BandsScreen />} />
        <Route path="/bands/:bandSlug" element={<BandScreen />} />
        <Route path="/bands/:bandSlug/:concertSlug" element={<SetlistScreen />} />
        {/* Static segment before the dynamic one so "print" is not read as a song id. */}
        <Route path="/bands/:bandSlug/:concertSlug/print" element={<PrintScreen />} />
        <Route path="/bands/:bandSlug/:concertSlug/:songId" element={<SongScreen />} />
        {/* Where editing was a page of its own. */}
        <Route path="/bands/:bandSlug/:concertSlug/:songId/edit" element={<Navigate to="..?edit" relative="path" replace />} />
        {/* The old flat URLs people may have bookmarked. */}
        <Route path={`/${BAND_SLUG}`} element={<Navigate to={`/bands/${BAND_SLUG}`} replace />} />
        <Route
          path={`/${BAND_SLUG}/:concertSlug/*`}
          element={<LegacyRedirect />}
        />
        <Route path={`/${BAND_SLUG}/:concertSlug`} element={<LegacyRedirect />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      <UpdatePrompt />
      <Veil />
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
