import { useEffect, useRef, useState } from 'react'
import { api } from './api'
import { downloadFile, qrPng } from './qr'

const planName = { DAY: 'День', WEEK: 'Тиждень', MONTH: 'Місяць', YEAR: 'Рік' }
const fmtDay = (value) => new Date(value).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', year: 'numeric' })
const fmtSum = (value) => `${value.toLocaleString('uk-UA')} ₴`
const fmtKop = (kop) => `${(kop / 100).toLocaleString('uk-UA', { minimumFractionDigits: kop % 100 ? 2 : 0, maximumFractionDigits: 2 })} ₴`

export function LinkField({ url, label }) {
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
            {p.purchases.map((b) => <span key={b.at} className="ref-bought">Тариф «{planName[b.kind]}», {fmtDay(b.at)}{b.amountUah ? `, ${fmtSum(b.amountUah)}` : ''}{b.commissionKop > 0 ? `, відсоток ${fmtKop(b.commissionKop)}` : ''}</span>)}
            {p.purchases.length === 0 && <span>{p.verified === false ? 'Пошту ще не підтверджено' : 'Покупок ще немає'}</span>}
          </div>
        </li>
      ))}
    </ul>
  )
}

function Money({ balance }) {
  return (
    <>
      <dl className="ref-figures ref-money">
        <div><dt>нараховано</dt><dd>{fmtKop(balance.earnedKop)}</dd></div>
        <div><dt>виплачено</dt><dd>{fmtKop(balance.paidKop)}</dd></div>
        <div><dt>до виплати</dt><dd className={balance.dueKop > 0 ? 'ref-due' : undefined}>{fmtKop(Math.max(0, balance.dueKop))}</dd></div>
        {balance.heldKop > 0 && <div><dt>очікує 14 днів</dt><dd>{fmtKop(balance.heldKop)}</dd></div>}
      </dl>
      {balance.dueKop < 0 && <p className="device-note">Виплачено на {fmtKop(-balance.dueKop)} більше, ніж уже доступно: частину оплат повернули або виплату зробили раніше. Різниця врахується в наступних нарахуваннях.</p>}
    </>
  )
}

const payoutText = (p) => (p.kind ? `Доступ «${planName[p.kind]}» замість ${fmtKop(p.amountKop)}, ${fmtDay(p.at)}` : `Виплата ${fmtKop(p.amountKop)}, ${fmtDay(p.at)}`)

// Відсоток можна забрати не грошима, а доступом за ціною тарифу.
function TakeAccess({ dueKop, prices, onChange }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)
  async function take(kind) {
    if (!window.confirm(`Взяти доступ «${planName[kind]}» за ${fmtSum(prices[kind])} з вашого відсотка? Повернути цю суму грошима вже не можна.`)) return
    setBusy(true)
    const r = await api('/api/referrals/mine/access', { method: 'POST', body: { kind } })
    setBusy(false)
    if (r.ok) onChange(r.data)
    setMessage(r.ok
      ? { type: 'success', text: kind === 'DAY' ? 'Доступ «День» додано. 24 години почнуться з першого запуску гри.' : `Доступ «${planName[kind]}» додано. Якщо у вас уже є доступ, новий почнеться після нього.` }
      : { type: 'error', text: r.data.error || 'Не вдалося. Спробуйте ще раз.' })
  }
  return (
    <div className="ref-take">
      <p>Можна взяти доступом замість грошей{dueKop < prices.DAY * 100 ? `: щойно до виплати буде ${fmtSum(prices.DAY)}, стане доступний «День».` : ':'}</p>
      <div>{Object.entries(prices).map(([kind, price]) => (
        <button key={kind} className="small-button" type="button" disabled={busy || dueKop < price * 100} onClick={() => take(kind)}>{planName[kind]}, {fmtSum(price)}</button>
      ))}</div>
      {message && <p className={`form-message ${message.type}`} role={message.type === 'error' ? 'alert' : 'status'}>{message.text}</p>}
    </div>
  )
}

