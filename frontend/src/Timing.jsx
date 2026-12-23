import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'
import { hasPaidAccess } from './access'
import { addDays, daysBetween, hhmm, itemTime, keepStart, parseTime, schedule, toDate, toIso, whereNow } from './timingSchedule'
import './fonts.css'
import './Timing.css'

// Таймінги свят: вітрина на головній, список і конструктор (#timings), сторінка за посиланням (/t/<код>).
const FORMATS = { wedding: 'Весілля', corporate: 'Корпоратив', birthday: 'День народження', graduation: 'Випускний', conference: 'Конференція', gala: 'Гала-вечеря', other: 'Інше' }
const START = { wedding: 810, corporate: 1080, birthday: 1020, graduation: 1020, conference: 510, gala: 960, other: 1080 }
const KINDS = { '': 'Команді', music: 'Музика', light: 'Світло', video: 'Відео', effect: 'Ефект', warn: 'Увага' }
const PRESETS = [['Новий блок', 50], ['Музична пауза', 30, 'break'], ['Церемонія', 30], ['Перший танець', 10], ['Традиційний блок', 40], ['Нагородження', 30], ['Аукціон', 30], ['Фотосесія', 30, 'break'], ['Торт', 20], ['Дискотека', 90]]
const IDEAS = ['Вступне слово ведучого', 'Перший тост', 'Слово батьків', 'Слово гостей', 'Перший танець', 'Танець нареченої з татом', 'Зняття фати', 'Родинне вогнище', 'Букет нареченої', 'Бутоньєрка', 'Винесення торта', 'Вікторина', 'Конкурс', 'Аукціон', 'Вручення подарунків', 'Слово керівника', 'Розіграш призів', 'Відеопривітання', 'Спільне фото', 'Музичний номер', 'Танцювальний сет', 'Фінальний танець', 'Слова подяки']
const MAX_DAYS = 7

const sid = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0')
const newItem = (text = '', more = {}) => ({ id: sid(), text, time: null, list: '', game: null, team: '', kind: '', me: '', ...more })
const newBlock = (title, dur, type = 'block') => ({ id: sid(), type, title, place: '', start: null, dur, items: [] })
const fmt = (iso, options) => new Intl.DateTimeFormat('uk-UA', options).format(toDate(iso))
const lines = (s) => (s || '').split('\n').map((x) => x.trim()).filter(Boolean)
function dateLabel(t) {
  if (!t.date) return ''
  const full = { day: 'numeric', month: 'long', year: 'numeric' }
  if (t.endDate === t.date) return fmt(t.date, full)
  const same = t.date.slice(0, 7) === t.endDate.slice(0, 7)
  return `${fmt(t.date, same ? { day: 'numeric' } : { day: 'numeric', month: 'long' })}–${fmt(t.endDate, full)}`
}
const formatLabel = (t) => (t.format === 'other' && t.formatName?.trim()) || FORMATS[t.format]
const used = (list, key) => [...new Set(list.map((t) => t[key]?.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'uk'))
const minutes = (n) => (n >= 60 ? `${Math.floor(n / 60)} год${n % 60 ? ` ${n % 60} хв` : ''}` : `${n} хв`)

/* ---------- Вітрина на головній ---------- */
export function TimingShowcase({ text, href }) {
  return (
    <div className="offer-show tm-show">
      <div>
        <h3>{text.title}</h3>
        <p className="offer-show-text">{text.text}</p>
        <ul>{text.points.map((p) => <li key={p}>{p}</li>)}</ul>
        <div className="offer-show-ctas">
          <a className="gold-button" href={href}>{text.cta}</a>
          <a className="text-link" href="/t/pryklad">{text.sample}</a>
        </div>
      </div>
      <div className="tm-mock" aria-hidden="true">
        {text.mock.map(([time, title, items, cue]) => (
          <div key={time} className={items ? '' : 'is-break'}><time>{time}</time><div><b>{title}</b>{items?.map((i) => <p key={i}>{i}</p>)}{cue && <p className="tm-mock-cue">{cue}</p>}</div></div>
        ))}
      </div>
    </div>
  )
}

/* ---------- Програма: перегляд і день свята ---------- */
function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(id) }, [])
  return now
}
// Галочки «зроблено» — особисті для кожного пристрою, на саму програму не впливають.
function useChecks(key) {
  const [done, setDone] = useState(() => { try { return JSON.parse(localStorage.getItem(key)) || {} } catch { return {} } })
  const toggle = (id) => setDone((d) => {
    const next = { ...d, [id]: !d[id] }
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* Storage may be unavailable. */ }
    return next
  })
  return [done, toggle]
}
function DayTabs({ timing, day, setDay }) {
  if (timing.days.length < 2) return null
  return (
    <div className="tm-days" role="group" aria-label="Дні події">
      {timing.days.map((_, i) => <button key={i} type="button" aria-pressed={day === i} onClick={() => setDay(i)}>{fmt(addDays(timing.date, i), { day: 'numeric', month: 'long' })}</button>)}
    </div>
  )
}

