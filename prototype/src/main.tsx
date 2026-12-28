import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { lazy, Suspense } from 'react'

const classic = location.search.includes('classic')
const App = lazy(() => classic
  ? import('./style.css').then(() => import('./App'))
  : import('./prototype/Studio'))

createRoot(document.getElementById('root')!).render(
  <StrictMode><Suspense><div className={classic?'mira-home':undefined}><App /></div></Suspense></StrictMode>
)
