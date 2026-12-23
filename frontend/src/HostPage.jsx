import { useEffect, useRef, useState } from 'react'
import { api } from './api'
import { hasPaidAccess } from './access'
import './fonts.css'
import './HostPage.css'

// Приклад /p/pryklad показує сторінку адміністратора сайту; samplePage — запасний вигляд, доки він її не заповнив.
// Сторінка ведучого для замовника: вітрина на головній, конструктор (#my-page) і сама сторінка (/p/<адреса>).
const SAMPLE = 'pryklad'
const samplePage = {
  slug: SAMPLE, name: 'Ведуча Олена Коваль', phone: '+380 00 000 00 00', telegram: 'your_nick', instagram: '', hiddenGames: [],
  about: 'Весілля, корпоративи та ювілеї. Залучаю весь зал: навіть тих, хто зазвичай сидить за столом.',
}
// У каталозі опис цієї гри загальний, а замовнику треба зрозуміти суть.
const clientText = { 'who-among-us': 'Кожен робить селфі й пише про себе факт. На екрані стіна облич, і з кожним запитанням вони гаснуть, доки не лишиться той, кого загадали.', 'loud-races': 'Гості кричать у свої телефони: чим голосніше, тим швидше мчить їхній гонщик на великому екрані.' }
const cover = (id) => `/games/${id}/cover.jpg`
const steps = [
  ['Великий екран', 'Гра йде на телевізорі, проєкторі чи ноутбуці ведучого.'],
  ['QR-код', 'Гості наводять камеру телефона й одразу в грі. Встановлювати нічого не треба.'],
  ['Весь зал разом', 'Відповіді, фото й вітання гостей миттєво з’являються на екрані.'],
]

function useCatalog() {
  const [games, setGames] = useState(null)
  useEffect(() => {
    let alive = true
    api('/api/games').then((r) => { if (alive) setGames(r.ok && Array.isArray(r.data.games) ? r.data.games : []) })
    return () => { alive = false }
  }, [])
  return games
}

export function OfferShowcase({ text, games, href }) {
  return (
    <div className="offer-show">
      <div>
        <h3>{text.title}</h3>
        <p className="offer-show-text">{text.text}</p>
        <ul>{text.points.map((p) => <li key={p}>{p}</li>)}</ul>
        <div className="offer-show-ctas">
          <a className="gold-button" href={href}>{text.cta}</a>
          <a className="text-link" href={`/p/${SAMPLE}`}>{text.sample}</a>
        </div>
      </div>
      <div className="offer-mock" aria-hidden="true">
        <div className="offer-mock-bar"><i /><i /><i /><span>funhost.app/p/olena-koval</span></div>
        <div className="offer-mock-body">
          <b>Ведуча Олена Коваль</b>
          <span className="offer-mock-contact">Telegram</span>
          <div className="offer-mock-grid">{games.slice(0, 6).map((g) => <img key={g.id} src={cover(g.id)} alt="" loading="lazy" />)}</div>
          <span className="offer-mock-cta">Подивитися вживу</span>
        </div>
      </div>
    </div>
  )
}

function Contacts({ page, inert }) {
  const items = [
    page.telegram && ['Telegram', `@${page.telegram}`, `https://t.me/${page.telegram}`],
    page.phone && ['Телефон', page.phone, `tel:${page.phone.replace(/[^\d+]/g, '')}`],
    page.instagram && ['Instagram', `@${page.instagram}`, `https://instagram.com/${page.instagram}`],
  ].filter(Boolean)
  if (!items.length) return null
  return (
    <div className="offer-contacts">
      {items.map(([label, value, href]) => inert
        ? <span key={label}>{label} <b>{value}</b></span>
        : <a key={label} href={href} {...(href.startsWith('http') ? { target: '_blank', rel: 'noreferrer' } : {})}>{label} <b>{value}</b></a>)}
    </div>
  )
}

// Вигляд сторінки. inert — попередній перегляд у конструкторі та приклад: контакти не натискаються.
function OfferView({ page, games, inert = false, onDemo, busy, notes = {}, heading: H = 'h1' }) {
  const list = (games || []).filter((g) => !page.hiddenGames.includes(g.id))
  return (
    <div className="offer">
      <header className="offer-head">
        <p className="offer-kicker">Інтерактиви на вашому святі</p>
        <H className="offer-name">{page.name || 'Ваше ім’я'}</H>
        <p className="offer-about">{page.about || 'Гості грають зі своїх телефонів: сканують QR-код на великому екрані, без застосунків і реєстрації. Результати одразу на екрані, у грі весь зал.'}</p>
        <Contacts page={page} inert={inert} />
      </header>
      <ol className="offer-steps">{steps.map(([a, b]) => <li key={a}><b>{a}</b><p>{b}</p></li>)}</ol>
      <h2 className="offer-h2">Ігри</h2>
      <p className="offer-hint">Відкрийте гру на комп’ютері й приєднайтеся з телефона, щоб побачити її так, як побачать гості. Кожну гру можна запустити раз на добу, на 5 хвилин.</p>
      {games && !list.length && <p className="offer-hint">Ігор поки немає.</p>}
      <div className="offer-games">
        {list.map((g) => (
          <article key={g.id} style={{ '--c-bg': g.palette?.bg, '--c-ac': g.palette?.ac, '--c-ink': g.palette?.ink }}>
            <img src={cover(g.id)} alt="" loading="lazy" width="640" height="360" />
            <div>
              <h3>{g.name}</h3>
              <p>{clientText[g.id] || g.description}</p>
              <button type="button" disabled={!onDemo || busy === g.id} onClick={() => onDemo?.(g)}>{busy === g.id ? 'Запускаємо…' : 'Подивитися вживу (5 хв)'}</button>
              {notes[g.id] && <p className="offer-note" role="alert">{notes[g.id]}</p>}
            </div>
          </article>
        ))}
      </div>
    </div>
  )
}

