import { useEffect, useState } from 'react'
import { api } from './api'
import { PLAN_KINDS } from './access'
import { LinkField } from './Referrals'

const planName = { DAY: 'День', WEEK: 'Тиждень', MONTH: 'Місяць' }
const fmtDay = (value) => new Date(value).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Kyiv' })
const fmtWhen = (value) => new Date(value).toLocaleString('uk-UA', { dateStyle: 'medium', timeStyle: 'short' })
const peopleWord = (n) => ({ one: 'людина', few: 'людини' })[new Intl.PluralRules('uk').select(n)] || 'людей'

const FORM_TEXT = {
  uk: { label: 'Промокод', submit: 'Застосувати', busy: 'Зачекайте…' },
  en: { label: 'Promo code', submit: 'Apply', busy: 'Please wait…' },
}

// Введення промокоду в кабінеті й на сторінці оплати. onUser отримує оновлений акаунт: доступ або знижку вже видно.
export function PromoForm({ onUser, lang = 'uk' }) {
  const t = FORM_TEXT[lang]
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)
  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    const r = await api('/api/auth/promo', { method: 'POST', body: { code } })
    setBusy(false)
    if (r.ok) { setCode(''); onUser(r.data.user) }
    setMessage(r.ok ? { type: 'success', text: r.data.message } : { type: 'error', text: r.data.error || 'Не вдалося. Спробуйте ще раз.' })
  }
  return (
    <form className="promo-form" onSubmit={submit}>
      <label htmlFor="promo-code">{t.label}</label>
      <div>
        <input id="promo-code" value={code} onChange={(e) => { setCode(e.target.value); setMessage(null) }} maxLength={60} autoComplete="off" autoCapitalize="characters" spellCheck={false} required />
        <button className="small-button" type="submit" disabled={busy}>{busy ? t.busy : t.submit}</button>
      </div>
      {message && <p className={`form-message ${message.type}`} role={message.type === 'error' ? 'alert' : 'status'}>{message.text}</p>}
    </form>
  )
}

const gives = (p) => (p.kind === 'ACCESS' ? `Тариф «${planName[p.planKind]}» безкоштовно` : `Знижка ${p.percent}% на одну оплату`)

function stateOf(p) {
  if (!p.isActive) return 'вимкнено'
  if (p.expired) return 'строк минув'
  if (p.maxUses !== null && p.people.length >= p.maxUses) return 'вичерпано'
  return ''
}

const toLimit = (value) => (value === '' ? null : Number(value))

// Кількість людей і останній день: однакові поля в новому коді та під час зміни.
function LimitFields({ maxUses, setMaxUses, lastDay, setLastDay }) {
  return <>
    <label>Скільки людей<input type="number" inputMode="numeric" min={1} step={1} value={maxUses} onChange={(e) => setMaxUses(e.target.value)} placeholder="Без обмежень" /></label>
    <label>Останній день дії<input type="date" value={lastDay} onChange={(e) => setLastDay(e.target.value)} /></label>
  </>
}

function PromoCard({ promo, busy, onSave }) {
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [maxUses, setMaxUses] = useState(promo.maxUses === null ? '' : String(promo.maxUses))
  const [lastDay, setLastDay] = useState(promo.lastDay || '')
  const [note, setNote] = useState(promo.note || '')
  const state = stateOf(promo)
  const count = promo.people.length
  const paid = promo.people.filter((p) => p.usedAt).length

  async function submit(event) {
    event.preventDefault()
    if (await onSave(promo, { note, maxUses: toLimit(maxUses), lastDay: lastDay || null })) setEditing(false)
  }
  function toggle() {
    if (promo.isActive && promo.kind === 'DISCOUNT' && count > paid && !window.confirm(`Вимкнути ${promo.code}? Знижка зникне і в тих, хто її активував, але ще не оплатив (${count - paid}).`)) return
    onSave(promo, { isActive: !promo.isActive })
  }

  return (
    <li className={`ref-card${state ? ' off' : ''}`}>
      <h2>{gives(promo)}{state && <small>{state}</small>}</h2>
      {promo.note && <p>{promo.note}</p>}
      <LinkField url={promo.code} label={`Промокод: ${gives(promo)}`} />
      <dl className="ref-figures">
        <div><dt>активували</dt><dd>{count}{promo.maxUses !== null && ` з ${promo.maxUses}`}</dd></div>
        {promo.kind === 'DISCOUNT' && <div><dt>оплатили зі знижкою</dt><dd>{paid}</dd></div>}
        <div><dt>останній день дії</dt><dd>{promo.lastDay ? fmtDay(`${promo.lastDay}T12:00:00Z`) : 'без строку'}</dd></div>
      </dl>
      <div className="ref-actions">
        {count > 0 && <button className="text-button" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Сховати людей' : `Показати: ${count} ${peopleWord(count)}`}</button>}
        <button className="text-button" type="button" aria-expanded={editing} onClick={() => setEditing(!editing)}>Змінити обмеження</button>
        <button className="text-button" type="button" disabled={busy} onClick={toggle}>{promo.isActive ? 'Вимкнути' : 'Увімкнути'}</button>
      </div>
      {editing && <form className="preview-fields promo-fields" onSubmit={submit}>
        <LimitFields maxUses={maxUses} setMaxUses={setMaxUses} lastDay={lastDay} setLastDay={setLastDay} />
        <label className="wide">Нотатка для себе<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} /></label>
        <button className="primary-button" type="submit" disabled={busy}>Зберегти</button>
      </form>}
      {open && <ul className="history-list ref-people">
        {promo.people.map((p) => (
          <li key={p.id}>
            <div><strong>{p.name || 'Без імені'}</strong><span>{p.email}</span></div>
            <div><span>Активовано {fmtWhen(p.at)}</span>{promo.kind === 'DISCOUNT' && <span className={p.usedAt ? 'ref-bought' : undefined}>{p.usedAt ? `Оплачено ${fmtWhen(p.usedAt)}` : 'Ще не оплачено'}</span>}</div>
          </li>
        ))}
      </ul>}
    </li>
  )
}

