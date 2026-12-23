import { useEffect, useRef, useState } from 'react'
import { api } from './api'

const planName = { DAY: 'День', WEEK: 'Тиждень', MONTH: 'Місяць', YEAR: 'Рік' }
const fmtDay = (value) => new Date(value).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', year: 'numeric' })
const fmtSum = (value) => `${value.toLocaleString('uk-UA')} ₴`

function LinkField({ url, label }) {
  const [copied, setCopied] = useState(false)
  const field = useRef(null)
  async function copy() {
    try { await navigator.clipboard.writeText(url) } catch { field.current.select(); document.execCommand('copy') }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  return (
    <div className="ref-link">
      <input ref={field} readOnly value={url} aria-label={label} onFocus={(event) => event.target.select()} />
      <button className="small-button" type="button" onClick={copy} aria-live="polite">{copied ? 'Скопійовано' : 'Копіювати'}</button>
    </div>
  )
}

function People({ people }) {
  return (
    <ul className="history-list ref-people">
      {people.map((p) => (
        <li key={p.id}>
          <div><strong>{p.name || 'Без імені'}</strong><span>{p.email}</span></div>
          <div>
            <span>Реєстрація, {fmtDay(p.at)}</span>
            {p.purchases.map((b) => <span key={b.at} className="ref-bought">Тариф «{planName[b.kind]}», {fmtDay(b.at)}{b.amountUah ? `, ${fmtSum(b.amountUah)}` : ''}</span>)}
            {p.purchases.length === 0 && <span>{p.verified === false ? 'Пошту ще не підтверджено' : 'Покупок ще немає'}</span>}
          </div>
        </li>
      ))}
    </ul>
  )
}

// Вкладка «Запрошені» в кабінеті ведучого, якому адміністратор створив посилання.
export function PartnerSection({ data }) {
  const { link, totals, people } = data
  return (
    <section className="cabinet-section" aria-labelledby="partner-title">
      <h2 id="partner-title">Ваші запрошені</h2>
      {link.isActive ? <>
        <p className="page-intro">Діліться цим посиланням. Тут видно, хто за ним зареєструвався й купив доступ.</p>
        <LinkField url={link.url} label="Ваше посилання" />
      </> : <p className="page-intro">Посилання зараз вимкнено, тож нові реєстрації не рахуються. Усі, хто прийшов раніше, лишаються у списку.</p>}
      <div className="stat-grid ref-stats">
        <div className="stat"><strong>{link.visits}</strong><span>Переходів</span></div>
        <div className="stat"><strong>{totals.signups}</strong><span>Реєстрацій</span></div>
        <div className="stat"><strong>{totals.buyers}</strong><span>Покупців</span></div>
      </div>
      {people.length ? <>
        <h3 className="ref-people-title">Хто прийшов</h3>
        <People people={people} />
      </> : (
        <div className="empty-panel">
          <strong>За посиланням ще ніхто не зареєструвався</strong>
          <p>Людина з’явиться тут, щойно створить акаунт і підтвердить пошту. Реєстрація рахується, якщо відбулася протягом 30 днів після переходу.</p>
        </div>
      )}
    </section>
  )
}

function cabinetState(link) {
  if (!link.email) return 'Пошту не вказано, тому ведучий не бачить свого кабінету.'
  if (link.openedBy) return `Кабінет відкрито для ${link.openedBy}.`
  return `Кабінет чекає на ${link.email}: ведучому треба увійти або зареєструватися з цією поштою.`
}

function PartnerCard({ link, busy, onSave }) {
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(link.name)
  const [email, setEmail] = useState(link.email || '')
  const t = link.totals

  async function submit(event) {
    event.preventDefault()
    if (await onSave(link, { name, email })) setEditing(false)
  }
  function toggle() {
    if (link.isActive && !window.confirm(`Вимкнути посилання «${link.name}»? Нові реєстрації за ним не рахуватимуться. Статистика лишиться, увімкнути можна будь-коли.`)) return
    onSave(link, { isActive: !link.isActive })
  }

  return (
    <li className={`ref-card${link.isActive ? '' : ' off'}`}>
      <h2>{link.name}{!link.isActive && <small>вимкнено</small>}</h2>
      <p>{cabinetState(link)}</p>
      <LinkField url={link.url} label={`Посилання: ${link.name}`} />
      <dl className="ref-figures">
        <div><dt>переходів</dt><dd>{link.visits}</dd></div>
        <div><dt>реєстрацій</dt><dd>{t.signups}</dd></div>
        <div><dt>покупців</dt><dd>{t.buyers}</dd></div>
        <div><dt>покупок</dt><dd>{t.purchases}</dd></div>
        <div><dt>на суму</dt><dd>{fmtSum(t.revenueUah)}</dd></div>
      </dl>
      <div className="ref-actions">
        {link.people.length > 0 && <button className="text-button" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Сховати людей' : `Показати людей (${link.people.length})`}</button>}
        <button className="text-button" type="button" aria-expanded={editing} onClick={() => setEditing(!editing)}>Змінити ім’я чи пошту</button>
        <button className="text-button" type="button" disabled={busy} onClick={toggle}>{link.isActive ? 'Вимкнути' : 'Увімкнути'}</button>
      </div>
      {editing && <form className="preview-fields ref-form" onSubmit={submit}>
        <label>Ім’я ведучого<input value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={60} required /></label>
        <label>Пошта його акаунта<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} /></label>
        <button className="primary-button" type="submit" disabled={busy}>Зберегти</button>
      </form>}
      {open && <People people={link.people} />}
    </li>
  )
}

// Вкладка «Партнери» в адмінці: посилання для ведучих і результат кожного.
export function PartnersPanel() {
  const [links, setLinks] = useState(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)

  useEffect(() => {
    let alive = true
    api('/api/admin/referrals').then((r) => {
      if (!alive) return
      if (r.ok) setLinks(r.data.links)
      else setMessage({ type: 'error', text: r.data.error || 'Не вдалося завантажити. Оновіть сторінку.' })
    })
    return () => { alive = false }
  }, [])

  async function send(path, method, body, done) {
    setBusy(true)
    const r = await api(path, { method, body })
    setBusy(false)
    if (r.ok) setLinks(r.data.links)
    setMessage(r.ok ? { type: 'success', text: done } : { type: 'error', text: r.data.error || 'Не вдалося зберегти. Спробуйте ще раз.' })
    return r.ok
  }
  async function create(event) {
    event.preventDefault()
    if (await send('/api/admin/referrals', 'POST', { name, email }, `Посилання для «${name.trim()}» створено.`)) { setName(''); setEmail('') }
  }
  const save = (link, body) => send(`/api/admin/referrals/${link.id}`, 'PATCH', body, 'Зміни збережено.')

  return (
    <>
      <h1>Партнери</h1>
      <p className="page-intro">Створіть посилання для ведучого, у якого купуєте рекламу. Він побачить у своєму кабінеті вкладку «Запрошені»: скорочені імена, приховані пошти й куплені тарифи, без сум.</p>
      <form className="preview-fields ref-form" onSubmit={create}>
        <label>Ім’я ведучого<input value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={60} autoComplete="off" required /></label>
        <label>Пошта його акаунта (можна додати пізніше)<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} autoComplete="off" /></label>
        <button className="primary-button" type="submit" disabled={busy}>Створити посилання</button>
      </form>
      {message && <p className={`form-message ${message.type}`} style={{ marginTop: 14 }} role={message.type === 'error' ? 'alert' : 'status'}>{message.text}</p>}
      {links === null ? !message && <p className="empty">Завантаження…</p> : links.length === 0
        ? <p className="empty">Посилань ще немає. Створіть перше, і тут з’явиться його статистика.</p>
        : <>
          <ul className="admin-list">{links.map((link) => <PartnerCard key={link.id} link={link} busy={busy} onSave={save} />)}</ul>
          <p className="device-note" style={{ marginTop: 18 }}>Реєстрація рахується з підтвердженою поштою, протягом 30 днів після переходу. Покупки: лише оплати на сайті, без повернених. Доступ, виданий вручну, сюди не входить.</p>
        </>}
    </>
  )
}
