import { useEffect, useState } from 'react'
import { api } from './api'
import { PLAN_KINDS } from './access'

// Людина прийшла від кнопки «Оплатити»: після листа повертаємо її до вибраного тарифу.
const signInHref = (plan) => (PLAN_KINDS.includes(plan) ? `#checkout?plan=${plan}` : '#account')

const titles = {
  login: 'Вхід до Event Space',
  register: 'Створити акаунт',
  recovery: 'Відновлення доступу',
}

export function AccountPage({ notice, onAuth, plan }) {
  const [mode, setMode] = useState('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [promo, setPromo] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)
  const [needsVerify, setNeedsVerify] = useState(false)
  const [devices, setDevices] = useState(null) // увійшли вже на двох пристроях: список, з якого обрати, де вийти

  const [invited, setInvited] = useState(false) // реєстрацію буде зараховано ведучому, за чиїм посиланням прийшла людина
  useEffect(() => {
    let alive = true
    api('/api/referrals/current').then((r) => { if (alive && r.ok) setInvited(r.data.active) })
    return () => { alive = false }
  }, [])

  function switchMode(next) {
    setMode(next)
    setMessage(null)
    setNeedsVerify(false)
    setDevices(null)
  }

  async function submit(event, replace) {
    event.preventDefault()
    setBusy(true)
    setMessage(null)
    setNeedsVerify(false)
    let result
    if (mode === 'login') result = await api('/api/auth/login', { method: 'POST', retry: true, body: { email, password, replace } })
    else if (mode === 'register') result = await api('/api/auth/register', { method: 'POST', retry: true, body: { name, email, password, plan, promo } })
    else result = await api('/api/auth/forgot-password', { method: 'POST', retry: true, body: { email, plan } })
    setBusy(false)

    if (result.data.code === 'DEVICE_LIMIT') { setDevices(result.data.devices); return }
    setDevices(null)
    if (!result.ok) {
      setMessage({ type: 'error', text: result.data.error || 'Щось пішло не так. Спробуйте ще раз.' })
      if (result.data.code === 'EMAIL_NOT_VERIFIED') setNeedsVerify(true)
      return
    }
    if (mode === 'login') {
      onAuth(result.data.user)
      return
    }
    setPassword('')
    setMessage({ type: 'success', text: result.data.message })
  }

  async function resend() {
    setBusy(true)
    const result = await api('/api/auth/resend-verification', { method: 'POST', retry: true, body: { email, plan } })
    setBusy(false)
    setNeedsVerify(false)
    setMessage(result.ok ? { type: 'success', text: result.data.message } : { type: 'error', text: result.data.error })
  }

  if (devices) return (
    <main className="account-page">
      <section className="account-card">
        <span className="eyebrow">Event Space</span>
        <h1>Де вийти?</h1>
        <p className="page-intro">В акаунті можна бути на двох пристроях одночасно. Оберіть, на якому вийти, щоб увійти тут.</p>
        <ul className="device-list">
          {devices.map((d) => (
            <li key={d.id}>
              <div><strong>{d.name}</strong><span>{d.game ? `Зараз веде гру «${d.game}»` : `На сайті востаннє ${new Date(d.lastSeenAt).toLocaleString('uk-UA', { dateStyle: 'medium', timeStyle: 'short' })}`}</span></div>
              <button className="small-button" type="button" disabled={busy} onClick={(event) => submit(event, d.id)}>Вийти там</button>
            </li>
          ))}
        </ul>
        <p className="device-note">Не впізнаєте пристрій? Увійдіть і змініть пароль: це виведе з акаунта всі інші пристрої.</p>
        <button className="text-button" type="button" onClick={() => setDevices(null)}>← Назад до входу</button>
      </section>
    </main>
  )

  return (
    <main className="account-page">
      <section className="account-card">
        <span className="eyebrow">Event Space</span>
        <h1>{titles[mode]}</h1>
        {notice && mode === 'login' && <p className="page-intro">{notice}</p>}
        {mode !== 'recovery' && <div className="account-tabs">
          <button type="button" aria-pressed={mode === 'login'} onClick={() => switchMode('login')}>Увійти</button>
          <button type="button" aria-pressed={mode === 'register'} onClick={() => switchMode('register')}>Реєстрація</button>
        </div>}
        {mode === 'recovery' && <p className="page-intro">Вкажіть пошту, і ми надішлемо посилання для створення нового пароля.</p>}
        <form className="preview-fields" onSubmit={submit}>
          {mode === 'register' && <label>Ім’я
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ваше ім’я" maxLength={40} autoComplete="name" required />
          </label>}
          <label>Електронна пошта
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" autoComplete="email" required />
          </label>
          {mode !== 'recovery' && <label>Пароль
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === 'register' ? 'Щонайменше 8 символів' : 'Пароль'}
              minLength={mode === 'register' ? 8 : undefined} maxLength={72} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} required />
          </label>}
          {mode === 'register' && <label>Промокод, якщо є
            <input value={promo} onChange={(e) => setPromo(e.target.value)} maxLength={60} autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-describedby="promo-hint" />
            <small id="promo-hint">Спрацює, щойно ви підтвердите пошту.</small>
          </label>}
          {mode === 'register' && invited && <p className="device-note">Ви прийшли за посиланням нашого партнера. Він побачить ваше ім’я, частину пошти й куплені тарифи та отримає від нас відсоток. Ваша ціна від цього не змінюється. <a className="note-link" href="#privacy">Докладніше</a></p>}
          {message && <p className={`form-message ${message.type}`} role={message.type === 'error' ? 'alert' : 'status'}>{message.text}</p>}
          {needsVerify && <button className="small-button" type="button" onClick={resend} disabled={busy}>Надіслати лист ще раз</button>}
          <button className="primary-button" type="submit" disabled={busy}>
            {busy ? 'Зачекайте…' : mode === 'recovery' ? 'Надіслати лист' : mode === 'register' ? 'Створити акаунт' : 'Увійти'}
          </button>
        </form>
        {mode === 'login' && <button className="text-button" type="button" onClick={() => switchMode('recovery')}>Забули пароль?</button>}
        {mode === 'recovery' && <button className="text-button" type="button" onClick={() => switchMode('login')}>← Назад до входу</button>}
      </section>
    </main>
  )
}

