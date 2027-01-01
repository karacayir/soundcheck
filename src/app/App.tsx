import { useLayoutEffect, useRef } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import { Atmosphere } from '@/design/dust/Atmosphere'
import { AccountScreen } from '@/features/account/AccountScreen'
import { JoinScreen } from '@/features/account/JoinScreen'
import { OpenBand } from '@/features/band/OpenBand'
import { DiscoverScreen } from '@/features/people/DiscoverScreen'
import { Members } from '@/features/people/Members'
import { WelcomeScreen } from '@/features/welcome/WelcomeScreen'
import { Home } from '@/routes/Home'
import { NotFound } from '@/routes/NotFound'
import { AtAddress } from './AtAddress'
import { AtItem } from './AtItem'
import type { STAYS } from './Onward'
import { Note } from './Note'
import { Panels } from './Panels'
import { UpdatePrompt } from './UpdatePrompt'

export function App() {
  return (
    <BrowserRouter>
      <Atmosphere />
      <FromTheTop />
      <Pages />
      <Note />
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
          <Route path=":item" element={<AtItem />} />
          <Route path=":item/print" element={<AtItem print />} />
          <Route path=":item/:song" element={<AtItem />} />
          {/* Where editing was a page of its own. */}
          <Route path=":item/:song/edit" element={<Navigate to="..?edit" relative="path" replace />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}

/** A page that somebody opens begins at its top. On the way back, the browser finds the place they left. */
function FromTheTop() {
  const { pathname, state } = useLocation()
  const way = useNavigationType()
  const was = useRef('')
  useLayoutEffect(() => {
    // What comes after the ? is a tab, or whether somebody is editing.
    if (was.current === pathname) return
    was.current = pathname
    if (way !== 'POP' && !(state as Partial<typeof STAYS> | null)?.stays) window.scrollTo(0, 0)
  })
  return null
}
