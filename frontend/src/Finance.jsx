import { useEffect, useState } from 'react'
import { api } from './api'
import './Finance.css'

const planName = { DAY: 'День', WEEK: 'Тиждень', MONTH: 'Місяць', YEAR: 'Рік' }
const money = (kop) => `${kop < 0 ? '−' : ''}${(Math.abs(kop) / 100).toLocaleString('uk-UA', { minimumFractionDigits: kop % 100 ? 2 : 0, maximumFractionDigits: 2 })}\u00a0₴`
const pct = (bps) => `${(bps / 100).toLocaleString('uk-UA', { maximumFractionDigits: 2 })}%`
const plural = (n, one, few, many) => ({ one, few })[new Intl.PluralRules('uk').select(n)] || many
const day = (v) => new Date(`${v}T12:00:00`).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', year: 'numeric' })
const moment = (v) => new Date(v).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Kyiv' })
function monthName(v) {
  const name = new Date(`${v}-15T12:00:00`).toLocaleDateString('uk-UA', { month: 'long', year: 'numeric' }).replace(' р.', '')
  return name[0].toUpperCase() + name.slice(1)
}

// Скільки лишається з урахуванням увімкнених відрахувань.
const cut = (t, off) => (off.service ? 0 : t.serviceKop) + (off.tax ? 0 : t.taxKop)
const onCard = (t, off) => t.paidKop - cut(t, off)
const otherIncome = (t, off) => t.incomeKop - (off.tax ? 0 : t.incomeTaxKop)
const profit = (t, off) => onCard(t, off) + otherIncome(t, off) - t.payoutsKop - t.expensesKop

// Відсоток для підпису. За період могли діяти різні ставки, тоді показуємо фактичний середній.
const label = (kop, base, current) => (base ? `${(Math.round((kop / base) * 10000) / 100).toLocaleString('uk-UA')}%` : pct(current))

function Summary({ data, off, setOff }) {
  const t = data.total, toggle = (key) => setOff({ ...off, [key]: !off[key] })
  const deduction = (key, name, kop, current) => (
    <li className={off[key] ? 'fin-off' : undefined}>
      <label><input type="checkbox" checked={!off[key]} onChange={() => toggle(key)} /> {name}, {label(kop, t.paidKop, current)}</label>
      <b>{off[key] ? 'не віднято' : money(-kop)}</b>
    </li>
  )
  const r = t.reported
  return (
    <>
      <ul className="fin-sum">
        <li><span>Клієнти оплатили на сайті <small>{t.paidCount} {plural(t.paidCount, 'оплата', 'оплати', 'оплат')}</small></span><b>{money(t.paidKop)}</b></li>
        {deduction('service', 'Комісія WayForPay', t.serviceKop, data.current.serviceBps)}
        {deduction('tax', 'Податок ФОП', t.taxKop, data.current.taxBps)}
        <li className="fin-total"><span>Лишилося на картці</span><b>{money(onCard(t, off))}</b></li>
        <li><span>Інші доходи {t.incomeTaxKop > 0 && !off.tax && <small>уже без {money(t.incomeTaxKop)} податку ФОП</small>}</span><b>{money(otherIncome(t, off))}</b></li>
        <li><span>Виплати партнерам {data.owedKop > 0 && <small>ще винні всього {money(data.owedKop)}</small>}</span><b>{money(-t.payoutsKop)}</b></li>
        <li><span>Витрати</span><b>{money(-t.expensesKop)}</b></li>
        <li className="fin-total"><span>Чистий прибуток</span><b className={profit(t, off) < 0 ? 'fin-minus' : 'fin-plus'}>{money(profit(t, off))}</b></li>
      </ul>
      {r.count > 0 && Math.abs(r.feeKop - r.oursKop) > r.count && (
        <p className="fin-warn">WayForPay у своїх повідомленнях указав іншу комісію: {money(r.feeKop)} за {r.count} {plural(r.count, 'оплату', 'оплати', 'оплат')}, а за вашим відсотком виходить {money(r.oursKop)}. Перевірте тариф у кабінеті WayForPay і за потреби змініть відсоток нижче.</p>
      )}
      {t.refundedCount > 0 && <p className="device-note">Повернено клієнтам: {money(t.refundedKop)}, {t.refundedCount} {plural(t.refundedCount, 'оплата', 'оплати', 'оплат')}. У підсумок ці гроші не входять.</p>}
    </>
  )
}