function Program({ timing, team = false, launch = false, storageKey, day: fixedDay, setDay: setFixedDay }) {
  const at = useNow()
  const live = timing.date ? whereNow(timing.date, timing.days, at) : null
  const [own, setOwn] = useState(live?.day ?? 0)
  const [day, setDay] = setFixedDay ? [fixedDay, setFixedDay] : [Math.min(own, timing.days.length - 1), setOwn]
  const [done, toggle] = useChecks(storageKey || 'tm')
  const blocks = timing.days[day].blocks
  const rows = schedule(blocks)
  const now = live?.day === day ? live.now : null
  const current = now == null ? -1 : rows.findLastIndex((r) => r.from != null && r.from <= now && (r.to == null || now < r.to))
  const next = now == null ? -1 : rows.findIndex((r) => r.from != null && r.from > now)

  return (
    <>
      <DayTabs timing={timing} day={day} setDay={setDay} />
      {now != null && (current >= 0 || next >= 0) && (
        <p className="tm-now" role="status">
          {current >= 0 && <span>Зараз: <b>{blocks[current].title || 'Блок'}</b>{rows[current].to != null && `, ще ${minutes(rows[current].to - now)}`}</span>}
          {next >= 0 && <span>Далі о {hhmm(rows[next].from)}: <b>{blocks[next].title || 'Блок'}</b></span>}
        </p>
      )}
      <ol className="tm-program">
        {blocks.map((b, i) => {
          const r = rows[i]
          return (
            <li key={b.id} className={`${b.type === 'break' ? 'is-break' : ''} ${i === current ? 'is-now' : ''}`} aria-current={i === current ? 'time' : undefined}>
              <p className="tm-time">{r.from != null && <><b>{hhmm(r.from)}</b>{r.to != null && r.to > r.from && <span>–{hhmm(r.to)}</span>}</>}</p>
              <div>
                <h2>{b.title || (b.type === 'break' ? 'Перерва' : 'Блок')}</h2>
                {b.place && <p className="tm-place">{b.place}</p>}
                <ul>
                  {b.items.filter((x) => x.text || x.list || x.team || x.me).map((x) => (
                    <li key={x.id} className={done[x.id] ? 'is-done' : ''}>
                      <div className="tm-item">
                        {team && <input type="checkbox" checked={!!done[x.id]} onChange={() => toggle(x.id)} aria-label={`Зроблено: ${x.text}`} />}
                        <span>{x.time != null && <b className="tm-at">{hhmm(x.time)} </b>}{x.text}</span>
                        {launch && x.game && <a href={`/games/${x.game}/host.html`} target="_blank" rel="noreferrer">Запустити гру</a>}
                      </div>
                      {x.team && <p className={`tm-cue ${x.kind === 'warn' ? 'is-warn' : ''}`}><b>{KINDS[x.kind || '']}:</b> {x.team}</p>}
                      {x.me && <p className="tm-me"><b>Лише для мене:</b> {x.me}</p>}
                      {lines(x.list).length > 0 && (
                        <details open={lines(x.list).length <= 8}><summary>Список, {lines(x.list).length}</summary>
                          <ul>{lines(x.list).map((l, k) => {
                            const id = `${x.id}-${k}-${l}`
                            return <li key={id} className={done[id] ? 'is-done' : ''}>{team ? <label><input type="checkbox" checked={!!done[id]} onChange={() => toggle(id)} />{l}</label> : l}</li>
                          })}</ul>
                        </details>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          )
        })}
      </ol>
      {!blocks.length && <p className="tm-empty">На цей день програми ще немає.</p>}
    </>
  )
}

/* ---------- Сторінка за посиланням ---------- */
export function TimingPage({ token }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [takeHref, setTakeHref] = useState('/#tariffs')
  const role = data?.role

  const load = useCallback(async () => {
    const r = await api(`/api/timings/shared/${token}`)
    if (r.ok) { setError(null); return setData((d) => (d && d.timing.version === r.data.timing.version ? d : r.data)) }
    if (r.data.code === 'frozen') setError(['Таймінг тимчасово недоступний', 'Зв’яжіться з ведучим: він відкриє його знову.'])
    else if (r.status === 404) setError(['Таймінг не знайдено', 'Можливо, ведучий видалив його або надіслав нове посилання.'])
    else setData((d) => { if (!d) setError(['Не вдалося завантажити', 'Перевірте інтернет і оновіть сторінку.']); return d })
  }, [token])
  useEffect(() => { load() }, [load]) // eslint-disable-line react-hooks/set-state-in-effect
  // Посилання оновлюється саме: ведучий щось пересунув — усі бачать новий час.
  useEffect(() => {
    if (!role || role === 'edit' || role === 'sample') return undefined
    const id = setInterval(() => { if (!document.hidden) load() }, 20000)
    document.addEventListener('visibilitychange', load)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', load) }
  }, [role, load])
  useEffect(() => { if (role === 'sample') api('/api/auth/me').then((r) => { if (r.ok && hasPaidAccess(r.data.user)) setTakeHref('/#timings') }) }, [role])
  useEffect(() => { if (data) document.title = data.timing.title || `${formatLabel(data.timing)}: програма свята` }, [data])

  if (error) return <main className="tm-page"><div className="tm-wrap"><h1>{error[0]}</h1><p className="tm-sub">{error[1]}</p></div></main>
  if (!data) return <main className="tm-page"><p className="tm-wrap" role="status">Завантаження…</p></main>
  const { timing: t, host } = data
  if (role === 'edit') {
    return (
      <main className="tm-page"><div className="tm-wrap tm-wide">
        <TimingEditor initial={t} shared={token} intro={`Ви редагуєте разом із ведучим${host.name ? ` (${host.name})` : ''}. Зміни зберігаються самі.`} />
      </div></main>
    )
  }
  const place = [t.city, t.venue].filter(Boolean).join(', ')
  const facts = [t.guests && `Гостей: ${t.guests}`, t.style].filter(Boolean).join('. ')
  return (
    <main className={`tm-page tm-f-${t.format}`}>
      {role === 'sample' && <p className="offer-sample">Це приклад шаблону. <a href={takeHref}>Створити свій таймінг</a></p>}
      <div className="tm-wrap">
        <header className="tm-head">
          <h1>{t.title || formatLabel(t)}</h1>
          <p className="tm-sub">{[t.title && formatLabel(t), dateLabel(t), place].filter(Boolean).join(' · ')}</p>
          {facts && <p className="tm-sub">{facts}</p>}
          {host.name && <p className="tm-host">{host.name}{host.telegram && <a href={`https://t.me/${host.telegram}`} target="_blank" rel="noreferrer">@{host.telegram}</a>}{host.phone && <a href={`tel:${host.phone.replace(/[^\d+]/g, '')}`}>{host.phone}</a>}</p>}
          {t.teamNote && <p className="tm-note">{t.teamNote}</p>}
          {role !== 'sample' && <button className="tm-print" type="button" onClick={() => window.print()}>Друк або PDF</button>}
        </header>
        <Program timing={t} team={role !== 'client'} storageKey={`tm-done-${token}`} />
      </div>
    </main>
  )
}

/* ---------- Конструктор ---------- */
// Збереження саме, через мить після змін. Якщо тим часом зберіг хтось інший, нічого не затираємо, а питаємо.
function useAutosave(initial, url) {
  const [doc, setDoc] = useState(initial)
  const [status, setStatus] = useState('saved') // saved | dirty | saving | offline | conflict | error
  const [conflict, setConflict] = useState(null)
  const [error, setError] = useState('')
  const s = useRef({ doc: initial, version: initial.version, dirty: false, busy: false, timer: 0, stop: false })

  const saveRef = useRef(null)
  const save = useCallback(async () => {
    const c = s.current
    clearTimeout(c.timer)
    if (c.busy || !c.dirty || c.stop) return
    c.busy = true; c.dirty = false; setStatus('saving')
    const r = await api(url, { method: 'PUT', body: { ...c.doc, id: undefined, links: undefined, version: c.version } })
    c.busy = false
    if (r.ok) {
      c.version = r.data.version
      if (c.dirty) { c.timer = setTimeout(() => saveRef.current(), 300); setStatus('dirty') } else setStatus('saved')
    } else if (r.status === 409) { c.dirty = true; c.stop = true; setConflict(r.data.timing); setStatus('conflict') }
    else if (r.status === 0 || r.status >= 500 || r.status === 429) { c.dirty = true; c.timer = setTimeout(() => saveRef.current(), 5000); setStatus('offline') }
    else { c.dirty = true; setError(r.data.error || 'Не вдалося зберегти.'); setStatus('error') }
  }, [url])
  useEffect(() => { saveRef.current = save }, [save])

  const change = useCallback((fn) => {
    const c = s.current
    c.doc = fn(c.doc); c.dirty = true
    setDoc(c.doc)
    if (!c.stop) { setStatus('dirty'); clearTimeout(c.timer); c.timer = setTimeout(save, 700) }
  }, [save])
  const adopt = useCallback((timing) => { Object.assign(s.current, { doc: { ...s.current.doc, ...timing }, version: timing.version, dirty: false, stop: false }); setDoc(s.current.doc); setConflict(null); setStatus('saved') }, [])
  const keepMine = () => { Object.assign(s.current, { version: conflict.version, stop: false }); setConflict(null); save() }

  useEffect(() => {
    const c = s.current
    const warn = (e) => { if (c.dirty || c.busy) { e.preventDefault(); save() } }
    window.addEventListener('beforeunload', warn)
    // Поки в людини немає незбережених змін, підтягуємо чужі.
    const poll = setInterval(async () => {
      if (document.hidden || c.dirty || c.busy || c.stop) return
      const r = await api(url)
      if (r.ok && !c.dirty && !c.busy && r.data.timing.version > c.version) adopt(r.data.timing)
    }, 15000)
    return () => { window.removeEventListener('beforeunload', warn); clearInterval(poll); save() }
  }, [url, save, adopt])
  return { doc, change, status, conflict, error, adopt, keepMine }
}

// Перетягування за «ручку» мишею чи пальцем; з клавіатури — стрілки вгору/вниз.
function dragProps(index, count, move) {
  return {
    type: 'button', className: 'tm-handle', 'aria-label': 'Перемістити: перетягніть або натискайте стрілки вгору й униз', title: 'Перетягніть',
    onKeyDown: (e) => {
      const to = index + (e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0)
      if (to !== index) { e.preventDefault(); if (to >= 0 && to < count) move(index, to) }
    },
    onPointerDown: (e) => {
      if (e.button) return
      e.preventDefault()
      const row = e.currentTarget.closest('[data-row]')
      const list = row.parentElement
      let at = index
      row.classList.add('is-drag')
      const onMove = (ev) => {
        const rects = [...list.children].filter((x) => x.hasAttribute('data-row')).map((x) => x.getBoundingClientRect())
        const mid = (r) => r.top + r.height / 2
        let to = at
        if (at > 0 && ev.clientY < mid(rects[at - 1])) to = at - 1
        else if (at < rects.length - 1 && ev.clientY > mid(rects[at + 1])) to = at + 1
        if (to !== at) { move(at, to); at = to }
        if (ev.clientY < 90) window.scrollBy(0, -12); else if (ev.clientY > window.innerHeight - 60) window.scrollBy(0, 12)
      }
      const end = () => { row.classList.remove('is-drag'); window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end) }
      window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end)
    },
  }
}
const moved = (list, from, to) => { const l = [...list]; const [x] = l.splice(from, 1); l.splice(to, 0, x); return l }

function Grow({ value, onChange, ...props }) {
  const ref = useRef(null)
  useEffect(() => { const el = ref.current; el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px` }, [value])
  return <textarea ref={ref} rows={1} value={value} onChange={(e) => onChange(e.target.value)} {...props} />
}

// Завжди 24 години: рідне поле часу в англомовному браузері показує AM/PM. Значення застосовується після Enter або виходу з поля.
function TimeField({ value, onChange, allowEmpty = false, ...props }) {
  const [draft, setDraft] = useState(null)
  const shown = value == null ? '' : hhmm(value)
  function commit() {
    if (draft == null) return
    const next = parseTime(draft)
    if (next != null ? next !== parseTime(shown) : allowEmpty && !draft.trim() && value != null) onChange(next)
    setDraft(null)
  }
  return <input inputMode="numeric" maxLength={5} placeholder="00:00" autoComplete="off" {...props} value={draft ?? shown} onFocus={(e) => e.target.select()}
    onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit() } }} />
}

// Поки рік дописують (0002, 0020…), програму не чіпаємо: застосовуємо лише повну дату.
function DateField({ value, onChange, ...props }) {
  const [draft, setDraft] = useState(null)
  return <input type="date" max="2099-12-31" {...props} value={draft ?? value} onBlur={() => setDraft(null)}
    onChange={(e) => { const v = e.target.value; if (/^20\d\d-/.test(v)) { setDraft(null); onChange(v) } else setDraft(v) }} />
}
// Підказки з того, що людина вже вводила у своїх таймінгах.
function Used({ id, list, field }) {
  return <datalist id={id}>{used(list, field).map((x) => <option key={x} value={x} />)}</datalist>
}

function ItemRow({ item, index, count, row, owner, set, remove, move }) {
  const [open, setOpen] = useState({})
  const time = itemTime(item.time, row)
  const show = (key) => open[key] || (key === 'time' ? item.time != null : item[key])
  const add = [['time', 'Час'], ['team', 'Команді'], ...(owner ? [['me', 'Лише мені']] : []), ['list', 'Список']].filter(([k]) => !show(k))
  return (
    <li data-row className="tm-edit-item">
      <button {...dragProps(index, count, move)} />
      <div>
        <div className="tm-line">
          {show('time') && <TimeField allowEmpty className={`tm-exact ${time?.out ? 'is-off' : ''}`} value={item.time} onChange={(v) => set({ time: v })} aria-label="Точний час" />}
          <input value={item.text} maxLength={200} list="tm-ideas" placeholder="Що відбувається" aria-label="Пункт програми" onChange={(e) => set({ text: e.target.value })} />
          <button type="button" className="tm-x" onClick={remove} aria-label={`Видалити пункт ${item.text}`}>×</button>
          {add.length > 0 && <div className="tm-adds">{add.map(([k, label]) => <button key={k} type="button" onClick={() => setOpen({ ...open, [k]: true })}>+ {label}</button>)}</div>}
        </div>
        {time?.out && <p className="tm-warn">Цей час поза межами блоку.</p>}
        {show('team') && (
          <div className="tm-line tm-cue-edit">
            <select value={item.kind || ''} onChange={(e) => set({ kind: e.target.value })} aria-label="Вид примітки">{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <Grow value={item.team} maxLength={400} placeholder="Бачать діджей і співведучий, замовник — ні" aria-label="Примітка для команди" onChange={(team) => set({ team })} />
          </div>
        )}
        {show('me') && <Grow className="tm-me-edit" value={item.me} maxLength={400} placeholder="Бачите лише ви" aria-label="Примітка лише для мене" onChange={(me) => set({ me })} />}
        {show('list') && <Grow value={item.list} maxLength={4000} placeholder="Кожен рядок — окремий пункт: спікери, номінації…" aria-label="Список" onChange={(list) => set({ list })} />}
      </div>
    </li>
  )
}

function BlockRow({ block, index, count, row, games, owner, set, remove, move }) {
  const [draft, setDraft] = useState('')
  const [placeOpen, setPlaceOpen] = useState(false)
  const items = block.items
  const setItems = (fn) => set((b) => ({ ...b, items: fn(b.items) }))
  const addItem = (item) => setItems((l) => [...l, item])
  return (
    <li data-row className={`tm-edit-block ${block.type === 'break' ? 'is-break' : ''}`}>
      {row.gap > 0 && <p className="tm-gap">Вільно {minutes(row.gap)}</p>}
      {row.over > 0 && <p className="tm-gap tm-warn">Накладається на попередній блок на {minutes(row.over)}</p>}
      <div className="tm-edit-head">
        <button {...dragProps(index, count, move)} />
        <div className="tm-start">
          <TimeField value={row.from} aria-label="Початок блоку" onChange={(start) => set((b) => ({ ...b, start }))} />
          {index > 0 && block.start != null && <button type="button" onClick={() => set((b) => ({ ...b, start: null }))} title="Час зафіксовано. Натисніть, щоб він рахувався сам">Закріплено ×</button>}
        </div>
        <input className="tm-title" value={block.title} maxLength={120} placeholder="Назва блоку" aria-label="Назва блоку" onChange={(e) => set((b) => ({ ...b, title: e.target.value }))} />
        <label className="tm-dur"><input type="number" min="0" max="1440" step="5" inputMode="numeric" value={block.dur ?? ''} placeholder="—" aria-label="Тривалість, хвилин. Порожньо — до наступного блоку"
          onChange={(e) => { const v = e.target.value; set((b) => ({ ...b, dur: v === '' ? null : Math.max(0, Math.min(1440, Math.round(Number(v)) || 0)) })) }} /> хв</label>
        <button type="button" className="tm-x" onClick={remove} aria-label={`Видалити блок ${block.title}`}>×</button>
      </div>
      <div className="tm-edit-body">
        {(block.place || placeOpen) && <input className="tm-place-edit" value={block.place} maxLength={80} placeholder="Місце або зала" aria-label="Місце" onChange={(e) => set((b) => ({ ...b, place: e.target.value }))} />}
        <ul>
          {items.map((x, i) => (
            <ItemRow key={x.id} item={x} index={i} count={items.length} row={row} owner={owner}
              set={(patch) => setItems((l) => l.map((y) => (y.id === x.id ? { ...y, ...patch } : y)))}
              remove={() => setItems((l) => l.filter((y) => y.id !== x.id))} move={(a, b) => setItems((l) => moved(l, a, b))} />
          ))}
        </ul>
        <form className="tm-new-item" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) { addItem(newItem(draft.trim())); setDraft('') } }}>
          <input value={draft} maxLength={200} list="tm-ideas" placeholder="Додати пункт і натиснути Enter" aria-label="Новий пункт" onChange={(e) => setDraft(e.target.value)} />
          {draft.trim() && <button type="submit">Додати</button>}
          {games.length > 0 && <select value="" aria-label="Додати гру Event Space" onChange={(e) => { const g = games.find((x) => x.id === e.target.value); if (g) addItem(newItem(g.name, { game: g.id })) }}><option value="">+ Гра Event Space</option>{games.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>}
          {!block.place && !placeOpen && <button type="button" className="tm-ghost" onClick={() => setPlaceOpen(true)}>+ Місце</button>}
        </form>
      </div>
    </li>
  )
}

const STATUS = { saved: 'Збережено', dirty: 'Зберігаємо…', saving: 'Зберігаємо…', offline: 'Немає зв’язку. Збережемо, щойно з’явиться.', conflict: 'Не збережено' }

function Links({ doc, setLinks }) {
  const [msg, setMsg] = useState('')
  const url = (token) => `${window.location.origin}/t/${token}`
  async function copy(role) {
    try { await navigator.clipboard.writeText(url(doc.links[role])); setMsg('Посилання скопійовано.') } catch { setMsg(url(doc.links[role])) }
  }
  async function reset(role) {
    if (!window.confirm('Створити нове посилання? Старе одразу перестане працювати.')) return
    const r = await api(`/api/timings/${doc.id}/links/${role}`, { method: 'POST' })
    if (r.ok) { setLinks({ ...doc.links, [role]: r.data.token }); setMsg('Нове посилання готове, старе вимкнено.') } else setMsg(r.data.error || 'Не вдалося. Спробуйте ще раз.')
  }
  return (
    <section className="tm-links" aria-label="Посилання">
      {[['client', 'Замовнику', 'Лише програма, без приміток'], ['dj', 'Діджею', 'Програма з примітками для команди'], ['edit', 'Співведучому', 'Може редагувати']].map(([role, who, what]) => (
        <div key={role}>
          <p><b>{who}</b>{what}</p>
          <button className="small-button" type="button" onClick={() => copy(role)}>Скопіювати посилання</button>
          <a href={url(doc.links[role])} target="_blank" rel="noreferrer">Відкрити</a>
          <button type="button" className="tm-ghost" onClick={() => reset(role)}>Замінити</button>
        </div>
      ))}
      <p className="tm-guests"><b>Гостям</b>QR-код для гри «Хто серед нас»: селфі та факт про себе ще до початку. <a href={`/games/who-among-us/host.html?event=${doc.id}`}>QR-код і анкети</a></p>
      {msg && <p className="tm-links-msg" role="status">{msg}</p>}
    </section>
  )
}

function TimingEditor({ initial, shared = '', intro }) {
  const owner = !shared
  const { doc, change, status, conflict, error, adopt, keepMine } = useAutosave(initial, shared ? `/api/timings/shared/${shared}` : `/api/timings/${initial.id}`)
  const [links, setLinks] = useState(initial.links)
  const [games, setGames] = useState([])
  const [view, setView] = useState('edit')
  const [dayRaw, setDay] = useState(() => whereNow(initial.date, initial.days)?.day ?? 0)
  const [undo, setUndo] = useState(null)
  const [mine, setMine] = useState([])
  useEffect(() => { if (owner) api('/api/timings').then((r) => { if (r.ok) setMine(r.data.timings) }) }, [owner])
  const day = Math.min(dayRaw, doc.days.length - 1)
  const blocks = doc.days[day].blocks
  const rows = schedule(blocks)
  useEffect(() => { api('/api/games').then((r) => { if (r.ok) setGames(r.data.games || []) }) }, [])

  const patch = (p) => change((d) => ({ ...d, ...p }))
  const setBlocks = (fn) => change((d) => ({ ...d, days: d.days.map((x, i) => (i === day ? { ...x, blocks: keepStart(x.blocks, fn(x.blocks)) } : x)) }))
  function setDates(date, endDate) {
    if (!date || !endDate) return
    const count = daysBetween(date, endDate) + 1
    if (count < 1 || count > MAX_DAYS) return
    const lost = doc.days.slice(count).some((x) => x.blocks.length)
    if (lost && !window.confirm('Програму останніх днів буде видалено. Продовжити?')) return
    patch({ date, endDate, days: Array.from({ length: count }, (_, i) => doc.days[i] || { blocks: [] }) })
  }
  function addBlock(title, dur, type) {
    setBlocks((l) => [...l, { ...newBlock(title === 'Новий блок' ? '' : title, dur, type), start: l.length ? null : START[doc.format] }])
  }
  const field = (key, label, props = {}) => <label>{label}<input {...props} value={doc[key]} onChange={(e) => patch({ [key]: e.target.value })} /></label>

  return (
    <div className="tm-editor">
      {intro && <p className="tm-sub">{intro}</p>}
      <div className="tm-bar">
        <h1>{doc.title || formatLabel(doc)}</h1>
        <p className={`tm-status is-${status}`} role="status">{status === 'error' ? error : STATUS[status]}</p>
      </div>
      {conflict && (
        <div className="tm-conflict" role="alert">
          <p><b>Поки ви редагували, таймінг змінила інша людина.</b> Ваші останні правки ще не збережено.</p>
          <button className="small-button" type="button" onClick={() => adopt(conflict)}>Взяти їхню версію</button>
          <button className="small-button" type="button" onClick={keepMine}>Залишити мою</button>
        </div>
      )}
      <div className="tm-fields">
        {field('title', 'Назва', { maxLength: 100, placeholder: 'Наприклад, Оля і Тарас' })}
        <label>Формат<select value={doc.format} onChange={(e) => patch({ format: e.target.value })}>{Object.entries(FORMATS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        {doc.format === 'other' && field('formatName', 'Свій формат', { maxLength: 60, placeholder: 'Наприклад, хрестини', list: 'tm-formats' })}
        <label>Дата<DateField value={doc.date} onChange={(v) => setDates(v, addDays(v, doc.days.length - 1))} /></label>
        <label>Останній день<DateField min={doc.date} max={addDays(doc.date, MAX_DAYS - 1)} value={doc.endDate} onChange={(v) => setDates(doc.date, v)} /></label>
        {field('city', 'Місто', { maxLength: 60, list: 'tm-cities' })}
        {field('venue', 'Заклад', { maxLength: 100, list: 'tm-venues' })}
        <Used id="tm-formats" list={mine} field="formatName" /><Used id="tm-cities" list={mine} field="city" /><Used id="tm-venues" list={mine} field="venue" />
        {field('guests', 'Гостей', { maxLength: 40, placeholder: 'Наприклад, 60' })}
        {field('style', 'Як проходить', { maxLength: 100, placeholder: 'Фуршет, банкет' })}
      </div>
      {owner && <Links doc={{ ...doc, links }} setLinks={setLinks} />}
      <div className="tm-days" role="group" aria-label="Режим">
        <button type="button" aria-pressed={view === 'edit'} onClick={() => setView('edit')}>Редагування</button>
        <button type="button" aria-pressed={view === 'live'} onClick={() => setView('live')}>Під час свята</button>
      </div>
      {view === 'live' ? <Program timing={doc} team launch={owner} storageKey={`tm-done-${doc.id || shared}`} day={day} setDay={setDay} /> : <>
        <DayTabs timing={doc} day={day} setDay={setDay} />
        <datalist id="tm-ideas">{IDEAS.map((x) => <option key={x} value={x} />)}</datalist>
        <ol className="tm-edit">
          {blocks.map((b, i) => (
            <BlockRow key={b.id} block={b} index={i} count={blocks.length} row={rows[i]} games={games} owner={owner}
              set={(fn) => setBlocks((l) => l.map((x) => (x.id === b.id ? fn(x) : x)))}
              remove={() => { setUndo({ day, blocks }); setBlocks((l) => l.filter((x) => x.id !== b.id)) }} move={(a, c) => setBlocks((l) => moved(l, a, c))} />
          ))}
        </ol>
        {undo && undo.day === day && <p className="tm-undo" role="status">Блок видалено. <button type="button" className="small-button" onClick={() => { setBlocks(() => undo.blocks); setUndo(null) }}>Повернути</button></p>}
        <div className="tm-presets" role="group" aria-label="Додати блок">{PRESETS.map(([title, dur, type]) => <button key={title} type="button" onClick={() => { setUndo(null); addBlock(title, dur, type) }}>+ {title}</button>)}</div>
        <div className="tm-notes">
          <label>Нотатка для команди<Grow value={doc.teamNote} maxLength={2000} placeholder="Бачать діджей і співведучий" onChange={(teamNote) => patch({ teamNote })} /></label>
          {owner && <label>Нотатка лише для мене<Grow value={doc.myNote} maxLength={2000} placeholder="Сюрпризи, особисте про родину" onChange={(myNote) => patch({ myNote })} /></label>}
        </div>
      </>}
    </div>
  )
}

/* ---------- Мої таймінги ---------- */
function NewTiming({ list, base, onDone, onCancel }) {
  const from = list.find((t) => t.id === base)
  const [f, setF] = useState({ title: '', format: from?.format || 'wedding', formatName: from?.formatName || '', date: '', endDate: '', city: from?.city || '', start: from ? '' : hhmm(START.wedding), base: base || 'template' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (p) => setF({ ...f, ...p })
  async function submit(e) {
    e.preventDefault()
    if (!/^20\d\d-/.test(f.date) || (f.endDate && !/^20\d\d-/.test(f.endDate))) { setError('Перевірте рік у даті: має бути чотири цифри, наприклад 2027.'); return }
    setBusy(true); setError('')
    const body = { title: f.title, format: f.format, formatName: f.format === 'other' ? f.formatName : '', date: f.date, city: f.city, base: f.base }
    if (f.endDate) body.endDate = f.endDate
    if (parseTime(f.start) != null) body.start = parseTime(f.start)
    const r = await api('/api/timings', { method: 'POST', body })
    setBusy(false)
    if (r.ok) onDone(r.data.timing.id); else setError(r.data.error || 'Не вдалося створити.')
  }
  return (
    <form className="tm-new" onSubmit={submit}>
      <h2>{from ? 'Копія таймінгу' : 'Новий таймінг'}</h2>
      <div className="tm-fields">
        <label>Дата<input type="date" max="2099-12-31" required value={f.date} onChange={(e) => set({ date: e.target.value, endDate: f.endDate && f.endDate < e.target.value ? '' : f.endDate })} autoFocus /></label>
        <label>Останній день (якщо кілька)<input type="date" min={f.date} max={/^20\d\d-/.test(f.date) ? addDays(f.date, MAX_DAYS - 1) : '2099-12-31'} value={f.endDate} onChange={(e) => set({ endDate: e.target.value })} /></label>
        <label>Формат<select value={f.format} onChange={(e) => set({ format: e.target.value, ...(f.base === 'template' ? { start: hhmm(START[e.target.value]) } : {}) })}>{Object.entries(FORMATS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        {f.format === 'other' && <label>Свій формат<input value={f.formatName} maxLength={60} list="tm-formats" placeholder="Наприклад, хрестини" onChange={(e) => set({ formatName: e.target.value })} /></label>}
        <Used id="tm-formats" list={list} field="formatName" /><Used id="tm-cities" list={list} field="city" />
        <label>Місто<input value={f.city} maxLength={60} list="tm-cities" placeholder="Львів" onChange={(e) => set({ city: e.target.value })} /></label>
        <label>Початок<TimeField allowEmpty value={parseTime(f.start)} placeholder="Як в основі" onChange={(v) => set({ start: v == null ? '' : hhmm(v) })} /></label>
        <label>Назва<input value={f.title} maxLength={100} placeholder="Необов’язково" onChange={(e) => set({ title: e.target.value })} /></label>
        <label>Основа<select value={f.base} onChange={(e) => set({ base: e.target.value, start: e.target.value === 'template' ? hhmm(START[f.format]) : '' })}><option value="template">Готовий шаблон</option>{list.map((t) => <option key={t.id} value={t.id}>{`${formatLabel(t)}, ${dateLabel(t)}${t.title ? `, ${t.title}` : ''}`}</option>)}</select></label>
      </div>
      {error && <p className="form-message error" role="alert">{error}</p>}
      <div className="tm-actions"><button className="primary-button" type="submit" disabled={busy}>{busy ? 'Створюємо…' : 'Створити'}</button>{list.length > 0 && <button className="small-button" type="button" onClick={onCancel}>Скасувати</button>}</div>
    </form>
  )
}

function Months({ list, onCopy, onDelete }) {
  const groups = []
  for (const t of list) { const key = t.date.slice(0, 7); if (groups.at(-1)?.key !== key) groups.push({ key, items: [] }); groups.at(-1).items.push(t) }
  return groups.map((g) => (
    <section key={g.key} className="tm-month">
      <h2>{fmt(`${g.key}-01`, { month: 'long' })} {g.key.slice(0, 4)}</h2>
      <ul>{g.items.map((t) => (
        <li key={t.id}>
          <a href={`#timings?id=${t.id}`}>
            <b className="tm-num">{t.endDate === t.date ? toDate(t.date).getDate() : `${toDate(t.date).getDate()}–${toDate(t.endDate).getDate()}`}</b>
            <span><b>{formatLabel(t)}</b>{[t.title, t.city, t.venue].filter(Boolean).join(' · ')}</span>
            <span className="tm-wd">{fmt(t.date, { weekday: 'long' })}</span>
          </a>
          <button className="tm-ghost" type="button" onClick={() => onCopy(t.id)}>Копіювати</button>
          <button className="tm-ghost" type="button" onClick={() => onDelete(t)}>Видалити</button>
        </li>
      ))}</ul>
    </section>
  ))
}

