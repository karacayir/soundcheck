import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './design/fonts.css'
import './design/tokens.css'
import { App } from './app/App'
import { keepContentFresh } from './content/sync'
import { installDustTiles } from './design/dust/tiles'
import { loadAccount } from './features/account/account'

installDustTiles()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// After the first paint: neither may hold up the screen.
keepContentFresh()
void loadAccount()
window.addEventListener('online', () => void loadAccount())
