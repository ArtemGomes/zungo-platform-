import { useCallback, useEffect, useState } from 'react'
import { api } from './api'

// Анкети замовників: діджей надсилає посилання /a/<код> (public/dj/form.html), а тут бачить відповіді й зміни.
const TYPES = { wedding: 'Весілля', birthday: 'День народження', corporate: 'Корпоратив' }
const PLACES = { cer: 'На церемонії', hall: 'У залі' }
const plural = (n) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'зміна' : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? 'зміни' : 'змін'}`
const day = (date, options) => (date ? new Intl.DateTimeFormat('uk-UA', options).format(new Date(`${date}T12:00`)) : '')
const fullDate = (date) => (date ? `${day(date, { day: 'numeric', month: 'long', year: 'numeric' })}, ${day(date, { weekday: 'long' })}` : 'Дату не вказано')
const link = (form) => `${window.location.origin}/a/${form.code}`
const spotify = (s) => `https://open.spotify.com/search/${encodeURIComponent(`${s.title} ${s.artist}`.trim())}`
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const listName = (form, key) => (key === 'stop' ? 'Стоп-лист' : form.type === 'wedding' ? 'Улюблені пісні' : 'Бажані пісні')
const where = (form, id, v) => (form.exits.includes(id) ? (v.at || ['cer', 'hall']).map((p, i) => (i ? PLACES[p].toLowerCase() : PLACES[p])).join(' і ') : '')

function asText(form) {
  const song = (s) => (s.file ? `${s.title} (файл замовника)` : s.link ? `${s.title}: ${s.link}` : s.artist ? `${s.artist} - ${s.title}` : s.title)
  const out = [form.names, fullDate(form.date), form.place].filter(Boolean)
  for (const [name, moms] of form.groups) {
    const rows = moms.filter(([id]) => form.mom[id]?.song).map(([id, title]) => { const v = form.mom[id]; return `${title}: ${[song(v.song), where(form, id, v), v.note].filter(Boolean).join('. ')}` })
    if (rows.length) out.push('', name, ...rows)
  }
  for (const key of ['want', 'stop']) if (form[key].length) out.push('', listName(form, key), ...form[key].map(song))
  if (form.style) out.push('', 'Виконавці та стилі', form.style)
  if (form.text) out.push('', 'Побажання', form.text)
  return out.join('\n')
}

function CopyButton({ text, children, className }) {
  const [done, setDone] = useState(false)
  async function copy() {
    try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 2000) } catch { window.prompt('Скопіюйте:', text) }
  }
  return <button type="button" className={className} onClick={copy}>{done ? 'Скопійовано' : children}</button>
}

function Song({ song, src, label, place, note, fresh, open = true }) {
  return (
    <li className={label ? 'dj-song-row with-label' : 'dj-song-row'}>
      {label && <div className="dj-moment">{label}{place && <small>{place}</small>}{fresh && <small className="dj-fresh">Змінено</small>}</div>}
      {song.cover ? <img className="dj-art" src={song.cover} alt="" loading="lazy" /> : <span className="dj-art" aria-hidden="true">{song.link || song.file ? '♪' : (song.artist || song.title).slice(0, 1).toUpperCase()}</span>}
      <div className="dj-song"><b>{song.title}</b>{song.artist && <p>{song.artist}</p>}{song.file && <p>Файл замовника, {Math.max(0.1, song.file.size / 1048576).toFixed(1).replace('.', ',')} МБ</p>}{song.expired && <p>Файл видалено після свята</p>}{!label && fresh && <small className="dj-fresh">Нове</small>}{note && <p className="dj-song-note">{note}</p>}</div>
      {open && !song.expired && (song.file ? <a className="dj-open" href={`${src}?download=1`}>Завантажити</a> : song.link ? <a className="dj-open" href={song.link} target="_blank" rel="noopener noreferrer">Відкрити</a> : <a className="dj-spotify" href={spotify(song)} target="_blank" rel="noopener noreferrer" aria-label={`Відкрити в Spotify: ${song.title}`}>Spotify</a>)}
      {song.file && <audio controls preload="none" src={src} aria-label={`Послухати: ${song.title}`} />}
    </li>
  )
}