function EntryForm({ data, busy, send }) {
  const blank = { kind: 'EXPENSE', category: 'hosting', title: '', amount: '', date: data.today, taxed: false }
  const [form, setForm] = useState(blank)
  const set = (patch) => setForm({ ...form, ...patch })
  async function submit(event) {
    event.preventDefault()
    const { amount, ...rest } = form
    const text = form.kind === 'EXPENSE' ? 'Витрату записано.' : 'Дохід записано.'
    if (await send('/entries', 'POST', { ...rest, amountUah: Number(amount) }, text)) setForm({ ...form, title: '', amount: '' })
  }
  return (
    <form className="preview-fields promo-fields fin-form" onSubmit={submit}>
      <label>Що записати<select value={form.kind} onChange={(e) => set({ kind: e.target.value, category: Object.keys(data.categories[e.target.value])[0] })}><option value="EXPENSE">Витрата</option><option value="INCOME">Дохід поза сайтом</option></select></label>
      <label>Категорія<select value={form.category} onChange={(e) => set({ category: e.target.value })}>{Object.entries(data.categories[form.kind]).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
      <label>Сума, ₴<input type="number" inputMode="decimal" min={0.01} max={1000000} step={0.01} value={form.amount} onChange={(e) => set({ amount: e.target.value })} required /></label>
      <label>Дата<input type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} required /></label>
      <label className="wide">За що<input value={form.title} onChange={(e) => set({ title: e.target.value })} minLength={2} maxLength={120} autoComplete="off" placeholder={form.kind === 'EXPENSE' ? 'Наприклад, Railway за грудень' : 'Наприклад, доступ для агенції, переказ'} required /></label>
      {form.kind === 'INCOME'
        ? <label className="wide fin-check"><input type="checkbox" checked={form.taxed} onChange={(e) => set({ taxed: e.target.checked })} /> Гроші прийшли на ФОП, відняти {pct(data.current.taxBps)}</label>
        : <small className="wide">Комісію WayForPay і податок ФОП з оплат на сайті не записуйте: їх уже віднято.</small>}
      <button className="primary-button" type="submit" disabled={busy}>Записати</button>
    </form>
  )
}

const FILTERS = [['all', 'Усі'], ['in', 'Надходження'], ['out', 'Витрати й виплати']]
const isOut = (o) => o.type === 'expense' || o.type === 'payout'
const PAGE = 50

function Operations({ ops, off, busy, send }) {
  const [filter, setFilter] = useState('all')
  const [shown, setShown] = useState(PAGE)
  const list = ops.filter((o) => filter === 'all' || (filter === 'out') === isOut(o))
  const remove = (o) => window.confirm(`Прибрати запис «${o.title}» на ${money(o.grossKop)}?`) && send(`/entries/${o.id}`, 'DELETE', undefined, 'Запис прибрано.')
  const about = (o) => ({
    payment: `Тариф «${planName[o.plan] || 'доступ'}»`, refunded: `Тариф «${planName[o.plan] || 'доступ'}», кошти повернено`, payout: 'Виплата партнеру',
  })[o.type] || o.category
  return (
    <>
      <div className="filters fin-filters">{FILTERS.map(([id, name]) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => { setFilter(id); setShown(PAGE) }}>{name}</button>)}</div>
      {list.length === 0 ? <p className="empty">За цей період тут нічого немає.</p> : <ul className="fin-list">
        {list.slice(0, shown).map((o) => {
          const net = o.grossKop - cut(o, off)
          return (
            <li key={`${o.type}${o.id}`} className={o.type === 'refunded' ? 'fin-refunded' : undefined}>
              <div><strong>{o.title || o.who}</strong><span>{about(o)}{o.email && o.email !== o.who ? ` · ${o.email}` : ''}</span><span>{day(o.day)}</span>
                {(o.type === 'income' || o.type === 'expense') && <button className="text-button" type="button" disabled={busy} onClick={() => remove(o)}>Прибрати</button>}</div>
              <div className="fin-money"><b className={isOut(o) ? undefined : o.type === 'refunded' ? 'fin-void' : 'fin-plus'}>{isOut(o) ? money(-o.grossKop) : money(net)}</b>
                {!isOut(o) && net !== o.grossKop && <span>з {money(o.grossKop)}</span>}</div>
            </li>
          )
        })}
      </ul>}
      {list.length > shown && <button className="small-button fin-more" type="button" onClick={() => setShown(shown + PAGE)}>Показати давніші</button>}
    </>
  )
}

