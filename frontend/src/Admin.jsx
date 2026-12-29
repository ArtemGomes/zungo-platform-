import { useEffect, useState } from 'react'
import { api } from './api'
import { ChannelPanel } from './Channel'
import { PartnersPanel } from './Referrals'
import { PromosPanel } from './Promo'
import { NewsPanel } from './News'
import { GamesPanel } from './Games'
import { FinancePanel } from './Finance'
import './Channel.css'

const kinds = [['DAY', 'День'], ['WEEK', 'Тиждень'], ['MONTH', 'Місяць']]
// «Рік» більше не продаємо, але назва потрібна для вже виданих доступів.
const kindName = { DAY: 'День', WEEK: 'Тиждень', MONTH: 'Місяць', YEAR: 'Рік' }
const fmt = (value) => (value ? new Date(value).toLocaleString('uk-UA', { dateStyle: 'medium', timeStyle: 'short' }) : '—')

function accessText(user) {
  const a = user.access
  if (a.active) return `Активний до ${fmt(a.until)}`
  if (a.pendingDayPasses) return `Є невикористаних «день»: ${a.pendingDayPasses} (старт при першому запуску)`
  return 'Немає доступу'
}

const loginsWord = (n) => ({ one: 'активний вхід', few: 'активні входи' })[new Intl.PluralRules('uk').select(n)] || 'активних входів'

// Активні входи одного акаунта; завантажуються, коли адмін розкриває рядок.
function UserLogins({ userId, onCount }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    api(`/api/admin/users/${userId}/logins`).then((result) => {
      if (!alive) return
      if (result.ok) { setData(result.data); onCount(result.data.logins.length) }
      else setError(result.data.error || 'Не вдалося завантажити')
    })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])
  if (error) return <p className="form-message" role="status">{error}</p>
  if (!data) return <p className="admin-none">Завантаження…</p>
  return (
    <div className="admin-logins">
      {data.games.length > 0 && <p className="admin-ok">Зараз веде: {data.games.join(', ')}</p>}
      {data.logins.length === 0 ? <p className="admin-none">Зараз ніхто не увійшов.</p> : <ul className="admin-subs">
        {data.logins.map((l) => <li key={l.id}><strong>{l.name}</strong> · на сайті востаннє {fmt(l.lastSeenAt)} · увійшли {fmt(l.since)}</li>)}
      </ul>}
    </div>
  )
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
        <li><strong>{funnel.grants}</strong> отримали доступ (вручну, оплатою на сайті або за промокодом)</li>
        <li><strong>{funnel.hosts}</strong> різних ведучих запускали гру</li>
      </ol>
      <Bars data={daily} field="signups" title="Реєстрації по днях" />
      <Bars data={daily} field="launches" title="Запуски гри по днях" />
      <Bars data={daily} field="races" title="Завершені ігри по днях" />
    </>
  )
}


const GAME_TITLES = { 'loud-races': 'Гучні перегони', 'evening-quiz': 'Вікторина вечора', 'greetings-wall': 'Стіна вітань', ceremony: 'Церемонія нагородження', 'catch-moment': 'Лови мить', 'photo-tree': 'Ялинка гостей', 'who-among-us': 'Хто серед нас', 'yalynkobud': 'Ялинкобуд', 'random-number': 'Генератор чисел' }
const mb = (b) => `${Math.round(b / 1048576)} МБ`
const upText = (sec) => { const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60); return d ? `${d} д ${h} год` : h ? `${h} год ${m} хв` : `${m} хв` }
const level = (v, warn, bad) => (v == null ? '' : v >= bad ? 'bad' : v >= warn ? 'warn' : 'ok')

