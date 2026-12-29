import { useEffect, useState } from 'react'
import './fonts.css'
import './App.css'
import { api } from './api'
import { applySiteTheme, readCachedGames, saveCachedGames, saveSignedIn, wasSignedIn } from './boot'
import { AccountPage, ConfirmEmailChangePage, ResetPasswordPage, VerifyEmailPage } from './Account'
import { LegalPage } from './Legal'
import { AdminPage } from './Admin'
import { QuizzesPage } from './Quizzes'
import { GameArt } from './GameArt'
import { Home } from './Home'
import { navText, footText } from './homeText'
import { JoinPage } from './Join'
import { HostPageEditor } from './HostPage'
import { TimingsPage } from './Timing'
import { DjPage } from './Dj'
import { CheckoutPage, PaymentResultPage } from './Payment'
import { PartnerSection } from './Referrals'
import { PromoForm } from './Promo'
import { NewsPage, NewsPopup } from './News'
import { hasPaidAccess } from './access'
import { readLang, saveLang } from './lang'

const allGames = 'Усі ігри'

function fmtDate(value) {
  return new Date(value).toLocaleString('uk-UA', { dateStyle: 'long', timeStyle: 'short' })
}

// Список із сервера (покупки, сесії) для розділів кабінету.
function useList(path, key, active) {
  const [items, setItems] = useState(null)
  useEffect(() => {
    if (!active) return undefined
    let alive = true
    api(path).then((r) => { if (alive) setItems(r.ok ? r.data[key] : []) })
    return () => { alive = false }
  }, [path, key, active])
  return items
}

function ChangePasswordForm({ onDone }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  async function submit(event) {
    event.preventDefault()
    setBusy(true); setMsg(null)
    const r = await api('/api/auth/change-password', { method: 'POST', body: { currentPassword: current, newPassword: next } })
    setBusy(false)
    setMsg({ type: r.ok ? 'success' : 'error', text: r.ok ? r.data.message : r.data.error })
    if (r.ok) { setCurrent(''); setNext('') }
  }
  return (
    <form className="preview-fields profile-form" onSubmit={submit}>
      <label>Поточний пароль<input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" maxLength={72} required /></label>
      <label>Новий пароль<input type="password" value={next} onChange={(e) => setNext(e.target.value)} placeholder="Щонайменше 8 символів" minLength={8} maxLength={72} autoComplete="new-password" required /></label>
      {msg && <p className={`form-message ${msg.type}`} role={msg.type === 'error' ? 'alert' : 'status'}>{msg.text}</p>}
      <div className="profile-form-actions">
        <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Зачекайте…' : 'Змінити пароль'}</button>
        <button className="small-button" type="button" onClick={onDone}>Закрити</button>
      </div>
    </form>
  )
}

function ChangeEmailForm({ onDone }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  async function submit(event) {
    event.preventDefault()
    setBusy(true); setMsg(null)
    const r = await api('/api/auth/change-email', { method: 'POST', body: { newEmail: email, password } })
    setBusy(false)
    setMsg({ type: r.ok ? 'success' : 'error', text: r.ok ? r.data.message : r.data.error })
    if (r.ok) setPassword('')
  }
  return (
    <form className="preview-fields profile-form" onSubmit={submit}>
      <label>Нова електронна пошта<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" autoComplete="email" required /></label>
      <label>Ваш пароль (для підтвердження)<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" maxLength={72} required /></label>
      <p className="page-intro">На нову адресу прийде лист із посиланням, а на поточну — повідомлення про запит. Пошта зміниться лише після переходу за посиланням.</p>
      {msg && <p className={`form-message ${msg.type}`} role={msg.type === 'error' ? 'alert' : 'status'}>{msg.text}</p>}
      <div className="profile-form-actions">
        <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Зачекайте…' : 'Надіслати лист'}</button>
        <button className="small-button" type="button" onClick={onDone}>Закрити</button>
      </div>
    </form>
  )
}

