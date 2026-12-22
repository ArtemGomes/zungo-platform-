import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { PublicHostPage } from './HostPage'
import { applyCachedTheme } from './boot'

// /p/<адреса> — сторінка ведучого для замовника, окремо від основного сайту.
const hostSlug = window.location.pathname.match(/^\/p\/([a-z0-9-]+)\/?$/)?.[1]

if (!hostSlug) applyCachedTheme()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {hostSlug ? <PublicHostPage slug={hostSlug} /> : <App />}
  </StrictMode>,
)
