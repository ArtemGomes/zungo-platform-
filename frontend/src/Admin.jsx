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

function Stat({ label, value, hint }) {
  return <div className="stat"><strong>{value}</strong><span>{label}</span>{hint && <small>{hint}</small>}</div>
}

function Bars({ data, field, title }) {
  const max = Math.max(1, ...data.map((d) => d[field]))
  const total = data.reduce((sum, d) => sum + d[field], 0)
  return (
    <div className="bars-block">
      <h3>{title} <small>· {total} за період</small></h3>
      <div className="bars" role="img" aria-label={title}>
        {data.map((d) => <span key={d.date} className="bar" title={`${d.date}: ${d[field]}`} style={{ height: `${Math.max(2, (d[field] / max) * 100)}%`, opacity: d[field] ? 1 : 0.25 }} />)}
      </div>
    </div>
  )
}

function StatsPanel() {
  const [stats, setStats] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    api('/api/admin/stats').then((result) => {
      if (!alive) return
      if (result.ok) setStats(result.data)
      else setError(result.data.error || 'Не вдалося завантажити')
    })
    return () => { alive = false }
  }, [])
  if (error) return <p className="form-message" role="status">{error}</p>
  if (!stats) return <p className="empty">Завантаження…</p>
  const { totals, funnel, games, daily } = stats
  const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—')
  return (
    <>
      <p className="page-intro">Дані за останні {stats.days} днів. Без трекерів і cookie: лише те, що є в базі.</p>
      <div className="stat-grid">
        <Stat label="Усього акаунтів" value={totals.users} hint={`${totals.verified} з підтвердженою поштою`} />
        <Stat label="Зараз є доступ" value={totals.activeAccess} />
        <Stat label="Запусків гри" value={games.launchesFull + games.launchesDemo} hint={`${games.launchesDemo} демо`} />
        <Stat label="Завершених ігор" value={games.races} hint={games.races ? `у середньому ${games.avgPlayers} гравців` : ''} />
      </div>
      <h2 className="admin-sub">Воронка за період</h2>
      <ol className="funnel">
        <li><strong>{funnel.signups}</strong> зареєструвалось</li>
        <li><strong>{funnel.verified}</strong> підтвердили пошту <small>{pct(funnel.verified, funnel.signups)}</small></li>
        <li><strong>{funnel.demos}</strong> спробували демо <small>{pct(funnel.demos, funnel.verified)} від підтверджених</small></li>
        <li><strong>{funnel.grants}</strong> отримали доступ (видано вручну)</li>
        <li><strong>{funnel.hosts}</strong> різних ведучих запускали гру</li>
      </ol>
      <Bars data={daily} field="signups" title="Реєстрації по днях" />
      <Bars data={daily} field="launches" title="Запуски гри по днях" />
      <Bars data={daily} field="races" title="Завершені ігри по днях" />
    </>
  )
}

function SiteThemePanel() {
  const [theme, setTheme] = useState(null)
  const [message, setMessage] = useState('')
  useEffect(() => { api('/api/admin/site-theme').then((r) => { if (r.ok) setTheme(r.data.theme); else setMessage(r.data.error || 'Не вдалося завантажити') }) }, [])
  async function choose(next) {
    const r = await api('/api/admin/site-theme', { method: 'POST', body: { theme: next } })
    if (r.ok) {
      setTheme(next); setMessage('Збережено: відвідувачі побачать нову тему після оновлення сторінки.')
      document.documentElement.setAttribute('data-site-theme', next)
      try { localStorage.setItem('funhost-site-theme', next) } catch { /* ignore */ }
    } else setMessage(r.data.error || 'Не вдалося зберегти')
  }
  const options = [['default', 'Звичайна', 'Фірмове фіолетове оформлення FunHost.'], ['newyear', 'Новорічна 🎄', 'Шапочка Діда Мороза на логотипі, гірлянда в шапці, легкий сніг.']]
  return (
    <>
      <h1>Тема сайту</h1>
      <p className="page-intro">Змінює оформлення всього сайту для всіх відвідувачів. Перемикається будь-коли, нічого не втрачається.</p>
      <div className="theme-picker">
        {options.map(([id, name, text]) => (
          <button key={id} type="button" className={`theme-card site-theme-${id}`} aria-pressed={theme === id} onClick={() => choose(id)}><strong>{name}</strong><span>{text}</span></button>
        ))}
      </div>
      {message && <p className="form-message" role="status">{message}</p>}
    </>
  )
}

export function AdminPage() {
  const [tab, setTab] = useState('access')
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
      <div className="filters admin-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'access'} aria-pressed={tab === 'access'} onClick={() => setTab('access')}>Доступ</button>
        <button type="button" role="tab" aria-selected={tab === 'stats'} aria-pressed={tab === 'stats'} onClick={() => setTab('stats')}>Статистика</button>
        <button type="button" role="tab" aria-selected={tab === 'theme'} aria-pressed={tab === 'theme'} onClick={() => setTab('theme')}>Тема сайту</button>
      </div>
      {tab === 'theme' ? <SiteThemePanel /> : tab === 'stats' ? <><h1>Статистика</h1><StatsPanel /></> : <>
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
      </>}
    </main>
  )
}