function TelegramLinkForm({ onDone, onLinkChange }) {
  const [status, setStatus] = useState(null)
  const [codeInfo, setCodeInfo] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)

  useEffect(() => {
    let alive = true
    api('/api/telegram/status').then((r) => { if (alive && r.ok) { setStatus(r.data); onLinkChange?.(r.data.linked) } })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function getCode() {
    setBusy(true); setMsg(null)
    const r = await api('/api/telegram/code', { method: 'POST' })
    setBusy(false)
    if (r.ok) setCodeInfo(r.data)
    else setMsg({ type: 'error', text: r.data.error || 'Не вдалося отримати код' })
  }

  async function unlink() {
    setBusy(true); setMsg(null)
    const r = await api('/api/telegram/unlink', { method: 'POST' })
    setBusy(false)
    if (r.ok) { setStatus({ ...status, linked: false }); onLinkChange?.(false); setMsg({ type: 'success', text: r.data.message }) }
    else setMsg({ type: 'error', text: r.data.error || 'Не вдалося відвʼязати' })
  }

  if (status === null) return <p className="empty" role="status">Завантаження…</p>

  return (
    <div className="profile-form">
      {status.linked ? (
        <>
          <p className="page-intro">Telegram привʼязано до вашого акаунта. Коли ви запускаєте гру, у бот приходить сповіщення з кнопкою «Відкрити пульт»: з нього можна вести гру з телефона. Там само діджей приймає замовлення пісень і читає анкети замовників.</p>
          <div className="profile-form-actions">
            <button className="primary-button" type="button" onClick={unlink} disabled={busy}>{busy ? 'Зачекайте…' : 'Відвʼязати Telegram'}</button>
            <button className="small-button" type="button" onClick={onDone}>Закрити</button>
          </div>
        </>
      ) : codeInfo ? (
        <>
          <p className="page-intro">Натисніть кнопку нижче — відкриється Telegram, і акаунт привʼяжеться автоматично. Посилання діє {Math.round(codeInfo.expiresInSec / 60)} хв.</p>
          {codeInfo.botUsername ? (
            <a className="primary-button panel-link" href={`https://t.me/${codeInfo.botUsername}?start=${codeInfo.code}`} target="_blank" rel="noreferrer">Відкрити бота в Telegram →</a>
          ) : (
            <p className="form-message error">Бот ще не налаштовано на сервері.</p>
          )}
          <div className="profile-form-actions">
            <button className="small-button" type="button" onClick={onDone}>Закрити</button>
          </div>
        </>
      ) : (
        <>
          <p className="page-intro">Привʼяжіть Telegram, щоб вести ігри й приймати замовлення пісень із телефона через пульт у боті, а також отримувати відгуки й заявки гостей із розділу «Для діджея».</p>
          <div className="profile-form-actions">
            <button className="primary-button" type="button" onClick={getCode} disabled={busy}>{busy ? 'Зачекайте…' : 'Привʼязати Telegram'}</button>
            <button className="small-button" type="button" onClick={onDone}>Закрити</button>
          </div>
        </>
      )}
      {msg && <p className={`form-message ${msg.type}`} role={msg.type === 'error' ? 'alert' : 'status'}>{msg.text}</p>}
    </div>
  )
}

function Cabinet({ name, email, access, discount, payOnline, onNameChange, onAccessChange, onUser, tab }) {
  const [draft, setDraft] = useState(name)
  const [editing, setEditing] = useState(false)
  const [nameError, setNameError] = useState('')
  // tab: посилання з бота відкриває «Запрошених», а новина про пульт відкриває привʼязку Telegram.
  const [section, setSection] = useState(tab === 'partner' ? 'partner' : tab === 'telegram' ? 'profile' : 'subscriptions')
  const [form, setForm] = useState(tab === 'telegram' ? 'telegram' : null)
  const [tgLinked, setTgLinked] = useState(null)
  const [partner, setPartner] = useState(null) // є лише в ведучих, яким адміністратор створив реферальне посилання
  const sections = [
    ['subscriptions', 'Підписки'],
    ['purchases', 'Покупки'],
    ['history', 'Історія сесій'],
    ...(partner ? [['partner', 'Запрошені']] : []),
    ['profile', 'Профіль'],
  ]
  const purchases = useList('/api/auth/purchases', 'purchases', section === 'purchases')
  const sessions = useList('/api/auth/sessions', 'sessions', section === 'history')

  useEffect(() => {
    let alive = true
    api('/api/telegram/status').then((r) => { if (alive && r.ok) setTgLinked(r.data.linked) })
    api('/api/referrals/mine').then((r) => { if (!alive) return; if (r.ok && r.data.link) setPartner(r.data); else setSection((s) => (s === 'partner' ? 'subscriptions' : s)) })
    return () => { alive = false }
  }, [])

  async function saveName(event) {
    event.preventDefault()
    if (!draft.trim()) { setNameError('Впишіть ім’я.'); return }
    if (await onNameChange(draft.trim())) { setEditing(false); setNameError('') } else setNameError('Не вдалося зберегти. Спробуйте ще раз.')
  }

  return (
    <main id="cabinet" className="cabinet">
      <div className="cabinet-heading">
        <span className="eyebrow">Ваш простір</span>
        <h1>Особистий кабінет</h1>
        <p>Доступ, покупки, історія ваших ігор і профіль. <a className="text-button" href="#my-page">Моя сторінка для замовників →</a> <a className="text-button" href="#timings">Мої таймінги →</a> <a className="text-button" href="/games/random-number/host.html">Генератор чисел →</a> <a className="text-button" href="#dj">Для діджея →</a></p>
      </div>
      {tgLinked === false && <div className="telegram-reminder" role="alert">
        <span>📲 Привʼяжіть Telegram, щоб вести ігри з телефона: пульт приходитиме в бот щоразу, коли ви запускаєте гру.</span>
        <button className="small-button" type="button" onClick={() => { setSection('profile'); setForm('telegram') }}>Привʼязати</button>
      </div>}
      <div className="cabinet-tabs" aria-label="Розділи кабінету">
        {sections.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={section === id} onClick={() => setSection(id)}>{label}</button>
        ))}
      </div>
      {section === 'profile' && <section className="profile-panel" aria-labelledby="profile-title">
        <div className="avatar" aria-hidden="true">{name.slice(0, 1).toLocaleUpperCase('uk')}</div>
        <div className="profile-info">
          <span className="category" id="profile-title">Профіль</span>
          {editing ? (
            <form className="name-form" onSubmit={saveName}>
              <input aria-label="Ім’я профілю" value={draft} maxLength={40} onChange={(event) => setDraft(event.target.value)} autoFocus required />
              <button className="small-button" type="submit">Зберегти</button>
              <button className="small-button" type="button" onClick={() => { setDraft(name); setEditing(false); setNameError('') }}>Скасувати</button>
              {nameError && <p className="form-message error" role="alert">{nameError}</p>}
            </form>
          ) : <h2>{name}</h2>}
          <p>{email}</p>
          <div className="profile-buttons">
            {!editing && <button className="small-button" type="button" onClick={() => setEditing(true)}>Змінити ім’я</button>}
            <button className="small-button" type="button" aria-pressed={form === 'password'} onClick={() => setForm(form === 'password' ? null : 'password')}>Змінити пароль</button>
            <button className="small-button" type="button" aria-pressed={form === 'email'} onClick={() => setForm(form === 'email' ? null : 'email')}>Змінити пошту</button>
            <button className="small-button" type="button" aria-pressed={form === 'telegram'} onClick={() => setForm(form === 'telegram' ? null : 'telegram')}>Telegram</button>
          </div>
          {form === 'password' && <ChangePasswordForm onDone={() => setForm(null)} />}
          {form === 'email' && <ChangeEmailForm onDone={() => setForm(null)} />}
          {form === 'telegram' && <TelegramLinkForm onDone={() => setForm(null)} onLinkChange={setTgLinked} />}
        </div>
      </section>}
      {section === 'subscriptions' && <section className="cabinet-section" aria-labelledby="subscriptions-title">
        <span className="eyebrow">Доступ</span>
        <h2 id="subscriptions-title">Підписки</h2>
        {access?.active ? (
          <div className="empty-panel">
            <strong>Доступ до запуску ігор активний</strong>
            <p>Діє до {fmtDate(access.until)}.</p>
          </div>
        ) : access?.pendingDayPasses ? (
          <div className="empty-panel">
            <strong>У вас є доступ «День»: {access.pendingDayPasses}</strong>
            <p>Відлік 24 годин почнеться, коли ви вперше запустите гру.</p>
          </div>
        ) : (
          <div className="empty-panel">
            <strong>Активного доступу поки немає</strong>
            {payOnline
              ? <p>Щоб запускати ігри, оберіть тариф і оплатіть на сайті. Доступ відкриється сам.</p>
              : <p>Щоб запускати ігри, напишіть нам на <a href="mailto:support@funhost.app">support@funhost.app</a>.</p>}
            <a className="small-button panel-link" href="#tariffs">Переглянути тарифи →</a>
          </div>
        )}
        {discount && <div className="empty-panel">
          <strong>Ваша знижка: {discount.percent}%</strong>
          <p>Промокод {discount.code} діє на одну оплату на сайті{discount.until ? `, до ${fmtDate(discount.until)}` : ''}.</p>
          <a className="small-button panel-link" href="#checkout">Оплатити зі знижкою →</a>
        </div>}
        <PromoForm onUser={onUser} />
      </section>}
      {section === 'partner' && partner && <PartnerSection data={partner} onChange={(next) => { setPartner(next); onAccessChange() }} onLinkTelegram={tgLinked === false ? () => { setSection('profile'); setForm('telegram') } : null} />}
      {section === 'purchases' && <section className="cabinet-section" aria-labelledby="purchases-title">
        <span className="eyebrow">Оплата</span>
        <h2 id="purchases-title">Покупки</h2>
        {purchases === null ? <p className="empty" role="status">Завантаження…</p> : purchases.length ? (
          <ul className="history-list">
            {purchases.map((p) => (
              <li key={p.id}><strong>Тариф «{p.name}»{p.promo ? ` · промокод ${p.promo}` : p.priceUah ? ` · ${p.priceUah} ₴` : ''}</strong><span>{fmtDate(p.at)}</span></li>
            ))}
          </ul>
        ) : (
          <div className="empty-panel">
            <strong>Покупок поки немає</strong>
            <p>Тут з’являться тарифи, які відкрито для вашого акаунта.</p>
            <a className="small-button panel-link" href="#tariffs">Переглянути тарифи →</a>
          </div>
        )}
      </section>}
      {section === 'history' && <section className="cabinet-section" aria-labelledby="history-title">
        <span className="eyebrow">Активність</span>
        <h2 id="history-title">Історія сесій</h2>
        {sessions === null ? <p className="empty" role="status">Завантаження…</p> : sessions.length ? (
          <ul className="history-list">
            {sessions.map((s) => (
              <li key={s.id}><strong>{s.game}{s.demo ? ' · демо' : ''}</strong><span>{fmtDate(s.at)}</span>
                {s.races?.length > 0 && <ol className="history-races">{s.races.map((r, i) => <li key={i}>Заїзд {i + 1}: {Math.floor(r.sec / 60)}:{String(r.sec % 60).padStart(2, '0')}, гравців: {r.players}</li>)}</ol>}
              </li>
            ))}
          </ul>
        ) : (
          <div className="empty-panel">
            <strong>Сесій поки немає</strong>
            <p>Тут з’явиться кожна гра, яку ви запустите.</p>
          </div>
        )}
      </section>}
    </main>
  )
}