const promoTexts = (url) => [
  ['Допис', `Ведучі, гляньте Event Space 🎉

Це ігри для гостей на великому екрані: вікторина, гучні перегони, стіна вітань та інші. Гості сканують QR-код і грають зі своїх телефонів, нічого не встановлюючи.

Після реєстрації є безкоштовне демо на 5 хвилин, а доступ можна взяти навіть на один день.

Моє партнерське посилання: ${url}`],
  ['Повідомлення колезі', `Привіт! Є Event Space: ігри для свят, у які гості грають зі своїх телефонів за QR-кодом. Демо безкоштовне. Якщо захочеш спробувати, ось моє партнерське посилання: ${url}`],
]

function PromoText({ title, text }) {
  const [copied, setCopied] = useState(false)
  const field = useRef(null)
  async function copy() {
    try { await navigator.clipboard.writeText(text) } catch { field.current.select(); document.execCommand('copy') }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  return (
    <div className="ref-text">
      <h4>{title}</h4>
      <textarea ref={field} readOnly value={text} rows={title === 'Допис' ? 11 : 5} aria-label={title} />
      <button className="small-button" type="button" onClick={copy} aria-live="polite">{copied ? 'Скопійовано' : 'Копіювати текст'}</button>
    </div>
  )
}

// Набір для реклами: QR-код, картинка для сторіс і готові тексти з посиланням партнера.
function PromoKit({ url }) {
  const [qr, setQr] = useState('')
  useEffect(() => {
    let alive = true
    qrPng(url).then((png) => { if (alive) setQr(png) }).catch(() => {})
    return () => { alive = false }
  }, [url])
  return (
    <>
      <h3 className="ref-people-title">Набір для реклами</h3>
      <div className="ref-kit">
        <figure>
          <img className="ref-story" src="/partner/story.jpg" alt="Картинка для сторіс: ігри для твоїх подій" width="1080" height="1920" loading="lazy" />
          <figcaption><strong>Картинка для сторіс</strong>На вільне місце під текстом додайте наліпку «Посилання».</figcaption>
          <a className="small-button" href="/partner/story.jpg" download="event-space-story.jpg">Завантажити</a>
        </figure>
        <figure>
          {qr ? <img className="ref-qr" src={qr} alt="QR-код вашого посилання" /> : <div className="ref-qr" />}
          <figcaption><strong>QR-код</strong>Для слайда, візитки чи афіші. Веде на ваше посилання.</figcaption>
          <button className="small-button" type="button" disabled={!qr} onClick={() => downloadFile(qr, `event-space-${url.split('/').pop()}.png`)}>Завантажити</button>
        </figure>
        <div className="ref-texts">{promoTexts(url).map(([title, text]) => <PromoText key={title} title={title} text={text} />)}</div>
      </div>
    </>
  )
}

// Вкладка «Запрошені» в кабінеті ведучого, якому адміністратор створив посилання.
export function PartnerSection({ data, onChange, onLinkTelegram }) {
  const { link, totals, people, balance, payouts } = data
  return (
    <section className="cabinet-section" aria-labelledby="partner-title">
      <h2 id="partner-title">Ваші запрошені</h2>
      {link.isActive ? <>
        <p className="page-intro">Діліться цим посиланням. Тут видно, хто за ним зареєструвався й купив доступ.{link.percent > 0 && ` Ваш відсоток з оплат на сайті: ${link.percent}%.`}</p>
        <LinkField url={link.url} label="Ваше посилання" />
      </> : <p className="page-intro">Посилання зараз вимкнено, тож нові реєстрації не рахуються. Усі, хто прийшов раніше, лишаються у списку.</p>}
      <div className="stat-grid ref-stats">
        <div className="stat"><strong>{link.visits}</strong><span>Переходів</span></div>
        <div className="stat"><strong>{totals.signups}</strong><span>Реєстрацій</span></div>
        <div className="stat"><strong>{totals.buyers}</strong><span>Покупців</span></div>
      </div>
      {(link.percent > 0 || balance.earnedKop > 0 || payouts.length > 0) && <>
        <h3 className="ref-people-title">Ваш відсоток</h3>
        <Money balance={balance} />
        <p className="page-intro">Відсоток стає доступним до виплати через 14 днів після покупки: доти покупець може повернути кошти.</p>
        <TakeAccess dueKop={balance.dueKop} prices={data.prices} onChange={onChange} />
        {payouts.length > 0 && <ul className="ref-payouts">{payouts.map((p) => <li key={p.id}>{payoutText(p)}</li>)}</ul>}
        {onLinkTelegram && <p className="page-intro">Бот може писати вам про кожну покупку за посиланням. <button className="text-button ref-inline" type="button" onClick={onLinkTelegram}>Привʼязати Telegram</button></p>}
      </>}
      {link.isActive && <PromoKit url={link.url} />}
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
  if (!link.email) return 'Пошту не вказано, тому партнер не бачить свого кабінету.'
  if (link.openedBy) return `Кабінет відкрито для ${link.openedBy}.`
  return `Кабінет чекає на ${link.email}: партнеру треба увійти або зареєструватися з цією поштою.`
}

function PartnerCard({ link, busy, onSave, onPay, onUnpay }) {
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(link.name)
  const [email, setEmail] = useState(link.email || '')
  const [percent, setPercent] = useState(String(link.percent))
  const [paying, setPaying] = useState(false)
  const [amount, setAmount] = useState('')
  const t = link.totals
  const { balance, payouts } = link

  async function submit(event) {
    event.preventDefault()
    if (await onSave(link, { name, email, percent: Number(percent) })) setEditing(false)
  }
  function toggle() {
    if (link.isActive && !window.confirm(`Вимкнути посилання «${link.name}»? Нові реєстрації за ним не рахуватимуться. З покупок людей, які вже прийшли, відсоток нараховуватиметься й далі. Увімкнути можна будь-коли.`)) return
    onSave(link, { isActive: !link.isActive })
  }

  function togglePaying() {
    setAmount(balance.dueKop > 0 ? String(balance.dueKop / 100) : '')
    setPaying(!paying)
  }
  async function pay(event) {
    event.preventDefault()
    if (await onPay(link, Number(amount))) setPaying(false)
  }

  return (
    <li className={`ref-card${link.isActive ? '' : ' off'}`}>
      <h2>{link.name}{!link.isActive && <small>вимкнено</small>}</h2>
      <p>{cabinetState(link)}</p>
      {link.percent > 0 ? <p>Відсоток з нових покупок: {link.percent}%.</p> : <p className="ref-warn">Відсоток не призначено, тож за покупки нічого не нараховується.</p>}
      <LinkField url={link.url} label={`Посилання: ${link.name}`} />
      <dl className="ref-figures">
        <div><dt>переходів</dt><dd>{link.visits}</dd></div>
        <div><dt>реєстрацій</dt><dd>{t.signups}</dd></div>
        <div><dt>покупців</dt><dd>{t.buyers}</dd></div>
        <div><dt>покупок</dt><dd>{t.purchases}</dd></div>
        <div><dt>на суму</dt><dd>{fmtSum(t.revenueUah)}</dd></div>
      </dl>
      <Money balance={balance} />
      {payouts.length > 0 && <ul className="ref-payouts">{payouts.map((p) => (
        <li key={p.id}>{payoutText(p)}{!p.kind && <button className="text-button" type="button" disabled={busy} onClick={() => onUnpay(link, p)}>Прибрати запис</button>}</li>
      ))}</ul>}
      <div className="ref-actions">
        {balance.earnedKop > balance.paidKop && <button className="text-button" type="button" aria-expanded={paying} onClick={togglePaying}>Записати виплату</button>}
        {link.people.length > 0 && <button className="text-button" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Сховати людей' : `Показати людей (${link.people.length})`}</button>}
        <button className="text-button" type="button" aria-expanded={editing} onClick={() => setEditing(!editing)}>Змінити дані</button>
        <button className="text-button" type="button" disabled={busy} onClick={toggle}>{link.isActive ? 'Вимкнути' : 'Увімкнути'}</button>
      </div>
      {editing && <form className="preview-fields ref-form" onSubmit={submit}>
        <label>Ім’я партнера<input value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={60} required /></label>
        <label>Пошта його акаунта<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} /></label>
        <label>Відсоток<input type="number" inputMode="numeric" min={0} max={100} step={1} value={percent} onChange={(e) => setPercent(e.target.value)} required /></label>
        <button className="primary-button" type="submit" disabled={busy}>Зберегти</button>
      </form>}
      {paying && <form className="preview-fields ref-form ref-pay" onSubmit={pay}>
        <label>Скільки ви переказали, ₴<input type="number" inputMode="decimal" min={0.01} step={0.01} value={amount} onChange={(e) => setAmount(e.target.value)} required /></label>
        <button className="primary-button" type="submit" disabled={busy}>Записати</button>
      </form>}
      {open && <People people={link.people} />}
    </li>
  )
}

// Вкладка «Партнери» в адмінці: посилання для партнерів і результат кожного.
export function PartnersPanel() {
  const [links, setLinks] = useState(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [percent, setPercent] = useState('')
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
    if (await send('/api/admin/referrals', 'POST', { name, email, percent: Number(percent) }, `Посилання для «${name.trim()}» створено.`)) { setName(''); setEmail('') }
  }
  const save = (link, body) => send(`/api/admin/referrals/${link.id}`, 'PATCH', body, 'Зміни збережено.')
  const pay = (link, amountUah) => send(`/api/admin/referrals/${link.id}/payouts`, 'POST', { amountUah }, `Виплату для «${link.name}» записано.`)
  const unpay = (link, payout) => window.confirm(`Прибрати запис про виплату ${fmtKop(payout.amountKop)}? Ця сума знову стане боргом перед партнером.`)
    && send(`/api/admin/referrals/${link.id}/payouts/${payout.id}`, 'DELETE', undefined, 'Запис про виплату прибрано.')

  return (
    <>
      <h1>Партнери</h1>
      <p className="page-intro">Створіть посилання для партнера й призначте йому відсоток з покупок. Партнер побачить у кабінеті вкладку «Запрошені»: скорочені імена, приховані пошти, куплені тарифи й свій відсоток. Гроші ви переказуєте самі, а тут записуєте виплату.</p>
      <form className="preview-fields ref-form" onSubmit={create}>
        <label>Ім’я партнера<input value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={60} autoComplete="off" required /></label>
        <label>Пошта акаунта (можна пізніше)<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} autoComplete="off" /></label>
        <label>Відсоток<input type="number" inputMode="numeric" min={0} max={100} step={1} value={percent} onChange={(e) => setPercent(e.target.value)} required /></label>
        <button className="primary-button" type="submit" disabled={busy}>Створити посилання</button>
      </form>
      {message && <p className={`form-message ${message.type}`} style={{ marginTop: 14 }} role={message.type === 'error' ? 'alert' : 'status'}>{message.text}</p>}
      {links === null ? !message && <p className="empty">Завантаження…</p> : links.length === 0
        ? <p className="empty">Посилань ще немає. Створіть перше, і тут з’явиться його статистика.</p>
        : <>
          <ul className="admin-list">{links.map((link) => <PartnerCard key={link.id} link={link} busy={busy} onSave={save} onPay={pay} onUnpay={unpay} />)}</ul>
          <p className="device-note" style={{ marginTop: 18 }}>Реєстрація рахується з підтвердженою поштою, протягом 30 днів після переходу. Покупки й відсоток: лише оплати на сайті, без повернених. Доступ, виданий вручну, сюди не входить. Новий відсоток діє на наступні покупки, а вже нараховане не змінюється.</p>
        </>}
    </>
  )
}