function FormView({ id, back, telegram }) {
  const [form, setForm] = useState(null)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    const r = await api(`/api/dj/mine/forms/${encodeURIComponent(id)}`)
    if (r.ok) { setForm((old) => (old && old.version > r.data.form.version ? old : r.data.form)); setError('') } else setError(r.data.error || 'Не вдалося завантажити. Спробуйте ще раз.')
  }, [id])
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- завантаження з сервера
    load()
    const timer = setInterval(() => { if (!document.hidden) load() }, 15000)
    return () => clearInterval(timer)
  }, [load])
  async function seen() {
    const r = await api(`/api/dj/mine/forms/${form.id}/seen`, { method: 'POST', body: { version: form.version } })
    if (r.ok) setForm(r.data.form); else setError(r.data.error)
  }
  async function remove() {
    if (!window.confirm(`Видалити анкету «${form.names || 'Без імені'}»? Посилання замовника перестане працювати, а відповіді зникнуть.`)) return
    const r = await api(`/api/dj/mine/forms/${form.id}`, { method: 'DELETE' })
    if (r.ok) back(); else setError(r.data.error)
  }
  const top = <button type="button" className="dj-back" onClick={back}>← Усі анкети</button>
  if (!form) return <>{top}{error ? <p className="form-message error" role="alert">{error}</p> : <p className="dj-empty" role="status">Завантаження…</p>}</>
  const fresh = (key) => form.changes.some((c) => c.k === key)
  // Ключ зміни в списку складає сервер, тому шукаємо за текстом запису.
  const freshSong = (key, s) => form.changes.some((c) => c.k.startsWith(`${key}:`) && c.t.includes(s.link || `«${s.title}»`))
  const moms = form.groups.flatMap(([, l]) => l)
  const fileUrl = (s) => `/api/dj/mine/forms/${form.id}/file/${s.id}`
  const missing = moms.filter(([m]) => !form.mom[m]?.song && !form.mom[m]?.off).map(([, n]) => n)
  const off = moms.filter(([m]) => form.mom[m]?.off).map(([, n]) => n)
  return (
    <>
      {top}
      <div className="dj-form-head">
        <div><h2>{form.names || 'Без імені'}</h2><p>{[fullDate(form.date), TYPES[form.type], form.place].filter(Boolean).join('. ')}</p></div>
        <div className="dj-row"><CopyButton text={link(form)}>Скопіювати посилання</CopyButton>{form.type && <CopyButton text={asText(form)}>Скопіювати список</CopyButton>}<a href={link(form)} target="_blank" rel="noopener noreferrer">Відкрити як замовник</a></div>
      </div>
      {error && <p className="form-message error" role="alert">{error}</p>}
      <div className="dj-form-cols">
        <div>
          {!form.type && <p className="dj-empty">Замовник ще не заповнив анкету. Надішліть йому посилання:<br /><b>{link(form)}</b></p>}
          {form.groups.map(([name, list]) => { const rows = list.filter(([m]) => form.mom[m]?.song); return rows.length > 0 && <section key={name}><h3>{name}</h3><ul>{rows.map(([m, title]) => <Song key={form.mom[m].song.id} label={title} song={form.mom[m].song} src={fileUrl(form.mom[m].song)} note={form.mom[m].note} place={where(form, m, form.mom[m])} fresh={fresh(`m:${m}`)} />)}</ul></section> })}
          {form.type && ['want', 'stop'].map((key) => <section key={key}><h3>{listName(form, key)}{form[key].length > 0 && ` (${form[key].length})`}</h3>{form[key].length ? <ul>{form[key].map((s) => <Song key={s.id} song={s} src={fileUrl(s)} fresh={freshSong(key, s)} open={key === 'want' || Boolean(s.link)} />)}</ul> : <p className="dj-note">Поки порожньо.</p>}</section>)}
          {form.style && <section><h3>Виконавці та стилі</h3><p className="dj-wish">{form.style}</p></section>}
          {form.text && <section><h3>Побажання</h3><p className="dj-wish">{form.text}</p></section>}
        </div>
        <aside>
          {form.changes.length > 0 ? <div className="dj-box"><h3>{plural(form.changes.length)}</h3><ul className="dj-changes">{form.changes.map((c) => <li key={c.k}>{c.t}</li>)}</ul><button type="button" className="gold-button" onClick={seen}>Переглянуто</button></div> : form.type && <div className="dj-box"><h3>Нових змін немає</h3></div>}
          {!telegram && <div className="dj-box"><p>Прив’яжіть Telegram у <a href="#cabinet">кабінеті</a>, у розділі «Профіль», і зміни приходитимуть вам туди.</p></div>}
          {form.type && missing.length > 0 && <div className="dj-box"><h3>Ще не обрано</h3><p>{missing.join(', ')}</p></div>}
          {off.length > 0 && <div className="dj-box"><h3>Цього не буде</h3><p>{off.join(', ')}</p></div>}
        </aside>
      </div>
      <button type="button" className="dj-delete" onClick={remove}>Видалити анкету</button>
    </>
  )
}