// Вікно новин показуємо лише там, де воно нікого не перебиває: головна, каталог, кабінет.
const newsPlaces = ['', 'top', 'games', 'catalog', 'cabinet', 'helpers', 'faq']
const paidPages = ['my-page', 'timings', 'dj']
// Після входу людина лишається на цих сторінках, а не йде в кабінет.
const stayAfterLogin = [...paidPages, 'cabinet', 'checkout', 'payment']

function App() {
  const [games, setGames] = useState(readCachedGames)
  const [catalogStatus, setCatalogStatus] = useState(() => (games.length ? 'ready' : 'loading'))
  const [catalogAttempt, setCatalogAttempt] = useState(0)
  const [category, setCategory] = useState(allGames)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(null)
  const [hash, setHash] = useState(() => (window.location.hash === '#pricing' ? '#tariffs' : window.location.hash))
  const [lang, setLang] = useState(readLang)
  const [user, setUser] = useState(null)
  const [authStatus, setAuthStatus] = useState('loading')
  const [payConfig, setPayConfig] = useState(null)
  const [signedInHint] = useState(wasSignedIn)
  // Людина була увійшовши, але сервер ще не відповів: не показуємо їй вигляд для гостя.
  const authPending = authStatus === 'loading' && signedInHint
  useEffect(() => {
    const controller = new AbortController()
    const apiBase = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')
    fetch(`${apiBase}/api/games`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('Catalog unavailable')
        return response.json()
      })
      .then((data) => {
        if (!Array.isArray(data.games)) throw new Error('Invalid catalog')
        setGames(data.games)
        saveCachedGames(data.games)
        setCatalogStatus('ready')
      })
      .catch((error) => {
        if (error.name !== 'AbortError') setCatalogStatus((status) => (status === 'ready' ? status : 'error'))
      })
    return () => controller.abort()
  }, [catalogAttempt])

  function retryCatalog() {
    setCatalogStatus('loading')
    setCatalogAttempt((attempt) => attempt + 1)
  }

  // Тема оформлення сайту (її вмикає адмін): запам'ятовуємо, щоб не було «блимання» при відкритті.
  useEffect(() => {
    api('/api/site-theme').then((result) => {
      if (result.ok) applySiteTheme(result.data.theme === 'newyear' ? 'newyear' : 'default')
    })
  }, [])

  useEffect(() => {
    api('/api/payments/config').then((result) => setPayConfig(result.ok ? result.data : { enabled: false }))
  }, [])
  const payOnline = Boolean(payConfig?.enabled && (!payConfig.adminOnly || user?.isAdmin))

  useEffect(() => {
    api('/api/auth/me').then((result) => {
      setUser(result.ok ? result.data.user : null)
      setAuthStatus('ready')
    })
  }, [])

  useEffect(() => {
    if (authStatus === 'ready') saveSignedIn(!!user)
  }, [authStatus, user])

  const hashPath = hash.slice(1).split('?')[0]
  const hashToken = new URLSearchParams(hash.split('?')[1] || '').get('token') || ''

  const categories = [allGames, ...new Set(games.map((game) => game.category))]
  const inCabinet = hashPath === 'cabinet'
  const inCatalog = hashPath === 'catalog'
  const inAccount = hashPath === 'account'
  const inVerify = hashPath === 'verify-email'
  const inConfirmEmail = hashPath === 'confirm-email'
  const inReset = hashPath === 'reset-password'
  const inAdmin = hashPath === 'admin'
  const inQuizzes = hashPath === 'quizzes'
  const inMyPage = hashPath === 'my-page'
  const inTimings = hashPath === 'timings'
  const inDj = hashPath === 'dj'
  const timingId = new URLSearchParams(hash.split('?')[1] || '').get('id') || ''
  const inJoin = hashPath === 'join'
  const hashQuery = new URLSearchParams(hash.split('?')[1] || '')
  const inCheckout = hashPath === 'checkout'
  const inPayment = hashPath === 'payment'
  const inInfo = hashPath === 'support' || hashPath === 'terms' || hashPath === 'privacy'

  useEffect(() => {
    const onHashChange = () => {
      if (window.location.hash === '#pricing') { window.location.hash = '#tariffs'; return }
      setHash(window.location.hash)
      setSelected(null)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    if (hashPath) document.getElementById(hashPath)?.scrollIntoView()
    else window.scrollTo(0, 0)
  }, [hashPath])

  // Сторінка для замовника, таймінги й розділ діджея лише для оплаченого доступу, решту ведемо до тарифів.
  useEffect(() => {
    // Розділ діджея перевіряє сервер: після кінця доступу він працює ще до кінця доби.
    if (paidPages.includes(hashPath) && hashPath !== 'dj' && user && !hasPaidAccess(user)) window.location.replace('#tariffs')
  }, [hashPath, user])

  async function saveName(value) {
    const result = await api('/api/auth/me', { method: 'PATCH', body: { name: value } })
    if (result.ok) setUser(result.data.user)
    return result.ok
  }

  async function refreshUser() {
    const result = await api('/api/auth/me')
    if (result.ok) setUser(result.data.user)
  }

  function handleAuth(nextUser) {
    setUser(nextUser)
    // Прийшли по власну сторінку — після входу лишаємось у конструкторі.
    if (!stayAfterLogin.includes(hashPath)) window.location.hash = '#cabinet'
  }

  async function logout() {
    await api('/api/auth/logout', { method: 'POST' })
    setUser(null)
    window.location.hash = '#top'
  }


  useEffect(() => {
    if (!selected) return
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setSelected(null)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [selected])

  const nav = navText(lang)
  const foot = footText(lang)
  function switchLang() {
    const next = lang === 'uk' ? 'en' : 'uk'
    setLang(next)
    saveLang(next)
  }

  const visibleGames = games.filter((game) =>
    (category === allGames || game.category === category) &&
    game.name.toLocaleLowerCase('uk').includes(query.trim().toLocaleLowerCase('uk'))
  )

  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <a className="brand" href="#top" aria-label="Event Space, на початок">
            <span className="brand-mark">E<i className="santa-hat" aria-hidden="true" /></span> Event Space
          </a>
          <nav className="main-actions" aria-label="Основна навігація">
            <a href="#games" aria-current={hashPath === 'games' ? 'page' : undefined}>{nav.play}</a>
            <a href="#join" aria-current={inJoin ? 'page' : undefined}>{nav.join}</a>
            {nav.helpers && <a href="#helpers">{nav.helpers}</a>}
            {nav.dj && <a href="#for-dj" aria-current={inDj ? 'page' : undefined}>{nav.dj}</a>}
            <a href="#tariffs">{nav.prices}</a>
            <a href="#faq">{nav.faq}</a>
          </nav>
          <nav className="side-links" aria-label="Додаткова навігація">
            {user ? <>
              {user.isAdmin && <a href="#admin" aria-current={inAdmin ? 'page' : undefined}>{nav.admin}</a>}
              <a className="cabinet-link" href="#cabinet" aria-current={inCabinet ? 'page' : undefined}>{nav.cabinet}</a>
              <button className="nav-button" type="button" onClick={logout}>{nav.logout}</button>
            </> : <a href="#account" style={authPending ? { visibility: 'hidden' } : undefined} aria-current={inAccount ? 'page' : undefined}>{nav.login}</a>}
            <button className="lang-button" type="button" onClick={switchLang} aria-label={lang === 'uk' ? 'Switch to English' : 'Перейти на українську'}>{lang === 'uk' ? 'EN' : 'UA'}</button>
          </nav>
        </div>
      </header>
      {inCabinet ? (
        authStatus === 'loading' ? <main className="cabinet"><p className="empty" role="status">Завантаження…</p></main>
          : user ? <Cabinet payOnline={payOnline} name={user.name || 'Гравець'} email={user.email} access={user.access} discount={user.discount} onNameChange={saveName} onAccessChange={refreshUser} onUser={setUser} key={hashQuery.get('tab')} tab={hashQuery.get('tab')} />
            : <AccountPage notice="Увійдіть, щоб відкрити особистий кабінет." onAuth={handleAuth} />
      ) : inVerify ? <VerifyEmailPage key={hashToken} token={hashToken} plan={hashQuery.get('plan')} /> : inConfirmEmail ? <ConfirmEmailChangePage key={hashToken} token={hashToken} signedIn={Boolean(user)} onDone={refreshUser} /> : inReset ? <ResetPasswordPage key={hashToken} token={hashToken} plan={hashQuery.get('plan')} /> : inQuizzes ? (
        authStatus === 'loading' ? <main className="cabinet"><p className="empty" role="status">Завантаження…</p></main>
          : user ? <QuizzesPage /> : <AccountPage notice="Увійдіть, щоб складати вікторини." onAuth={handleAuth} />
      ) : inMyPage ? (
        authStatus === 'loading' ? <main className="cabinet"><p className="empty" role="status">Завантаження…</p></main>
          : user ? hasPaidAccess(user) && <HostPageEditor user={user} games={games} /> : <AccountPage notice="Увійдіть або зареєструйтесь, щоб отримати свою сторінку для замовників." onAuth={handleAuth} />
      ) : inTimings ? (
        authStatus === 'loading' ? <main className="cabinet"><p className="empty" role="status">Завантаження…</p></main>
          : user ? hasPaidAccess(user) && <TimingsPage user={user} id={timingId} /> : <AccountPage notice="Увійдіть, щоб складати таймінги." onAuth={handleAuth} />
      ) : inDj ? (
        authStatus === 'loading' ? <main className="cabinet"><p className="empty" role="status">Завантаження…</p></main>
          : user ? <DjPage user={user} view={hash.split('?')[1] || ''} /> : <AccountPage notice="Увійдіть, щоб відкрити розділ для діджея." onAuth={handleAuth} />
      ) : inCheckout || inPayment ? (
        authStatus === 'loading' || !payConfig ? <main className="cabinet"><p className="empty" role="status">Завантаження…</p></main>
          : !user ? <AccountPage notice={inCheckout ? 'Увійдіть або зареєструйтесь, щоб оплатити доступ.' : 'Увійдіть, щоб побачити стан оплати.'} plan={inCheckout ? hashQuery.get('plan') || undefined : undefined} onAuth={handleAuth} />
            : inCheckout ? <CheckoutPage key={hashQuery.get('plan')} kind={hashQuery.get('plan')} user={user} config={payConfig} enabled={payOnline} lang={lang} onUser={setUser} />
              : <PaymentResultPage key={hashQuery.get('id')} id={hashQuery.get('id') || ''} lang={lang} onPaid={setUser} />
      ) : inJoin ? <JoinPage lang={lang} /> : (inAdmin || inAccount) && authPending ? (
        <main className="cabinet"><p className="empty" role="status">Завантаження…</p></main>
      ) : inAdmin ? (
        user?.isAdmin ? <AdminPage /> : <main className="cabinet"><p className="page-intro">Ця сторінка доступна лише адміністраторам.</p></main>
      ) : hashPath === 'news' ? <NewsPage /> : inInfo ? (
        <LegalPage key={hashPath} kind={hashPath} />
      ) : inAccount ? (
        user ? <main className="cabinet"><p className="page-intro">Ви вже увійшли як {user.email}. <a className="text-button" href="#cabinet">Перейти до кабінету →</a></p></main>
          : <AccountPage onAuth={handleAuth} />
      ) : !inCatalog ? (
        <Home lang={lang} user={user} authPending={authPending} games={games} catalogStatus={catalogStatus} onRetry={retryCatalog} payOnline={payOnline} />
      ) : <main id="top">
        {!inCatalog && <section className="hero-section">
          <div className="hero-copy">
            <span className="eyebrow"><span className="dot" /> Ігрова платформа</span>
            <h1>Ігри для твоїх <span>подій.</span></h1>
            <p>Обирай гру, отримуй доступ і запускай її для гостей.</p>
            <a className="primary-button" href="#catalog">Переглянути ігри <span aria-hidden="true">↗</span></a>
          </div>
          {games[0] && <div className="hero-art"><GameArt game={games[0]} large /></div>}
        </section>}
        <section id="catalog" className="catalog">
          <div className="section-heading">
            <div><span className="eyebrow">Колекція</span><h2>Каталог ігор</h2></div>
            <label className="search">
              <span aria-hidden="true">⌕</span>
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Пошук гри" aria-label="Пошук гри" />
            </label>
          </div>
          {inCatalog && <div className="filters" aria-label="Категорії ігор">
            {categories.map((item) => <button key={item} type="button" aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</button>)}
          </div>}
          {catalogStatus === 'loading' && <p className="empty" role="status">Завантажуємо каталог…</p>}
          {catalogStatus === 'error' && <div className="empty-panel" role="status">
            <strong>Не вдалося завантажити каталог</strong>
            <button className="small-button" type="button" onClick={retryCatalog}>Спробувати ще раз</button>
          </div>}
          <div className="game-grid">
            {visibleGames.map((game) => (
              <article className="game-card" key={game.id}>
                <GameArt game={game} />
                <div className="card-body">
                  <span className="category">{game.category}</span>
                  <h3>{game.name}</h3>
                  <p className="game-meta">Доступна</p>
                  <button className="details-button" type="button" onClick={() => setSelected(game)}>Деталі <span aria-hidden="true">→</span></button>
                </div>
              </article>
            ))}
          </div>
          {catalogStatus === 'ready' && visibleGames.length === 0 && <p className="empty">Ігор за цим запитом не знайдено.</p>}
        </section>
        {!inCatalog && <section id="how-it-works" className="how-section">
          <span className="eyebrow">Початок</span>
          <h2>Як це працює</h2>
          <p>Перегляньте каталог, оберіть гру та ознайомтеся з її описом. Запуск ігрових сесій з’явиться пізніше.</p>
        </section>}
      </main>}
      <footer><span>© Event Space</span><a href="#news">{foot.news}</a><a href="#support">{foot.support}</a><a href="#terms">{foot.terms}</a><a href="#privacy">{foot.privacy}</a></footer>
      <NewsPopup user={user} quiet={!newsPlaces.includes(hashPath)} />
      {selected && (
        <div className="modal-backdrop" onClick={() => setSelected(null)}>
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="dialog-title" onClick={(event) => event.stopPropagation()}>
            <button className="close" type="button" autoFocus onClick={() => setSelected(null)} aria-label="Закрити">×</button>
            <GameArt game={selected} />
            <div className="modal-body">
              <span className="category">{selected.category}</span>
              <h2 id="dialog-title">{selected.name}</h2>
              <p>{selected.description}</p>
              <p className="game-meta">Доступна</p>
              <div className="modal-actions">
                {user
                  ? <a className="primary-button" href={`/games/${selected.id}/host.html`}>Запустити гру</a>
                  : <a className="primary-button" href="#account">Увійти, щоб запустити</a>}
              </div>
            </div>
          </section>
        </div>
      )}
    </>
  )
}

export default App