function Spark({ data, field, title, color = '#a67aff', fixedMax }) {
  const pts = data.map((d) => d[field]).filter((v) => v != null)
  if (pts.length < 2) return <div className="mon-spark"><h4>{title}</h4><p className="empty">Збираємо дані…</p></div>
  const max = fixedMax || Math.max(1, ...pts), W = 300, H = 60
  const line = data.map((d, i) => (d[field] == null ? null : `${(i / (data.length - 1)) * W},${H - Math.min(1, d[field] / max) * (H - 4) - 2}`)).filter(Boolean).join(' ')
  const last = pts[pts.length - 1]
  return (
    <div className="mon-spark">
      <h4>{title} <small>зараз {Math.round(last * 10) / 10} · пік {Math.round(Math.max(...pts) * 10) / 10}</small></h4>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={title}><polyline points={line} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg>
    </div>
  )
}

function MonitorPanel() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true, timer = null
    async function load() {
      if (document.hidden) return
      const r = await api('/api/admin/monitor')
      if (!alive) return
      if (r.ok) { setData(r.data); setError('') } else setError(r.data.error || 'Не вдалося завантажити')
    }
    load(); timer = setInterval(load, 5000)
    return () => { alive = false; clearInterval(timer) }
  }, [])
  if (error && !data) return <p className="form-message" role="status">{error}</p>
  if (!data) return <p className="empty">Завантаження…</p>
  const { current: c, limits: lim, games, alerts, history } = data
  const memPct = Math.round((c.mem / lim.memBytes) * 100)
  const tile = (label, value, hint, lv) => <div className={`stat mon-tile ${lv || ''}`}><strong>{value}</strong><span>{label}</span>{hint && <small>{hint}</small>}</div>
  return (
    <>
      <p className="page-intro">Оновлюється кожні 5 секунд, поки відкрита ця вкладка. Історія лише за останню годину й обнуляється, коли сайт перезапускається (наприклад, після оновлення).</p>
      {error && <p className="form-message" role="status">{error}. Показано останні отримані дані.</p>}
      {alerts.length === 0
        ? <p className="mon-alert ok">✓ Усе гаразд: запас є, затримок немає.</p>
        : alerts.map((a) => <p key={a.text} className={`mon-alert ${a.level}`}>{a.level === 'bad' ? '⛔' : '⚠'} {a.text}</p>)}
      <h2 className="admin-sub">Люди</h2>
      <div className="stat-grid">
        {tile('Гравців у іграх зараз', games.total.players, `ведучих: ${games.total.hosts}, кімнат: ${games.total.rooms}`)}
        {tile('Відвідувачів сайту за 5 хв', c.visitors, 'приблизно, без cookie й трекерів')}
        {tile('Запитів до сайту за секунду', c.rps, c.err ? `помилок 5xx: ${c.err}` : 'помилок немає')}
        {tile('Працює без перезапуску', upText(data.uptimeSec), `Node ${data.node}`)}
      </div>
      <h2 className="admin-sub">Навантаження і запас</h2>
      <div className="stat-grid">
        {tile('Процесор', `${Math.round(c.cpu)}%`, `зайнято ${c.cores} з ${lim.cores} ядер`, level(c.cpu, 70, 90))}
        {tile('Пам’ять', `${memPct}%`, `${mb(c.mem)} з ${mb(lim.memBytes)}${lim.memLimited ? '' : ' (ліміт тарифу не видно: показано пам’ять машини)'}`, level(memPct, 80, 92))}
        {tile('Лаг сервера', `${Math.round(c.lagP99)} мс`, `у середньому ${c.lagMean} мс, найгірший ${Math.round(c.lagMax)} мс`, level(c.lagP99, 100, 250))}
        {tile('Відповідь сайту', `${c.respAvg} мс`, `найповільніший запит ${c.respMax} мс`, level(c.respAvg, 500, 1500))}
        {tile('База даних', data.dbOk === false ? 'немає зв’язку' : c.db == null ? '…' : `${Math.round(c.db)} мс`, 'час контрольного запиту', data.dbOk === false ? 'bad' : level(c.db, 300, 1000))}
        {tile('Вебсокет-з’єднань', games.total.sockets, 'відкриті ігрові підключення')}
      </div>
      <h2 className="admin-sub">Ігри зараз</h2>
      <table className="mon-table">
        <thead><tr><th>Гра</th><th>Кімнат</th><th>Ведучих онлайн</th><th>Гравців онлайн</th></tr></thead>
        <tbody>{Object.entries(GAME_TITLES).map(([id, name]) => { const g = games.byGame[id] || { rooms: 0, hosts: 0, players: 0 }; return <tr key={id}><td>{name}</td><td>{g.rooms}</td><td>{g.hosts}</td><td>{g.players}</td></tr> })}</tbody>
      </table>
      <h2 className="admin-sub">Остання година</h2>
      <div className="mon-sparks">
        <Spark data={history} field="players" title="Гравці" color="#58d9bc" />
        <Spark data={history} field="cpu" title="Процесор, %" fixedMax={100} />
        <Spark data={history.map((h) => ({ ...h, memMb: Math.round(h.mem / 1048576) }))} field="memMb" title="Пам’ять, МБ" color="#ffad66" fixedMax={Math.round(lim.memBytes / 1048576)} />
        <Spark data={history} field="lagP99" title="Лаг, мс" color="#ff6b7f" />
        <Spark data={history} field="rps" title="Запити за секунду" color="#73b7ff" />
        <Spark data={history} field="db" title="База, мс" color="#d69cff" />
      </div>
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
  const options = [['default', 'Звичайна', 'Фірмове фіолетове оформлення Event Space.'], ['newyear', 'Новорічна 🎄', 'Шапочка Діда Мороза на логотипі, гірлянда в шапці, легкий сніг.']]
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
  const [opened, setOpened] = useState(null) // акаунт, у якого розкрито активні входи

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

  function replace(updated) { setUsers((list) => list.map((u) => (u.id === updated.id ? { ...u, ...updated } : u))) }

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
        <button type="button" role="tab" aria-selected={tab === 'finance'} aria-pressed={tab === 'finance'} onClick={() => setTab('finance')}>Фінанси</button>
        <button type="button" role="tab" aria-selected={tab === 'games'} aria-pressed={tab === 'games'} onClick={() => setTab('games')}>Ігри</button>
        <button type="button" role="tab" aria-selected={tab === 'partners'} aria-pressed={tab === 'partners'} onClick={() => setTab('partners')}>Партнери</button>
        <button type="button" role="tab" aria-selected={tab === 'promos'} aria-pressed={tab === 'promos'} onClick={() => setTab('promos')}>Промокоди</button>
        <button type="button" role="tab" aria-selected={tab === 'news'} aria-pressed={tab === 'news'} onClick={() => setTab('news')}>Новини</button>
        <button type="button" role="tab" aria-selected={tab === 'server'} aria-pressed={tab === 'server'} onClick={() => setTab('server')}>Сервер</button>
        <button type="button" role="tab" aria-selected={tab === 'theme'} aria-pressed={tab === 'theme'} onClick={() => setTab('theme')}>Тема сайту</button>
        <button type="button" role="tab" aria-selected={tab === 'channel'} aria-pressed={tab === 'channel'} onClick={() => setTab('channel')}>Телеграм-канали</button>
      </div>
      {tab === 'channel' ? <ChannelPanel /> : tab === 'finance' ? <FinancePanel /> : tab === 'partners' ? <PartnersPanel /> : tab === 'promos' ? <PromosPanel /> : tab === 'news' ? <NewsPanel /> : tab === 'games' ? <GamesPanel titles={GAME_TITLES} /> : tab === 'server' ? <><h1>Сервер</h1><MonitorPanel /></> : tab === 'theme' ? <SiteThemePanel /> : tab === 'stats' ? <><h1>Статистика</h1><StatsPanel /></> : <>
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
                <button className="text-button admin-logins-toggle" type="button" aria-expanded={opened === user.id} onClick={() => setOpened(opened === user.id ? null : user.id)}>
                  {user.logins} {loginsWord(user.logins)} {opened === user.id ? '▴' : '▾'}
                </button>
                {opened === user.id && <UserLogins userId={user.id} onCount={(logins) => replace({ id: user.id, logins })} />}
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