function Months({ rows, off, onOpen }) {
  return (
    <div className="fin-scroll" tabIndex={0} role="region" aria-label="По місяцях">
      <table className="mon-table fin-table">
        <thead><tr><th>Місяць</th><th>Оплачено</th><th>На картці</th><th>Інші доходи</th><th>Витрати й виплати</th><th>Прибуток</th></tr></thead>
        <tbody>{rows.map((m) => (
          <tr key={m.month}>
            <td><button type="button" className="text-button" onClick={() => onOpen(m.month)}>{monthName(m.month)}</button></td>
            <td>{money(m.paidKop)}</td><td>{money(onCard(m, off))}</td><td>{money(otherIncome(m, off))}</td><td>{money(-(m.expensesKop + m.payoutsKop))}</td><td><b>{money(profit(m, off))}</b></td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  )
}

function Rates({ data, busy, send }) {
  const [service, setService] = useState(String(data.current.serviceBps / 100))
  const [tax, setTax] = useState(String(data.current.taxBps / 100))
  const [from, setFrom] = useState(data.today)
  function submit(event) {
    event.preventDefault()
    send('/rates', 'POST', { servicePercent: Number(service), taxPercent: Number(tax), from }, `Відсотки збережено, діють з ${day(from)}.`)
  }
  return (
    <>
      <p className="page-intro">Нові відсотки діють з указаної дати, а попередні оплати не перераховуються. Щоб виправити запис, збережіть його ще раз з тією самою датою. Обидва відсотки рахуються від повної суми оплати: дохід ФОП комісія сервісу не зменшує.</p>
      <form className="preview-fields promo-fields fin-form" onSubmit={submit}>
        <label>Комісія WayForPay, %<input type="number" inputMode="decimal" min={0} max={100} step={0.01} value={service} onChange={(e) => setService(e.target.value)} required /></label>
        <label>Податок ФОП, %<input type="number" inputMode="decimal" min={0} max={100} step={0.01} value={tax} onChange={(e) => setTax(e.target.value)} required /></label>
        <label>Діють з<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} required /></label>
        <button className="primary-button" type="submit" disabled={busy}>Зберегти</button>
      </form>
      <ul className="ref-payouts">{[...data.rates].reverse().map((r) => (
        <li key={r.id}>З {day(r.from)}: WayForPay {pct(r.serviceBps)}, ФОП {pct(r.taxBps)}
          {data.rates.length > 1 && <button className="text-button" type="button" disabled={busy} onClick={() => window.confirm('Прибрати ці відсотки? Оплати за цей час перерахуються за попередніми.') && send(`/rates/${r.id}`, 'DELETE', undefined, 'Запис прибрано.')}>Прибрати</button>}</li>
      ))}</ul>
    </>
  )
}

const CLIENT_FILTERS = [['all', 'Усі'], ['active', 'Доступ є'], ['ended', 'Доступ закінчився']]
const hasAccess = (c) => c.access.active || c.access.waiting

function Clients({ clients }) {
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const list = clients.filter((c) => (filter === 'all' || (filter === 'active') === hasAccess(c)) && `${c.name || ''} ${c.email}`.toLowerCase().includes(q))
  const access = ({ access: a }) => (a.active ? `Доступ до ${moment(a.until)}` : a.waiting ? 'Є невикористаний «День»' : a.ended ? `Доступ закінчився ${moment(a.ended)}` : 'Доступу немає')
  return (
    <>
      <p className="page-intro">Усі, хто платив на сайті, за весь час. Угорі ті, хто приніс найбільше. Кому доступ закінчився, тим можна написати й запропонувати продовжити.</p>
      <div className="admin-search"><input type="search" aria-label="Клієнт: імʼя або пошта" placeholder="Клієнт: імʼя або пошта" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
      <div className="filters fin-filters">{CLIENT_FILTERS.map(([id, name]) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>{name}</button>)}</div>
      {list.length === 0 ? <p className="empty">{clients.length ? 'За цими умовами нікого не знайдено.' : 'Тут зʼявиться перший клієнт, щойно хтось оплатить доступ на сайті.'}</p> : <ul className="fin-list">
        {list.map((c) => (
          <li key={c.id}>
            <div><strong>{c.name || 'Без імені'}</strong><a className="note-link" href={`mailto:${c.email}`}>{c.email}</a><span className={hasAccess(c) ? 'admin-ok' : undefined}>{access(c)}</span></div>
            <div className="fin-money"><b>{money(c.paidKop)}</b><span>{c.count} {plural(c.count, 'оплата', 'оплати', 'оплат')}</span><span>остання {moment(c.lastAt)}, «{planName[c.lastPlan] || 'доступ'}»</span></div>
          </li>
        ))}
      </ul>}
    </>
  )
}

// Вкладка «Фінанси» в адмінці: скільки оплатили, скільки лишилося після комісії й податку, витрати та клієнти.
export function FinancePanel() {
  const [view, setView] = useState('money')
  const [month, setMonth] = useState(null) // null: поточний місяць, 'all': увесь час
  const [data, setData] = useState(null)
  const [off, setOff] = useState({ service: false, tax: false })
  const [message, setMessage] = useState(null)
  const [busy, setBusy] = useState(false)

  const period = month || new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Kyiv' }).slice(0, 7)
  const query = period === 'all' ? '' : `?month=${period}`
  useEffect(() => {
    let alive = true
    api(`/api/admin/finance${query}`).then((r) => {
      if (!alive) return
      if (r.ok) setData(r.data)
      else setMessage({ type: 'error', text: r.data.error || 'Не вдалося завантажити. Оновіть сторінку.' })
    })
    return () => { alive = false }
  }, [query])

  async function send(path, method, body, done, at) {
    setBusy(true)
    const r = await api(`/api/admin/finance${path}${query}`, { method, body })
    setBusy(false)
    if (r.ok) setData(r.data)
    setMessage(r.ok ? { at, type: 'success', text: done } : { at, type: 'error', text: r.data.error || 'Не вдалося зберегти. Спробуйте ще раз.' })
    return r.ok
  }
  const open = (value) => { setMonth(value); setData(null); setMessage(null) } // старі суми під новим місяцем не показуємо
  // Повідомлення стоїть біля тієї дії, якої стосується.
  const note = (at) => message && message.at === at && <p className={`form-message ${message.type}`} role={message.type === 'error' ? 'alert' : 'status'}>{message.text}</p>

  return (
    <>
      <h1>Фінанси</h1>
      <div className="filters fin-views">
        <button type="button" aria-pressed={view === 'money'} onClick={() => setView('money')}>Гроші</button>
        <button type="button" aria-pressed={view === 'clients'} onClick={() => setView('clients')}>Клієнти</button>
      </div>
      {!data ? note() || <p className="empty">Завантаження…</p> : view === 'clients' ? <Clients clients={data.clients} /> : <>
        <label className="fin-period">Період
          <select value={period} disabled={busy} onChange={(e) => open(e.target.value)}>
            {[...new Set([period, ...data.months])].filter((m) => m !== 'all').sort().reverse().map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
            <option value="all">Увесь час</option>
          </select>
        </label>
        <Summary data={data} off={off} setOff={setOff} />
        {period === 'all' && <><h2 className="admin-sub">По місяцях</h2><Months rows={data.byMonth} off={off} onOpen={open} /></>}
        <h2 className="admin-sub">Записати витрату або дохід</h2>
        <EntryForm data={data} busy={busy} send={(...args) => send(...args, 'entry')} />
        {note('entry')}
        <h2 className="admin-sub">Операції</h2>
        {note('list')}
        <Operations key={period} ops={data.ops} off={off} busy={busy} send={(...args) => send(...args, 'list')} />
        <h2 className="admin-sub">Відсотки</h2>
        <Rates data={data} busy={busy} send={(...args) => send(...args, 'rates')} />
        {note('rates')}
      </>}
    </>
  )
}
