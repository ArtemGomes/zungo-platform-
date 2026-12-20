import { useState } from 'react'
import { api } from './api'

const text = {
  uk: { title: 'Введіть код гри', ph: '123 456', go: 'Приєднатися', wait: 'Шукаємо…', bad: 'Введіть 6 цифр коду з екрана ведучого.', none: 'Гру з таким кодом не знайдено. Перевірте код на екрані.', hint: 'Код показано на великому екрані ведучого', host: 'Хочете самі вести гру?', hostLink: 'Створити й запустити' },
  en: { title: 'Enter game code', ph: '123 456', go: 'Join', wait: 'Looking…', bad: 'Enter the 6-digit code from the host screen.', none: 'No game with this code. Check the code on the screen.', hint: 'The code is on the host’s big screen', host: 'Want to host a game yourself?', hostLink: 'Create and launch' },
}

const format = (value) => {
  const digits = value.replace(/\D/g, '').slice(0, 6)
  return digits.length > 3 ? `${digits.slice(0, 3)} ${digits.slice(3)}` : digits
}

export function JoinForm({ lang = 'uk', compact = false }) {
  const t = text[lang] || text.uk
  const [code, setCode] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    const digits = code.replace(/\D/g, '')
    if (digits.length !== 6) return setMessage(t.bad)
    setBusy(true); setMessage('')
    const result = await api(`/api/rooms/${digits}`)
    setBusy(false)
    if (!result.ok) return setMessage(t.none)
    window.location.href = `/games/${result.data.game}/play.html?r=${digits}`
  }

  return (
    <form className={`join-form ${compact ? 'compact' : ''}`} onSubmit={submit}>
      {!compact && <label htmlFor="join-code">{t.title}</label>}
      <input id="join-code" inputMode="numeric" autoComplete="off" value={code} placeholder={t.ph} aria-label={t.title} onChange={(e) => setCode(format(e.target.value))} />
      <button className="join-go" type="submit" disabled={busy}>{busy ? t.wait : t.go}</button>
      {message && <p className="join-error" role="alert">{message}</p>}
    </form>
  )
}

export function JoinPage({ lang }) {
  const t = text[lang] || text.uk
  return (
    <main className="join-page">
      <div className="join-card">
        <h1>FunHost</h1>
        <JoinForm lang={lang} />
        <p className="join-hint">{t.hint}</p>
      </div>
      <p className="join-host">{t.host} <a href="#quizzes">{t.hostLink} →</a></p>
    </main>
  )
}