// Вкладка «Промокоди» в адмінці.
export function PromosPanel() {
  const [promos, setPromos] = useState(null)
  const [gift, setGift] = useState('DAY') // тариф або DISCOUNT
  const [percent, setPercent] = useState('20')
  const [code, setCode] = useState('')
  const [maxUses, setMaxUses] = useState('')
  const [lastDay, setLastDay] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)

  useEffect(() => {
    let alive = true
    api('/api/admin/promos').then((r) => {
      if (!alive) return
      if (r.ok) setPromos(r.data.promos)
      else setMessage({ type: 'error', text: r.data.error || 'Не вдалося завантажити. Оновіть сторінку.' })
    })
    return () => { alive = false }
  }, [])

  async function send(path, method, body, done) {
    setBusy(true)
    const r = await api(path, { method, body })
    setBusy(false)
    if (r.ok) setPromos(r.data.promos)
    setMessage(r.ok ? { type: 'success', text: done(r.data) } : { type: 'error', text: r.data.error || 'Не вдалося зберегти. Спробуйте ще раз.' })
    return r.ok
  }
  async function create(event) {
    event.preventDefault()
    const what = gift === 'DISCOUNT' ? { kind: 'DISCOUNT', percent: Number(percent) } : { kind: 'ACCESS', planKind: gift }
    const body = { ...what, code, note, maxUses: toLimit(maxUses), lastDay: lastDay || null }
    if (await send('/api/admin/promos', 'POST', body, (data) => `Промокод ${data.created} створено.`)) { setCode(''); setNote(''); setMaxUses(''); setLastDay('') }
  }
  const save = (promo, body) => send(`/api/admin/promos/${promo.id}`, 'PATCH', body, () => `Промокод ${promo.code}: зміни збережено.`)

  return (
    <>
      <h1>Промокоди</h1>
      <p className="page-intro">Людина вводить код під час реєстрації, в кабінеті або на сторінці оплати. Один акаунт може активувати кожен код лише раз.</p>
      <form className="preview-fields promo-fields" onSubmit={create}>
        <label>Що дає код
          <select value={gift} onChange={(e) => setGift(e.target.value)}>
            {PLAN_KINDS.map((kind) => <option key={kind} value={kind}>Безкоштовно «{planName[kind]}»</option>)}
            <option value="DISCOUNT">Знижка на оплату</option>
          </select>
        </label>
        {gift === 'DISCOUNT' && <label>Знижка, %<input type="number" inputMode="numeric" min={1} max={99} step={1} value={percent} onChange={(e) => setPercent(e.target.value)} required /></label>}
        <label>Код<input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={30} placeholder="Підберемо самі" autoComplete="off" spellCheck={false} /></label>
        <LimitFields maxUses={maxUses} setMaxUses={setMaxUses} lastDay={lastDay} setLastDay={setLastDay} />
        <label className="wide">Нотатка для себе<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} placeholder="Наприклад: розіграш у каналі" /></label>
        <button className="primary-button" type="submit" disabled={busy}>Створити промокод</button>
      </form>
      {message && <p className={`form-message ${message.type}`} role={message.type === 'error' ? 'alert' : 'status'} style={{ marginTop: 16 }}>{message.text}</p>}
      {promos === null ? !message && <p className="empty">Завантаження…</p> : promos.length === 0
        ? <p className="empty">Промокодів ще немає.</p>
        : <ul className="admin-list">{promos.map((p) => <PromoCard key={p.id} promo={p} busy={busy} onSave={save} />)}</ul>}
    </>
  )
}