export function PublicHostPage({ slug }) {
  const sample = slug === SAMPLE
  const games = useCatalog()
  const [page, setPage] = useState(null)
  const [inert, setInert] = useState(false)
  const [takeHref, setTakeHref] = useState('/#tariffs')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [notes, setNotes] = useState({})

  useEffect(() => {
    let alive = true
    api(`/api/host-pages/${slug}`).then((r) => {
      if (!alive) return
      if (r.ok) setPage(r.data.page)
      else if (sample) { setPage(samplePage); setInert(true) }
      else if (r.data.code === 'frozen') setError({ title: 'Сторінка тимчасово недоступна', text: 'Зв’яжіться з ведучим напряму: він розповість про ігри й відкриє сторінку знову.' })
      else setError(r.status === 404 ? { title: 'Сторінку не знайдено', text: 'Такої сторінки немає. Перевірте посилання або попросіть ведучого надіслати його ще раз.' } : { title: 'Не вдалося завантажити сторінку', text: 'Оновіть її за хвилину.' })
    })
    return () => { alive = false }
  }, [slug, sample])
  useEffect(() => {
    if (sample) api('/api/auth/me').then((r) => { if (r.ok && hasPaidAccess(r.data.user)) setTakeHref('/#my-page') })
  }, [sample])
  useEffect(() => { if (page) document.title = `${page.name} — інтерактиви на вашому святі` }, [page])
  // Після «Назад» з гри браузер показує збережену сторінку: повертаємо кнопку до звичного вигляду.
  useEffect(() => {
    const reset = () => setBusy('')
    window.addEventListener('pageshow', reset)
    return () => window.removeEventListener('pageshow', reset)
  }, [])

  async function demo(game) {
    if (inert) { setNotes({ [game.id]: 'Це приклад. На вашій сторінці тут запуститься гра на 5 хвилин.' }); return }
    setBusy(game.id); setNotes({})
    const r = await api(`/api/host-pages/${slug}/demo`, { method: 'POST', body: { game: game.id } })
    if (r.ok) { window.location.href = r.data.url; return }
    setBusy(''); setNotes({ [game.id]: r.data.error || 'Не вдалося запустити гру. Спробуйте ще раз.' })
  }

  if (error) return <main className="offer-page"><div className="offer offer-missing"><h1 className="offer-h2">{error.title}</h1><p>{error.text}</p></div></main>
  if (!page) return <main className="offer-page"><p className="offer-loading" role="status">Завантаження…</p></main>
  return (
    <main className="offer-page">
      {sample && <p className="offer-sample">Це приклад. <a href={takeHref}>Взяти мою сторінку</a></p>}
      <OfferView page={page} games={games} inert={inert} onDemo={demo} busy={busy} notes={notes} />
    </main>
  )
}

// QR-код малює той самий скрипт, що й у іграх; завантажуємо його лише в конструкторі.
let qrLoading
function loadQr() {
  if (window.qrcode) return Promise.resolve()
  qrLoading ||= new Promise((ok, fail) => {
    const s = document.createElement('script')
    s.src = '/games/_shared/qrcode.js'; s.onload = ok; s.onerror = () => { qrLoading = null; fail(new Error('qr')) }
    document.head.append(s)
  })
  return qrLoading
}
async function downloadQr(url, slug) {
  await loadQr()
  const q = window.qrcode(0, 'M'); q.addData(url); q.make()
  const n = q.getModuleCount(), cell = Math.floor(1000 / (n + 8)), size = cell * (n + 8)
  const c = document.createElement('canvas'); c.width = c.height = size
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, size, size); x.fillStyle = '#000'
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect((k + 4) * cell, (r + 4) * cell, cell, cell)
  const a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = `event-space-${slug}.png`; a.click()
}

const fields = [
  ['name', 'Ім’я, яке побачить замовник', { maxLength: 60, required: true, placeholder: 'Ведучий Сергій Мельник' }],
  ['telegram', 'Telegram', { placeholder: '@nick', autoCapitalize: 'none' }],
  ['phone', 'Телефон', { type: 'tel', maxLength: 24, placeholder: '+380 …' }],
  ['instagram', 'Instagram', { placeholder: '@nick', autoCapitalize: 'none' }],
]