// React StrictMode runs effects twice in development; the link is single-use,
// so remember the request per token instead of sending it twice.
const verifyRequests = new Map()
function verifyOnce(token) {
  if (!verifyRequests.has(token)) {
    verifyRequests.set(token, api('/api/auth/verify-email', { method: 'POST', body: { token } }))
  }
  return verifyRequests.get(token)
}

export function VerifyEmailPage({ token, plan }) {
  const [result, setResult] = useState(null)
  useEffect(() => {
    if (!token) return undefined
    let active = true
    verifyOnce(token).then((response) => { if (active) setResult(response) })
    return () => { active = false }
  }, [token])
  const state = !token ? { ok: false, data: { error: 'Посилання недійсне' } } : result
  return (
    <main className="account-page">
      <section className="account-card">
        <span className="eyebrow">Event Space</span>
        <h1>Підтвердження пошти</h1>
        {!state && <p className="page-intro" role="status">Перевіряємо посилання…</p>}
        {state && <p className={`form-message ${state.ok ? 'success' : 'error'}`} role="status">{state.ok ? state.data.message : state.data.error}</p>}
        {state && <a className="small-button panel-link" href={signInHref(plan)}>{!state.ok ? 'До входу →' : PLAN_KINDS.includes(plan) ? 'Увійти й оплатити →' : 'Увійти →'}</a>}
      </section>
    </main>
  )
}

export function ResetPasswordPage({ token, plan }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(token ? null : { type: 'error', text: 'Посилання недійсне' })
  const [done, setDone] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    const result = await api('/api/auth/reset-password', { method: 'POST', body: { token, password } })
    setBusy(false)
    if (result.ok) setDone(true)
    setMessage({ type: result.ok ? 'success' : 'error', text: result.ok ? result.data.message : result.data.error })
  }

  return (
    <main className="account-page">
      <section className="account-card">
        <span className="eyebrow">Event Space</span>
        <h1>Новий пароль</h1>
        {!done && token && <form className="preview-fields" onSubmit={submit}>
          <label>Новий пароль
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Щонайменше 8 символів"
              minLength={8} maxLength={72} autoComplete="new-password" required />
          </label>
          {message && <p className={`form-message ${message.type}`} role="alert">{message.text}</p>}
          <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Зачекайте…' : 'Зберегти пароль'}</button>
        </form>}
        {(done || !token) && message && <p className={`form-message ${message.type}`} role="status">{message.text}</p>}
        {(done || !token) && <a className="small-button panel-link" href={signInHref(plan)}>До входу →</a>}
      </section>
    </main>
  )
}

const confirmRequests = new Map()
function confirmOnce(token) {
  if (!confirmRequests.has(token)) confirmRequests.set(token, api('/api/auth/confirm-email-change', { method: 'POST', body: { token } }))
  return confirmRequests.get(token)
}

export function ConfirmEmailChangePage({ token, signedIn, onDone }) {
  const [result, setResult] = useState(null)
  useEffect(() => {
    if (!token) return undefined
    let active = true
    confirmOnce(token).then((response) => { if (active) { setResult(response); if (response.ok) onDone() } })
    return () => { active = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])
  const state = !token ? { ok: false, data: { error: 'Посилання недійсне' } } : result
  return (
    <main className="account-page">
      <section className="account-card">
        <span className="eyebrow">Event Space</span>
        <h1>Зміна пошти</h1>
        {!state && <p className="page-intro" role="status">Перевіряємо посилання…</p>}
        {state && <p className={`form-message ${state.ok ? 'success' : 'error'}`} role="status">{state.ok ? state.data.message : state.data.error}</p>}
        {state && <a className="small-button panel-link" href={signedIn ? '#cabinet' : '#account'}>{signedIn ? 'До кабінету →' : state.ok ? 'Увійти →' : 'До входу →'}</a>}
      </section>
    </main>
  )
}
