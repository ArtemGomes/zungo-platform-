import { useEffect, useState } from 'react'
import { api } from './api'
import { PLAN_KINDS } from './access'
import { ContactButtons } from './Legal'
import { PromoForm } from './Promo'

const POLL_MS = 4000
const POLL_LIMIT = 15

const TEXT = {
  uk: {
    title: 'Оплата доступу', account: (email) => `Доступ відкриється для акаунта ${email}.`,
    legend: 'Тариф',
    plans: { DAY: ['День', '24 години з першого запуску гри. До того день не витрачається.'], WEEK: ['Тиждень', 'Необмежені запуски ігор протягом 7 днів.'], MONTH: ['Місяць', 'Необмежені запуски ігор протягом місяця.'] },
    extend: 'У вас уже є активний доступ. «Тиждень» або «Місяць» почнеться, коли він закінчиться, тож дні не згорять.',
    consent: ['Прошу розпочати надання послуги негайно. Розумію, що після повного виконання послуги втрачаю право відмовитися від договору, а в разі часткового використання оплачую пропорційно використаний період. Погоджуюся з ', 'Умовами', '.'],
    discount: (d) => `Промокод ${d.code}: знижка ${d.percent}% на цю оплату.`, was: 'Ціна без знижки:',
    pay: (sum) => `Оплатити ${sum} ₴`, busy: 'Відкриваємо сторінку оплати…',
    note: 'Дані картки ви вводите на сторінці WayForPay, ми їх не бачимо. Оплата разова, без автоматичних списань.',
    needConsent: 'Поставте позначку згоди, щоб перейти до оплати.',
    off: ['Оплата на сайті зараз недоступна', 'Напишіть нам, і ми надішлемо реквізити.'],
    wait: ['Перевіряємо оплату', 'Чекаємо на підтвердження від банку. Зазвичай це кілька секунд, сторінку можна не оновлювати.'],
    slow: ['Банк ще не підтвердив оплату', 'Якщо кошти списано, доступ відкриється сам, щойно банк підтвердить платіж. Ми також надішлемо лист. Платити вдруге не треба.'],
    paid: ['Оплату отримано, доступ відкрито', { DAY: '24 години почнуться, коли ви вперше запустите гру.', WEEK: 'Можна запускати ігри. Дату закінчення видно в кабінеті.', MONTH: 'Можна запускати ігри. Дату закінчення видно в кабінеті.' }],
    failed: ['Оплата не пройшла', 'Доступ не відкрито. Спробуйте ще раз або іншою карткою.'],
    refunded: ['Кошти повернуто', 'Доступ за цією оплатою закрито.'],
    missing: ['Не вдалося знайти оплату', 'Перевірте, чи ви ввійшли в той самий акаунт, з якого платили.'],
    play: 'Запустити гру', cabinet: 'Мій кабінет', again: 'Спробувати ще раз', check: 'Перевірити ще раз', resume: 'Повернутися до оплати', prices: 'До тарифів',
  },
  en: {
    title: 'Pay for access', account: (email) => `Access will open for the account ${email}.`,
    legend: 'Plan',
    plans: { DAY: ['Day', '24 hours from your first game launch. Until then the day is not used.'], WEEK: ['Week', 'Unlimited game launches for 7 days.'], MONTH: ['Month', 'Unlimited game launches for a month.'] },
    extend: 'You already have active access. “Week” or “Month” will start when it ends, so no days are lost.',
    consent: ['I ask you to start providing the service immediately. I understand that I lose the right to withdraw once the service has been fully performed, and that I pay proportionally for the period used if it is performed in part. I agree to the ', 'Terms', '.'],
    discount: (d) => `Promo code ${d.code}: ${d.percent}% off this payment.`, was: 'Price without discount:',
    pay: (sum) => `Pay ${sum} ₴`, busy: 'Opening the payment page…',
    note: 'You enter card details on the WayForPay page, we never see them. One-time payment, no automatic charges.',
    needConsent: 'Tick the consent box to continue to payment.',
    off: ['Payment on the site is not available right now', 'Write to us and we will send payment details.'],
    wait: ['Checking your payment', 'Waiting for the bank to confirm. It usually takes a few seconds, no need to refresh.'],
    slow: ['The bank has not confirmed the payment yet', 'If you were charged, access will open by itself once the bank confirms. We will also e-mail you. There is no need to pay again.'],
    paid: ['Payment received, access is open', { DAY: 'Your 24 hours start when you first launch a game.', WEEK: 'You can launch games now. The end date is in your account.', MONTH: 'You can launch games now. The end date is in your account.' }],
    failed: ['The payment did not go through', 'Access was not opened. Try again or use another card.'],
    refunded: ['Payment refunded', 'Access from this payment is closed.'],
    missing: ['Payment not found', 'Check that you are signed in to the account you paid from.'],
    play: 'Launch a game', cabinet: 'My account', again: 'Try again', check: 'Check again', resume: 'Back to payment', prices: 'See pricing',
  },
}

const money = (n) => n.toLocaleString('uk-UA')