const Row = ({ form, open }) => (
  <li>
    <button type="button" className="dj-event" onClick={() => open(form.id)}>
      <span className="dj-day">{day(form.date, { day: 'numeric' }) || '?'}<small>{day(form.date, { day: 'numeric', month: 'long' }).replace(/^\d+\s*/, '')}</small></span>
      <span className="dj-event-name"><b>{form.names || 'Без імені'}</b><small>{[TYPES[form.type] || 'Ще не заповнено', form.place].filter(Boolean).join(', ')}</small></span>
      {form.changes > 0 && <span className="dj-tag">{plural(form.changes)}</span>}
    </button>
  </li>
)

export function Forms({ formId, open }) {
  const [forms, setForms] = useState(null)
  const [telegram, setTelegram] = useState(true)
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState({ names: '', date: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    const r = await api('/api/dj/mine/forms')
    if (r.ok) { setForms(r.data.forms); setTelegram(r.data.telegram); setError('') } else setError(r.data.error || 'Не вдалося завантажити. Спробуйте ще раз.')
  }, [])
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- завантаження з сервера; після повернення з анкети список оновлюється
    load()
    if (formId) return undefined
    const timer = setInterval(() => { if (!document.hidden) load() }, 15000)
    return () => clearInterval(timer)
  }, [load, formId])
  async function create(e) {
    e.preventDefault(); setBusy(true)
    const r = await api('/api/dj/mine/forms', { method: 'POST', body: draft })
    setBusy(false)
    if (!r.ok) { setError(r.data.error); return }
    setAdding(false); setDraft({ names: '', date: '' }); setError(''); open(r.data.form.id)
  }
  if (formId) return <FormView key={formId} id={formId} back={() => open('')} telegram={telegram} />
  const now = today(), next = (forms || []).filter((f) => !f.date || f.date >= now), past = (forms || []).filter((f) => f.date && f.date < now).reverse()
  return (
    <>
      <div className="dj-form-head"><p>Надішліть замовнику посилання. Він сам обере пісні, а ви побачите кожну зміну.</p>{!adding && <button type="button" className="gold-button" onClick={() => setAdding(true)}>Нова анкета</button>}</div>
      {adding && (
        <form className="dj-new" onSubmit={create}>
          <label>Замовник<input value={draft.names} onChange={(e) => setDraft({ ...draft, names: e.target.value })} required maxLength={80} placeholder="Наприклад: Ірина й Максим" autoFocus /></label>
          <label>Дата свята<input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} /></label>
          <button className="gold-button" type="submit" disabled={busy}>{busy ? 'Створюємо…' : 'Створити посилання'}</button>
        </form>
      )}
      {error && <p className="form-message error" role="alert">{error}</p>}
      {!forms ? !error && <p className="dj-empty" role="status">Завантаження…</p> : <>
        {next.length ? <ul className="dj-events">{next.map((f) => <Row key={f.id} form={f} open={open} />)}</ul> : <p className="dj-empty">Майбутніх свят поки немає.</p>}
        {past.length > 0 && <details className="dj-closed"><summary>Минулі свята: {past.length}</summary><ul className="dj-events">{past.map((f) => <Row key={f.id} form={f} open={open} />)}</ul></details>}
      </>}
    </>
  )
}
