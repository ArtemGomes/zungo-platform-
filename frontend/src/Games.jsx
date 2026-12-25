import { useEffect, useState } from 'react'
import { api } from './api'
import './Games.css'

const plural = (n, one, few, many) => ({ one, few })[new Intl.PluralRules('uk').select(n)] || many
const time = (v) => new Date(v).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })
const dayKey = (v) => new Date(v).toDateString()
const nowKey = () => new Date().toDateString()
function dayTitle(v) {
  const d = new Date(v), y = new Date(); y.setDate(y.getDate() - 1)
  const full = d.toLocaleDateString('uk-UA', { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) })
  return dayKey(v) === nowKey() ? `Сьогодні, ${full}` : dayKey(v) === y.toDateString() ? `Вчора, ${full}` : full[0].toUpperCase() + full.slice(1)
}
function lasted(sec) {
  if (sec < 60) return 'менше хвилини'
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60)
  return [h && `${h} год`, m && `${m} хв`].filter(Boolean).join(' ')
}
const seconds = (n) => (n < 60 ? `${n} с` : lasted(n)).replace(/ /g, '\u00a0')

// Одна коротка оцінка сервера. Поодинокий стрибок на 5 секунд у довгій грі не вважаємо проблемою.
function serverState(s) {
  if (!s) return null
  if (s.badSec >= 15) return { level: 'bad', text: `гальмував ${seconds(s.badSec + s.slowSec)}` }
  if (s.errors > 5 || s.badSec || s.slowSec >= 15) return { level: 'warn', text: s.badSec || s.slowSec ? `затримки ${seconds(s.badSec + s.slowSec)}` : `помилок: ${s.errors}` }
  return { level: 'ok', text: 'без збоїв' }
}

const Fact = ({ name, children }) => <div><dt>{name}</dt><dd>{children}</dd></div>

function Details({ g }) {
  if (!g.full) return <p className="gr-note">Цю гру провели до того, як сайт почав збирати звіти. Збереглося лише те, що показано вище.</p>
  const s = g.server, free = g.rounds === null
  const watched = g.guests - g.finished - g.leftMid
  return (
    <>
      {g.cut && <p className="gr-note">Сервер зупинився, не встигнувши закрити цю гру. Дані станом на останню хвилину.</p>}
      <dl className="gr-facts">
        <Fact name="Код кімнати">{g.room}</Fact>
        <Fact name="Найбільше гостей одночасно">{g.peak}</Fact>
        <Fact name="Зникали й повернулися">{g.returned}</Fact>
        {!g.live && watched > 0 && <Fact name="Увійшли, але не грали">{watched}</Fact>}
        {!free && <Fact name="Раундів дограно">{g.roundsDone} з {g.rounds}</Fact>}
        {!free && <Fact name="Перший раунд">{g.playedAt ? time(g.playedAt) : 'не починали'}</Fact>}
      </dl>
      {s ? <dl className="gr-facts">
        <Fact name="Найбільша затримка сервера">{Math.round(s.lagMax)} мс</Fact>
        <Fact name="Процесор">{Math.round(s.cpuAvg)}%, пік {Math.round(s.cpuMax)}%</Fact>
        <Fact name="Памʼять, пік">{Math.round(s.memMax)}%</Fact>
        <Fact name="База даних, найдовше">{s.dbMax == null ? 'не міряли' : `${Math.round(s.dbMax)} мс`}</Fact>
        <Fact name="Помилок на сайті">{s.errors}</Fact>
        <Fact name="Гравців у всіх іграх, пік">{s.players}</Fact>
        {s.moves > 0 && <Fact name="Сайт оновлювали під час гри">{s.moves} {plural(s.moves, 'раз', 'рази', 'разів')}</Fact>}
      </dl> : <p className="gr-note">Гра тривала кілька секунд, роботу сервера не встигли виміряти.</p>}
      {free && !g.live && <p className="gr-note">У цій грі немає раундів. «Дограли» означає, що гість був на звʼязку, коли ведучий її закрив, а «Вийшли» — що пішов раніше.</p>}
    </>
  )
}

