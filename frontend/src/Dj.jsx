import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'
import { Forms } from './DjForms'
import './Dj.css'

// Розділ «Для діджея»: вітрина на головній і робоча сторінка #dj (черга пісень, відгуки, QR-код).
// Гість відкриває /q/<код> (public/dj/guest.html), великий екран — /dj/screen.html.
const SCREEN = '/dj/screen.html'
const spotify = (s) => `https://open.spotify.com/search/${encodeURIComponent(`${s.title} ${s.artist}`.trim())}`
const votes = (n) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'голос' : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? 'голоси' : 'голосів'}`

// Інструменти діджея на головній: обкладинки для вибору й опис обраного, як у каталозі ігор.
export function DjShowcase({ text, paid }) {
  const [active, setActive] = useState(0)
  const tool = text.tools[active]
  return (
    <>
      <div className="dj-tools">
        {text.tools.map((x, i) => (
          <button key={x.id} className="thumb" type="button" aria-pressed={i === active} onClick={() => setActive(i)}>
            <img src={x.cover} width="1280" height="720" alt={x.shot} loading="lazy" />
            <span>{x.title}</span>
          </button>
        ))}
      </div>
      <div className="info dj-info">
        <div className="info-copy">
          <h3>{tool.title}</h3>
          <p>{tool.text}</p>
          <div className="offer-show-ctas">
            <a className="gold-button" href={paid ? tool.href : '#tariffs'}>{tool.cta}</a>
            <a className="text-link" href={tool.sampleHref}>{tool.sample}</a>
          </div>
        </div>
        <div>
          <h4>{text.how}</h4>
          <ol className="howto">{tool.steps.map((x) => <li key={x}>{x}</li>)}</ol>
        </div>
      </div>
    </>
  )
}

// Генератор QR спільний з іграми й підвантажується лише тут.
function useQr(url) {
  const [svg, setSvg] = useState('')
  useEffect(() => {
    let alive = true
    const make = () => { if (!alive) return; const q = window.qrcode(0, 'M'); q.addData(url); q.make(); setSvg(q.createSvgTag({ cellSize: 8, margin: 0, scalable: true })) }
    if (window.qrcode) { make(); return () => { alive = false } }
    const s = document.createElement('script'); s.src = '/games/_shared/qrcode.js'; s.onload = make; document.head.append(s)
    return () => { alive = false }
  }, [url])
  return svg
}

const Art = ({ s }) => (s.cover ? <img className="dj-art" src={s.cover} alt="" loading="lazy" /> : <span className="dj-art" aria-hidden="true">{(s.artist || s.title).slice(0, 1).toUpperCase()}</span>)

function NowPlaying({ playing, show, hide }) {
  return (
    <div className="dj-now">
      <Art s={playing} />
      <div className="dj-song"><p>Зараз грає, на екрані 3 хвилини</p><h3>{playing.title}</h3><p>{[playing.artist, playing.by].filter(Boolean).join(', ')}</p></div>
      <div className="dj-row">
        {playing.dedication && <button type="button" onClick={show}>Присвята на екран</button>}
        <button type="button" onClick={hide}>Прибрати з екрана</button>
      </div>
    </div>
  )
}

function Closed({ songs, act }) {
  return (
    <details className="dj-closed">
      <summary>Прибрані з черги: {songs.length}</summary>
      <ul>{songs.map((s) => <li key={s.id}><span><b>{s.title}</b>{s.artist && `, ${s.artist}`} ({s.status === 'done' ? 'зіграно' : 'відхилено'})</span><button type="button" onClick={() => act(s, 'take')}>Повернути</button></li>)}</ul>
    </details>
  )
}

function Queue({ songs, on, act }) {
  if (!songs.length) return <p className="dj-empty">{on ? 'Черга порожня. Щойно гість замовить пісню, вона з’явиться тут.' : 'Почніть вечір, і гості зможуть замовляти пісні за QR-кодом.'}</p>
  return (
    <ul className="dj-queue">
      {songs.map((s) => (
        <li key={s.id}>
          <Art s={s} />
          <div className="dj-song">
            <h3>{s.title}</h3>
            <p>{s.artist || (s.status === 'new' ? 'Вписано своїми словами. Гості побачать після «Беру»' : 'Вписано своїми словами')}</p>
            <p>{s.by}, {votes(s.votes)}{s.status === 'take' && <b>, взято</b>}</p>
            {s.dedication && <blockquote>{s.dedication}</blockquote>}
          </div>
          <div className="dj-acts">
            <a className="dj-spotify" href={spotify(s)} target="_blank" rel="noopener noreferrer">Відкрити в Spotify</a>
            <div>
              {s.status === 'new' && <button type="button" onClick={() => act(s, 'take')}>Беру</button>}
              <button type="button" onClick={() => act(s, 'done')}>Зараз грає</button>
              <button type="button" onClick={() => act(s, 'no')}>Ні</button>
              {s.dedication && <button type="button" onClick={() => act(s, 'show')}>Присвята на екран</button>}
            </div>
          </div>
        </li>
      ))}
    </ul>
  )
}

function Feedback({ items, telegram, onDelete }) {
  return (
    <>
      {!telegram && <p className="dj-note">Прив’яжіть Telegram у <a href="#cabinet">кабінеті</a>, у розділі «Профіль», і заявки приходитимуть вам одразу.</p>}
      {!items.length ? <p className="dj-empty">Тут з’являться відгуки гостей і заявки на нові свята.</p> : (
        <ul className="dj-feedback">
          {items.map((f) => (
            <li key={f.id}>
              <div>
                <h3>{f.kind === 'lead' ? `Заявка: ${f.name}` : `${f.stars} з 5, ${f.name}`}</h3>
                {f.kind === 'lead' ? <p><a href={`tel:${f.phone.replace(/[^\d+]/g, '')}`}>{f.phone}</a>{f.date && `, ${f.date}`}</p> : f.text && <p>{f.text}</p>}
                <time dateTime={f.createdAt}>{new Date(f.createdAt).toLocaleString('uk-UA', { dateStyle: 'long', timeStyle: 'short' })}</time>
              </div>
              <button type="button" onClick={() => { if (window.confirm('Видалити цей запис?')) onDelete(f) }}>Видалити</button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function Ban({ page, save }) {
  const [value, setValue] = useState('')
  const [msg, setMsg] = useState('')
  const put = async (ban) => { const r = await save({ ...page, ban }); setMsg(r.ok ? '' : r.data.error); return r.ok }
  async function add(e) { e.preventDefault(); const v = value.trim(); if (v.length < 2) return; if (await put([...page.ban, v])) setValue('') }
  return (
    <>
      <form className="dj-ban" onSubmit={add}>
        <label>Пісня або виконавець<input value={value} onChange={(e) => setValue(e.target.value)} maxLength={60} required minLength={2} /></label>
        <button className="gold-button" type="submit">Додати</button>
      </form>
      {msg && <p className="form-message error" role="alert">{msg}</p>}
      <ul className="dj-chips">{page.ban.map((b) => <li key={b}>{b}<button type="button" aria-label={`Прибрати «${b}»`} onClick={() => put(page.ban.filter((x) => x !== b))}>×</button></li>)}</ul>
      <p className="dj-note">Гість побачить біля такої пісні «Сьогодні не граємо» і не зможе її замовити.</p>
    </>
  )
}

function GuestPage({ page, save }) {
  const [draft, setDraft] = useState(page)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const url = `${window.location.origin}/q/${page.code}`
  const svg = useQr(url)
  const field = (key, label, props) => <label>{label}<input value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} {...props} /></label>
  async function submit(e) {
    e.preventDefault(); setBusy(true)
    const r = await save({ ...draft, ban: page.ban })
    setBusy(false); setMsg(r.ok ? { type: 'success', text: 'Збережено.' } : { type: 'error', text: r.data.error })
    if (r.ok) setDraft(r.data.page)
  }
  async function copy() { try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { window.prompt('Скопіюйте посилання:', url) } }
  return (
    <div className="dj-guest">
      <div className="dj-card">
        <div className="dj-print">
          <div className="dj-qr" role="img" aria-label="QR-код сторінки гостя" dangerouslySetInnerHTML={{ __html: svg }} />
          <b>Замов свою пісню</b>
          <span>{page.name}</span>
        </div>
        <p className="dj-note">Цей код не змінюється: роздрукуйте один раз і користуйтеся на кожному святі.</p>
        <div className="dj-row">
          <button type="button" onClick={() => window.print()}>Роздрукувати</button>
          <button type="button" onClick={copy}>{copied ? 'Скопійовано' : 'Скопіювати посилання'}</button>
          <a href={url} target="_blank" rel="noopener noreferrer">Відкрити як гість</a>
        </div>
      </div>
      <form className="dj-form" onSubmit={submit}>
        {field('name', 'Ім’я, яке бачать гості', { required: true, minLength: 2, maxLength: 60 })}
        {field('tipUrl', 'Посилання для чайових', { maxLength: 300, placeholder: 'https://send.monobank.ua/jar/…', inputMode: 'url' })}
        <p className="dj-note">Гроші йдуть напряму вам. Без посилання кнопки «Подякувати чайовими» не буде.</p>
        {field('telegram', 'Telegram', { maxLength: 120, placeholder: '@nick' })}
        {field('instagram', 'Instagram', { maxLength: 120, placeholder: '@nick' })}
        {field('phone', 'Телефон', { type: 'tel', maxLength: 24 })}
        <p className="dj-note">Контакти видно, коли вечір не йде: гість, який забрав картку додому, зможе вас знайти.</p>
        {msg && <p className={`form-message ${msg.type}`} role={msg.type === 'error' ? 'alert' : 'status'}>{msg.text}</p>}
        <button className="gold-button" type="submit" disabled={busy}>{busy ? 'Зберігаємо…' : 'Зберегти'}</button>
      </form>
    </div>
  )
}

// Нове замовлення видно й з іншої вкладки: лічильник у назві та, за бажанням, тихий сигнал.
const SOUND = 'fh-dj-sound'
function ping(ctx) {
  const at = ctx.currentTime
  for (const [f, d] of [[880, 0], [1320, 0.12]]) {
    const o = ctx.createOscillator(), g = ctx.createGain()
    o.frequency.value = f; g.gain.setValueAtTime(0, at + d); g.gain.linearRampToValueAtTime(0.08, at + d + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, at + d + 0.35)
    o.connect(g).connect(ctx.destination); o.start(at + d); o.stop(at + d + 0.4)
  }
}
function useNews(state) {
  const [sound, setSound] = useState(() => { try { return localStorage.getItem(SOUND) === '1' } catch { return false } })
  const ctx = useRef(null), known = useRef(null), missed = useRef(0), title = useRef(document.title)
  const wake = useCallback(() => { try { ctx.current ??= new AudioContext(); ctx.current.resume() } catch { /* звук недоступний */ } }, [])
  useEffect(() => {
    if (!sound) return undefined
    window.addEventListener('pointerdown', wake); return () => window.removeEventListener('pointerdown', wake) // звук дозволений лише після дотику до сторінки
  }, [sound, wake])
  useEffect(() => {
    if (!state) return
    const ids = [...state.songs, ...state.feedback].map((x) => x.id), old = known.current
    known.current = new Set([...(old || []), ...ids, ...(state.closed || []).map((x) => x.id)])
    const fresh = old ? ids.filter((id) => !old.has(id)).length : 0
    if (!fresh) return
    if (sound && ctx.current) ping(ctx.current)
    if (document.hidden) { missed.current += fresh; document.title = `(${missed.current}) ${title.current}` }
  }, [state, sound])
  useEffect(() => {
    const base = title.current, seen = () => { if (!document.hidden) { missed.current = 0; document.title = base } }
    document.addEventListener('visibilitychange', seen); return () => { document.removeEventListener('visibilitychange', seen); document.title = base }
  }, [])
  const toggle = () => { const next = !sound; setSound(next); try { localStorage.setItem(SOUND, next ? '1' : '0') } catch { /* сховище недоступне */ } if (next) { wake(); if (ctx.current) ping(ctx.current) } }
  return [sound, toggle]
}

const iso = (shift) => { const d = new Date(); d.setDate(d.getDate() + shift); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

function StartEvening({ user, onStart, busy }) {
  const [events, setEvents] = useState([])
  const [timingId, setTimingId] = useState('')
  useEffect(() => {
    let alive = true
    api('/api/timings').then((r) => { if (alive && r.ok) setEvents((r.data.timings || []).filter((t) => t.date <= iso(1) && t.endDate >= iso(-1))) })
    return () => { alive = false }
  }, [])
  const startsDay = !user.isAdmin && !user.access?.active && user.access?.pendingDayPasses > 0
  return (
    <form className="dj-start" onSubmit={(e) => { e.preventDefault(); if (!startsDay || window.confirm('Зараз почнуться 24 години вашого доступу «День». Почати вечір?')) onStart(timingId) }}>
      {events.length > 0 && <label>Яке свято<select value={timingId} onChange={(e) => setTimingId(e.target.value)}><option value="">Без прив’язки до свята</option>{events.map((t) => <option key={t.id} value={t.id}>{t.title || 'Свято без назви'}</option>)}</select></label>}
      <button className="gold-button" type="submit" disabled={busy}>Почати вечір</button>
    </form>
  )
}

export function DjPage({ user, view }) {
  const [page, setPage] = useState(null)
  const [state, setState] = useState(null)
  const [telegram, setTelegram] = useState(true)
  const [ownTab, setOwnTab] = useState('queue')
  // Анкети живуть в адресі (#dj?form=…), щоб кнопка в Telegram і «Назад» у браузері вели куди треба.
  const tab = view.startsWith('form') ? 'forms' : ownTab
  const openForm = (id) => { window.location.hash = id ? `#dj?form=${id}` : '#dj?forms' }
  const setTab = (id) => { if (id === 'forms') openForm(''); else { setOwnTab(id); if (view) window.location.hash = '#dj' } }
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [sound, toggleSound] = useNews(state)
  const turn = useRef(0) // відповідь на старий запит не має перекрити свіжу дію

  const load = useCallback(async () => {
    const r = await api('/api/dj/mine')
    if (r.ok) { setPage(r.data.page); setState(r.data.state); setTelegram(r.data.telegram); setError('') } else if (r.data.code === 'payment') window.location.replace('#tariffs')
    else setError(r.data.error || 'Не вдалося завантажити. Спробуйте ще раз.')
  }, [])
  // eslint-disable-next-line react-hooks/set-state-in-effect -- перше завантаження з сервера
  useEffect(() => { load() }, [load])
  useEffect(() => {
    if (!page) return undefined
    const id = setInterval(async () => {
      const n = turn.current, r = await api('/api/dj/mine/state')
      if (r.ok && n === turn.current) setState(r.data.state)
    }, 3000)
    return () => clearInterval(id)
  }, [page])

  useEffect(() => { if (!notice) return undefined; const id = setTimeout(() => setNotice(''), 8000); return () => clearTimeout(id) }, [notice])

  async function send(path, options) {
    turn.current += 1
    const r = await api(`/api/dj/mine${path}`, options)
    turn.current += 1
    if (r.ok) { if (r.data.state) setState(r.data.state); setNotice('') } else setNotice(r.data.error || 'Не вийшло. Спробуйте ще раз.')
    return r
  }
  async function evening(on, timingId) {
    setBusy(true); const r = await send('/evening', { method: 'POST', body: { on, timingId: timingId || undefined } }); setBusy(false)
    if (r.ok && on) setTab('queue')
  }
  async function act(s, what) {
    if (what === 'hide') { await send('/playing', { method: 'DELETE' }); return }
    if (what === 'show') { const r = await send(`/songs/${s.id}/show`, { method: 'POST' }); if (r.ok) setNotice('Присвята на екрані на 10 секунд.'); return }
    if (what === 'done' || what === 'no') setState((v) => ({ ...v, songs: v.songs.filter((x) => x.id !== s.id) }))
    await send(`/songs/${s.id}`, { method: 'POST', body: { status: what } })
  }
  async function save(next) {
    const r = await api('/api/dj/mine', { method: 'PUT', body: { name: next.name, phone: next.phone, telegram: next.telegram, instagram: next.instagram, tipUrl: next.tipUrl, ban: next.ban } })
    if (r.ok) setPage(r.data.page)
    return r
  }

  if (error) return <main className="cabinet dj"><h1>Для діджея</h1><p className="form-message error" role="alert">{error}</p><button className="small-button" type="button" onClick={load}>Спробувати ще раз</button></main>
  if (!page || !state) return <main className="cabinet dj"><p className="empty" role="status">Завантаження…</p></main>
  const tabs = [['queue', 'Черга', state.songs.length], ['forms', 'Анкети', 0], ['ban', 'Не ставити', 0], ['feedback', 'Відгуки й заявки', state.feedback.length], ['guest', 'QR і сторінка гостя', 0]]
  return (
    <main className="cabinet dj">
      <div className="dj-head">
        <div>
          <h1>{state.on ? 'Вечір іде' : 'Для діджея'}</h1>
          <p>{state.on ? (state.eventTitle || 'Гості можуть замовляти пісні') : 'Екран під музику, QR-код для гостей, черга пісень і анкети замовників'}</p>
        </div>
        <div className="dj-row">
          <a href={SCREEN} target="_blank" rel="noopener noreferrer">Відкрити великий екран</a>
          <button type="button" aria-pressed={sound} onClick={toggleSound}>{sound ? 'Сигнал увімкнено' : 'Сигнал вимкнено'}</button>
          {state.on && <button type="button" disabled={busy} onClick={() => { if (window.confirm('Завершити вечір? Черга пісень очиститься, відгуки й заявки залишаться.')) evening(false) }}>Завершити вечір</button>}
        </div>
      </div>
      {!state.on && tab !== 'forms' && <StartEvening user={user} onStart={(id) => evening(true, id)} busy={busy} />}
      {notice && <p className="dj-notice" role="status">{notice}</p>}
      <div className="dj-tabs" role="group" aria-label="Розділи">
        {tabs.map(([id, label, n]) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>{label}{n > 0 && ` ${n}`}</button>)}
      </div>
      {tab === 'queue' && state.playing && <NowPlaying playing={state.playing} show={() => act(state.playing, 'show')} hide={() => act(state.playing, 'hide')} />}
      {tab === 'queue' && <Queue songs={state.songs} on={state.on} act={act} />}
      {tab === 'queue' && state.closed?.length > 0 && <Closed songs={state.closed} act={act} />}
      {tab === 'forms' && <Forms formId={new URLSearchParams(view).get('form') || ''} open={openForm} />}
      {tab === 'ban' && <Ban page={page} save={save} />}
      {tab === 'feedback' && <Feedback items={state.feedback} telegram={telegram} onDelete={(f) => send(`/feedback/${f.id}`, { method: 'DELETE' })} />}
      {tab === 'guest' && <GuestPage page={page} save={save} />}
    </main>
  )
}