export function HostPageEditor({ user, games }) {
  const [page, setPage] = useState(null)
  const [saved, setSaved] = useState('')
  const [error, setError] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const linkRef = useRef(null)
  const verified = user.emailVerified !== false

  useEffect(() => {
    if (!verified) return undefined
    let alive = true
    api('/api/host-pages/mine', { method: 'POST' }).then((r) => {
      if (!alive) return
      if (r.ok) { setPage(r.data.page); setSaved(JSON.stringify(r.data.page)) }
      else setError(r.data.error || 'Не вдалося відкрити сторінку. Спробуйте ще раз.')
    })
    return () => { alive = false }
  }, [verified])

  if (!verified) return <main className="cabinet"><h1>Моя сторінка для замовників</h1><p className="page-intro">Спершу підтвердьте пошту: лист уже у вашій скриньці. Після цього сторінка буде готова одразу.</p></main>
  if (error) return <main className="cabinet"><p className="form-message error" role="alert">{error}</p></main>
  if (!page) return <main className="cabinet"><p className="empty" role="status">Завантаження…</p></main>

  const url = `${window.location.origin}/p/${page.slug}`
  const dirty = JSON.stringify(page) !== saved
  const set = (key, value) => { setPage({ ...page, [key]: value }); setMsg(null) }
  const toggle = (id) => set('hiddenGames', page.hiddenGames.includes(id) ? page.hiddenGames.filter((x) => x !== id) : [...page.hiddenGames, id])

  async function copy() {
    try { await navigator.clipboard.writeText(url) } catch { linkRef.current.select(); document.execCommand('copy') }
    setMsg({ at: 'link', type: 'success', text: 'Посилання скопійовано.' })
  }
  async function qr() {
    try { await downloadQr(url, page.slug) } catch { setMsg({ at: 'link', type: 'error', text: 'Не вдалося створити QR-код. Спробуйте ще раз.' }) }
  }
  async function save(event) {
    event.preventDefault()
    setBusy(true); setMsg(null)
    const { name, about, phone, telegram, instagram, hiddenGames } = page
    const r = await api('/api/host-pages/mine', { method: 'PUT', body: { name, about, phone, telegram, instagram, hiddenGames } })
    setBusy(false)
    if (r.ok) { setPage(r.data.page); setSaved(JSON.stringify(r.data.page)); setMsg({ at: 'form', type: 'success', text: 'Збережено. Замовник уже бачить зміни за тим самим посиланням.' }) }
    else setMsg({ at: 'form', type: 'error', text: r.data.error || 'Не вдалося зберегти.' })
  }
  const note = (at) => msg?.at === at && <p className={`form-message ${msg.type}`} role={msg.type === 'error' ? 'alert' : 'status'}>{msg.text}</p>

  return (
    <main id="my-page" className="cabinet offer-editor">
      <h1>Моя сторінка для замовників</h1>
      <p className="page-intro">Надішліть посилання замовнику або відкрийте сторінку на зустрічі. Посилання постійне й не зміниться, навіть якщо ви щось відредагуєте. Сторінка відкрита, поки діє ваш доступ. Коли він закінчиться, усе збережеться й відкриється знову після продовження.</p>
      <div className="offer-link">
        <input ref={linkRef} readOnly value={url} aria-label="Посилання на вашу сторінку" onFocus={(e) => e.target.select()} />
        <button className="primary-button" type="button" onClick={copy}>Скопіювати</button>
        <a className="small-button" href={url} target="_blank" rel="noreferrer">Відкрити</a>
        <button className="small-button" type="button" onClick={qr}>Завантажити QR-код</button>
      </div>
      {note('link')}
      <div className="offer-editor-grid">
        <form onSubmit={save}>
          {fields.map(([key, label, props]) => (
            <label key={key}>{label}<input maxLength={120} {...props} value={page[key]} onChange={(e) => set(key, e.target.value)} /></label>
          ))}
          <label>Кілька слів про себе<textarea rows={4} maxLength={300} value={page.about} placeholder="Весілля, корпоративи, ювілеї…" onChange={(e) => set('about', e.target.value)} /></label>
          <fieldset>
            <legend>Які ігри показувати</legend>
            {games.map((g) => <label key={g.id} className="offer-check"><input type="checkbox" checked={!page.hiddenGames.includes(g.id)} onChange={() => toggle(g.id)} />{g.name}</label>)}
          </fieldset>
          {note('form')}
          <button className="primary-button" type="submit" disabled={busy || !dirty}>{busy ? 'Зберігаємо…' : dirty ? 'Зберегти' : 'Збережено'}</button>
        </form>
        <section aria-label="Попередній перегляд">
          <p className="offer-preview-title">Так це побачить замовник</p>
          <div className="offer-preview" inert><OfferView page={page} games={games} inert heading="p" /></div>
        </section>
      </div>
    </main>
  )
}
