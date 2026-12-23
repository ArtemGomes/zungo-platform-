import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { PublicHostPage } from './HostPage'
import { TimingPage } from './Timing'
import { FormSample } from './DjForms'
import { applyCachedTheme } from './boot'

// /p/<адреса> — сторінка ведучого для замовника, окремо від основного сайту.
const hostSlug = window.location.pathname.match(/^\/p\/([a-z0-9-]+)\/?$/)?.[1]

// /t/<код> — таймінг свята за посиланням.
const timingToken = window.location.pathname.match(/^\/t\/([A-Za-z0-9]+)\/?$/)?.[1]

// /a/pryklad — пробна анкета замовника діджея; справжні анкети /a/<код> віддає public/dj/form.html.
const formSample = /^\/a\/pryklad\/?$/.test(window.location.pathname)

if (!hostSlug && !timingToken && !formSample) applyCachedTheme()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {hostSlug ? <PublicHostPage slug={hostSlug} /> : timingToken ? <TimingPage token={timingToken} /> : formSample ? <FormSample /> : <App />}
  </StrictMode>,
)