export function CheckoutPage({ kind, user, config, enabled, lang, onUser }) {
  const t = TEXT[lang]
  const [plan, setPlan] = useState(PLAN_KINDS.includes(kind) ? kind : 'DAY')
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const discount = user.discount
  const prices = discount ? discount.prices : config.prices

  // Повернення кнопкою «Назад» зі сторінки оплати: браузер показує стару сторінку, кнопка має знову працювати.
  useEffect(() => {
    const onShow = () => setBusy(false)
    window.addEventListener('pageshow', onShow)
    return () => window.removeEventListener('pageshow', onShow)
  }, [])

  if (!enabled) return (
    <main className="cabinet pay">
      <h1>{t.off[0]}</h1>
      <p className="page-intro">{t.off[1]}</p>
      <ContactButtons lang={lang} />
    </main>
  )

  async function submit(event) {
    event.preventDefault()
    if (!consent) { setError(t.needConsent); return }
    setBusy(true); setError('')
    const r = await api('/api/payments/checkout', { method: 'POST', body: { kind: plan, consent, amountUah: prices[plan] } })
    if (r.ok) { window.location.assign(r.data.pageUrl); return }
    if (r.data.code === 'PRICE_CHANGED') {
      const me = await api('/api/auth/me')
      if (me.ok) onUser(me.data.user)
    }
    setBusy(false)
    setError(r.data.error)
  }

  return (
    <main className="cabinet pay">
      <h1>{t.title}</h1>
      <p className="page-intro">{t.account(user.email)}</p>
      <form onSubmit={submit} noValidate>
        <fieldset className="pay-plans" aria-label={t.legend}>
          {PLAN_KINDS.map((k) => (
            <label className="pay-plan" key={k}>
              <input type="radio" name="plan" value={k} checked={plan === k} onChange={() => setPlan(k)} />
              <strong>{t.plans[k][0]}</strong><b>{discount && <s><span className="sr-only">{t.was} </span>{money(config.prices[k])}</s>}{money(prices[k])} ₴</b>
              <span>{t.plans[k][1]}</span>
            </label>
          ))}
        </fieldset>
        {discount && <p className="pay-note">{t.discount(discount)}</p>}
        {user.access?.active && plan !== 'DAY' && <p className="pay-note">{t.extend}</p>}
        <label className="pay-consent">
          <input type="checkbox" checked={consent} onChange={(e) => { setConsent(e.target.checked); setError('') }} />
          <span>{t.consent[0]}<a href="#terms" target="_blank" rel="noopener">{t.consent[1]}</a>{t.consent[2]}</span>
        </label>
        {error && <p className="form-message error" role="alert">{error}</p>}
        <button className="primary-button" type="submit" disabled={busy}>{busy ? t.busy : t.pay(money(prices[plan]))}</button>
      </form>
      <p className="pay-note">{t.note}</p>
      <PromoForm onUser={onUser} lang={lang} />
    </main>
  )
}

export function PaymentResultPage({ id, lang, onPaid }) {
  const t = TEXT[lang]
  const [payment, setPayment] = useState(null)
  const [missing, setMissing] = useState(!id)
  const [round, setRound] = useState(0)
  const [slow, setSlow] = useState(false)

  useEffect(() => {
    if (!id) return undefined
    let alive = true
    let timer
    let tries = 0
    async function check() {
      const r = await api(`/api/payments/${encodeURIComponent(id)}`)
      if (!alive) return
      if (r.status === 404) { setMissing(true); return }
      if (r.ok) setPayment(r.data.payment)
      if (r.ok && r.data.payment.status !== 'PENDING') {
        if (r.data.payment.status === 'PAID') {
          const me = await api('/api/auth/me')
          if (alive && me.ok) onPaid(me.data.user)
        }
        return
      }
      tries += 1
      if (tries >= POLL_LIMIT) setSlow(true)
      else timer = setTimeout(check, POLL_MS)
    }
    check()
    return () => { alive = false; clearTimeout(timer) }
  }, [id, round, onPaid])

  const status = payment?.status
  const state = missing ? 'missing' : status === 'PAID' ? 'paid' : status === 'FAILED' ? 'failed' : status === 'REFUNDED' ? 'refunded' : slow ? 'slow' : 'wait'
  const [title, text] = t[state]
  return (
    <main className="cabinet pay">
      <div role="status">
        <h1>{title}</h1>
        <p className="page-intro">{state === 'paid' ? text[payment.kind] : text}</p>
      </div>
      <div className="pay-actions">
        {state === 'paid' && <><a className="primary-button" href="#games">{t.play}</a><a className="small-button" href="#cabinet">{t.cabinet}</a></>}
        {state === 'failed' && <a className="primary-button" href={`#checkout?plan=${payment.kind}`}>{t.again}</a>}
        {state === 'slow' && <button className="primary-button" type="button" onClick={() => { setSlow(false); setRound((n) => n + 1) }}>{t.check}</button>}
        {state === 'slow' && payment && <a className="small-button" href={`#checkout?plan=${payment.kind}`}>{t.resume}</a>}
        {(state === 'missing' || state === 'refunded') && <a className="primary-button" href="#tariffs">{t.prices}</a>}
      </div>
      {(state === 'slow' || state === 'failed' || state === 'missing') && <ContactButtons lang={lang} />}
    </main>
  )
}
