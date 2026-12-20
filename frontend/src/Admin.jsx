import { useEffect, useState } from 'react'
import { api } from './api'

const kinds = [['DAY', 'День'], ['MONTH', 'Місяць'], ['YEAR', 'Рік']]
const kindName = { DAY: 'День', MONTH: 'Місяць', YEAR: 'Рік' }
const fmt = (value) => (value ? new Date(value).toLocaleString('uk-UA', { dateStyle: 'medium', timeStyle: 'short' }) : '—')

function accessText(user) {
  const a = user.access
  if (a.active) return `Активний до ${fmt(a.until)}`
  if (a.pendingDayPasses) return `Є невикористаних «день»: ${a.pendingDayPasses} (старт при першому запуску)`
  return 'Немає доступу'
}

export function AdminPage() {
  const [query, setQuery] = useState('')
  const [users, setUsers] = useState(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function load(q = query) {
    const result = await api(`/api/admin/users?q=${encodeURIComponent(q)}`)
    if (result.ok) { setUsers(result.data.users); setMessage('') } else setMessage(result.data.error || 'Не вдалося завантажити')
  }
  useEffect(() => {
    let alive = true
    api('/api/admin/users?q=').then((result) => {
      if (!alive) return
      if (result.ok) setUsers(result.data.users)
      else setMessage(result.data.error || 'Не вдалося завантажити')
    })
    return () => { alive = false }
  }, [])

  function replace(updated) { setUsers((list) => list.map((u) => (u.id === updated.id ? updated : u))) }

  async function grant(user, kind) {
    if (busy) return
    setBusy(true)
    const result = await api(`/api/admin/users/${user.id}/grant`, { method: 'POST', body: { kind } })
    setBusy(false)
    if (result.ok) { replace(result.data.user); setMessage(`Доступ «${kindName[kind]}» видано: ${user.email}`) } else setMessage(result.data.error || 'Помилка')
  }
  async function revoke(user, sub) {
    if (busy || !window.confirm(`Відкликати доступ «${kindName[sub.kind]}» у ${user.email}?`)) return
    setBusy(true)
    const result = await api(`/api/admin/subscriptions/${sub.id}/revoke`, { method: 'POST', body: {} })
    setBusy(false)
    if (result.ok) { replace(result.data.user); setMessage(`Доступ відкликано: ${user.email}`) } else setMessage(result.data.error || 'Помилка')
  }

  return (
    <main className="cabinet admin">
      <span className="eyebrow">Адміністратор</span>
      <h1>Доступ користувачів</h1>
      <p className="page-intro">Знайдіть акаунт за поштою й видайте доступ після оплати. «День» починається з першого запуску гри.</p>
      <form className="admin-search" onSubmit={(event) => { event.preventDefault(); load() }}>
        <input aria-label="Пошук за поштою" placeholder="Пошта користувача" value={query} onChange={(event) => setQuery(event.target.value)} />
        <button className="small-button" type="submit">Знайти</button>
      </form>
      {message && <p className="form-message" role="status">{message}</p>}
      {users === null ? <p className="empty">Завантаження…</p> : users.length === 0 ? <p className="empty">Нікого не знайдено.</p> : (
        <ul className="admin-list">
          {users.map((user) => (
            <li key={user.id} className="admin-user">
              <div>
                <strong>{user.email}</strong>{user.name ? <span> · {user.name}</span> : null}
                {!user.emailVerified && <span className="admin-flag"> · пошта не підтверджена</span>}
                <p className={user.access.active ? 'admin-ok' : 'admin-none'}>{accessText(user)}</p>
                {user.subscriptions.length > 0 && <ul className="admin-subs">
                  {user.subscriptions.map((sub) => (
                    <li key={sub.id}>
                      {kindName[sub.kind]}: {sub.status === 'PENDING' ? 'очікує першого запуску' : `${fmt(sub.startsAt)} → ${fmt(sub.endsAt)}`}
                      {' '}<button className="text-button" type="button" onClick={() => revoke(user, sub)}>Відкликати</button>
                    </li>
                  ))}
                </ul>}
              </div>
              <div className="admin-actions">
                {kinds.map(([kind, label]) => (
                  <button key={kind} className="small-button" type="button" disabled={busy} onClick={() => grant(user, kind)}>+ {label}</button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