export function TimingsPage({ user, id }) {
  const [list, setList] = useState(null)
  const [opened, setOpened] = useState(null)
  const [creating, setCreating] = useState(null) // null | 'template' | id основи
  const [error, setError] = useState('')
  const verified = user.emailVerified !== false

  useEffect(() => {
    if (!verified) return undefined
    let alive = true
    window.scrollTo(0, 0)
    api(id ? `/api/timings/${id}` : '/api/timings').then((r) => {
      if (!alive) return
      if (!r.ok) { setError(r.data.error || 'Не вдалося завантажити.'); return }
      setError('')
      if (id) setOpened(r.data.timing); else { setList(r.data.timings); setOpened(null) }
    })
    return () => { alive = false }
  }, [id, verified])

  if (!verified) return <main className="cabinet"><h1>Мої таймінги</h1><p className="page-intro">Спершу підтвердьте пошту: лист уже у вашій скриньці.</p></main>
  if (error) return <main className="cabinet"><p className="form-message error" role="alert">{error}</p><a className="text-button" href="#timings">Мої таймінги</a></main>
  if (id) {
    return (
      <main className="cabinet tm-cabinet">
        <a className="text-button" href="#timings">← Мої таймінги</a>
        {opened?.id === id ? <TimingEditor key={id} initial={opened} /> : <p className="empty" role="status">Завантаження…</p>}
      </main>
    )
  }
  if (!list) return <main className="cabinet"><p className="empty" role="status">Завантаження…</p></main>
  const today = toIso(new Date())
  const next = list.filter((t) => t.endDate >= today)
  const past = list.filter((t) => t.endDate < today).reverse()
  async function remove(t) {
    if (!window.confirm(`Видалити таймінг «${t.title || formatLabel(t)}», ${dateLabel(t)}? Посилання перестануть працювати, відновити його не можна.`)) return
    const r = await api(`/api/timings/${t.id}`, { method: 'DELETE' })
    if (r.ok) setList((l) => l.filter((x) => x.id !== t.id)); else window.alert(r.data.error || 'Не вдалося видалити.')
  }
  const copy = (base) => { setCreating(base); window.scrollTo(0, 0) }
  const showForm = creating || !list.length
  return (
    <main className="cabinet tm-cabinet">
      <div className="tm-bar"><h1>Мої таймінги</h1>{!showForm && <button className="primary-button" type="button" onClick={() => setCreating('template')}>Новий таймінг</button>}</div>
      {showForm && <NewTiming key={creating} list={list} base={creating === 'template' ? '' : creating || ''} onDone={(t) => { window.location.hash = `#timings?id=${t}`; setCreating(null) }} onCancel={() => setCreating(null)} />}
      <Months list={next} onCopy={copy} onDelete={remove} />
      {past.length > 0 && <details className="tm-past" open={!next.length}><summary>Минулі, {past.length}</summary><Months list={past} onCopy={copy} onDelete={remove} /></details>}
    </main>
  )
}