function Row({ g, open, onToggle }) {
  const state = serverState(g.server)
  const none = <span className="gr-dim" title="Не записувалось">—</span>
  const host = g.host ? g.host.name || g.host.email : 'Без акаунта'
  return (
    <li className={`gr-row${g.guests === 0 && !g.live ? ' quiet' : ''}`}>
      <button type="button" className="gr-line" aria-expanded={open} onClick={onToggle}>
        <span className="gr-time"><b>{time(g.startedAt)}{g.live ? '' : g.endedAt ? `–${time(g.endedAt)}` : ''}</b>
          <small>{g.live ? <span className="gr-live">іде зараз</span> : g.endedAt ? lasted((new Date(g.endedAt) - new Date(g.startedAt)) / 1000) : 'кінець не записано'}</small></span>
        <span className="gr-game"><b>{g.name}</b><small>{host}{g.demo && ' · демо'}{g.host?.name && <i>{g.host.email}</i>}</small></span>
        <span className="gr-num"><b>{g.guests ?? none}</b><small>{g.live ? `зараз ${g.online}` : 'учасників'}</small></span>
        <span className="gr-num"><b>{g.live ? none : g.finished ?? none}</b><small>дограли</small></span>
        <span className={`gr-num${g.leftMid > 0 ? ' left' : ''}`}><b>{g.leftMid ?? none}</b><small>вийшли</small></span>
        <span className="gr-server">{state ? <span className={`gr-state ${state.level}`}>{state.text}</span> : none}<small>сервер</small></span>
      </button>
      {open && <div className="gr-details"><Details g={g} /></div>}
    </li>
  )
}

// Вкладка «Ігри» в адмінці: усі проведені ігри за датами.
export function GamesPanel({ titles }) {
  const [filter, setFilter] = useState({ q: '', game: '', guests: false })
  const [query, setQuery] = useState('')
  const [list, setList] = useState(null)
  const [more, setMore] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [opened, setOpened] = useState(null)

  const url = (before) => `/api/admin/games?${new URLSearchParams({ q: filter.q, game: filter.game, guests: filter.guests ? '1' : '', before: before || '' })}`
  useEffect(() => {
    let alive = true
    api(url()).then((r) => {
      if (!alive) return
      if (r.ok) { setList(r.data.games); setMore(r.data.more); setError('') } else setError(r.data.error || 'Не вдалося завантажити. Оновіть сторінку.')
    })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter])

  async function loadMore() {
    setBusy(true)
    const r = await api(url(list[list.length - 1].id))
    setBusy(false)
    if (r.ok) { setList([...list, ...r.data.games]); setMore(r.data.more); setError('') } else setError(r.data.error || 'Не вдалося завантажити. Спробуйте ще раз.')
  }

  const days = []
  for (const g of list || []) {
    const last = days[days.length - 1]
    if (last && last.key === dayKey(g.startedAt)) last.games.push(g); else days.push({ key: dayKey(g.startedAt), games: [g] })
  }
  const total = (d, i) => {
    if (more && i === days.length - 1) return '' // день ще не завантажено повністю
    const people = d.games.reduce((n, g) => n + (g.guests || 0), 0)
    const count = `${d.games.length} ${plural(d.games.length, 'гра', 'гри', 'ігор')}`
    return d.games.every((g) => g.guests == null) ? count : `${count}, ${people} ${plural(people, 'учасник', 'учасники', 'учасників')}`
  }
  const filtered = filter.q || filter.game || filter.guests

  return (
    <>
      <h1>Ігри</h1>
      <p className="page-intro">Кожна гра, яку відкривали на платформі: хто її вів, скільки людей було, скільки дограли й скільки вийшли посеред гри. Натисніть на рядок, щоб побачити подробиці та роботу сервера.</p>
      <form className="gr-filters" onSubmit={(e) => { e.preventDefault(); setFilter({ ...filter, q: query.trim() }) }}>
        <input type="search" aria-label="Ведучий: імʼя або пошта" placeholder="Ведучий: імʼя або пошта" value={query} onChange={(e) => { setQuery(e.target.value); if (!e.target.value) setFilter({ ...filter, q: '' }) }} />
        <select aria-label="Гра" value={filter.game} onChange={(e) => setFilter({ ...filter, game: e.target.value })}>
          <option value="">Усі ігри</option>
          {Object.entries(titles).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <button className="small-button" type="submit">Знайти</button>
        <label><input type="checkbox" checked={filter.guests} onChange={(e) => setFilter({ ...filter, guests: e.target.checked })} /> Лише ті, де були гості</label>
      </form>
      {error && <p className="form-message error" role="alert">{error}</p>}
      {list === null ? !error && <p className="empty">Завантаження…</p> : list.length === 0
        ? <p className="empty">{filtered ? 'За цими умовами ігор не знайдено.' : 'Тут зʼявиться перша гра, щойно ведучий її відкриє.'}</p>
        : days.map((d, i) => (
          <section key={d.key} className="gr-day">
            <h2>{dayTitle(d.games[0].startedAt)} <small>{total(d, i)}</small></h2>
            <ul>{d.games.map((g) => <Row key={g.id} g={g} open={opened === g.id} onToggle={() => setOpened(opened === g.id ? null : g.id)} />)}</ul>
          </section>
        ))}
      {more && <button className="small-button gr-more" type="button" disabled={busy} onClick={loadMore}>{busy ? 'Завантаження…' : 'Показати давніші'}</button>}
    </>
  )
}
