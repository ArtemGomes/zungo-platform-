import { useEffect, useState } from 'react'
import './App.css'
import { api } from './api'
import { AccountPage, ResetPasswordPage, VerifyEmailPage } from './Account'
import { LegalPage, ContactButtons } from './Legal'
import { AdminPage } from './Admin'

const allGames = 'Усі ігри'

// Ціни в гривнях. Якщо міняєте, оновіть також priceUah у backend/src/lib/access.js (PLANS).
const plans = [
  { name: 'День', price: '249 ₴', description: '24 години доступу з моменту першого запуску гри. Підходить для одного свята.' },
  { name: 'Місяць', price: '749 ₴', description: 'Необмежені запуски ігор протягом місяця. Для ведучих, які проводять події регулярно.' },
  { name: 'Рік', price: '4 990 ₴', description: 'Усі ігри протягом року. Найвигідніше, якщо ви працюєте з подіями постійно.' },
]

function Pricing() {
  return (
    <main className="cabinet">
      <span className="eyebrow">FunHost</span>
      <h1>Тарифи</h1>
      <p className="page-intro">Оберіть формат доступу для своєї події.</p>
      <div className="plan-grid">
        {plans.map((plan) => (
          <article className="plan-card" key={plan.name}>
            <h2>{plan.name}</h2>
            <p className="plan-price">{plan.price}</p>
            <p>{plan.description}</p>
          </article>
        ))}
      </div>
      <section className="plan-how">
        <h2>Як отримати доступ</h2>
        <ol>
          <li>Зареєструйтеся та підтвердьте пошту.</li>
          <li>Напишіть нам на пошту або в Telegram, вкажіть пошту акаунта й обраний тариф.</li>
          <li>Ми надішлемо реквізити для оплати та після оплати відкриємо доступ.</li>
        </ol>
        <ContactButtons subject="Доступ до FunHost" />
        <p className="plan-note">Повернення коштів і право відмови описані в <a href="#terms">«Умовах»</a>.</p>
      </section>
    </main>
  )
}

function GameArt({ game, large = false }) {
  return (
    <div className={`game-art ${game.color} ${large ? 'large-art' : ''}`} aria-hidden="true">
      <span className="art-orbit orbit-one" />
      <span className="art-orbit orbit-two" />
      <span className="art-spark spark-one">✦</span>
      <span className="art-spark spark-two">✧</span>
      <span className="art-tile back-tile" />
      <span className="art-tile front-tile">{game.symbol}</span>
    </div>
  )
}

function readLocal(key, fallback) {
  try {
    const value = localStorage.getItem(key)
    return value ? JSON.parse(value) : fallback
  } catch {
    return fallback
  }
}

function Cabinet({ name, email, access, onNameChange, games, favorites, onSelect, onToggleFavorite }) {
  const [draft, setDraft] = useState(name)
  const [editing, setEditing] = useState(false)
  const [section, setSection] = useState('games')
  const sections = [
    ['games', 'Мої ігри'],
    ['subscriptions', 'Підписки'],
    ['purchases', 'Покупки'],
    ['history', 'Історія'],
    ['devices', 'Пристрої'],
    ['profile', 'Профіль'],
  ]
  const favoriteGames = games.filter((game) => favorites.includes(game.id))

  async function saveName(event) {
    event.preventDefault()
    if (!draft.trim()) return
    if (await onNameChange(draft.trim())) setEditing(false)
  }

  return (
    <main id="cabinet" className="cabinet">
      <div className="cabinet-heading">
        <span className="eyebrow">Ваш простір</span>
        <h1>Особистий кабінет</h1>
        <p>Профіль, обрані ігри та історія ваших сесій.</p>
      </div>
      <div className="cabinet-tabs" aria-label="Розділи кабінету">
        {sections.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={section === id} onClick={() => setSection(id)}>{label}</button>
        ))}
      </div>
      {section === 'profile' && <section className="profile-panel" aria-labelledby="profile-title">
        <div className="avatar" aria-hidden="true">{name.slice(0, 1).toLocaleUpperCase('uk')}</div>
        <div className="profile-info">
          <span className="category" id="profile-title">Профіль</span>
          {editing ? (
            <form className="name-form" onSubmit={saveName}>
              <input aria-label="Ім’я профілю" value={draft} maxLength={40} onChange={(event) => setDraft(event.target.value)} autoFocus required />
              <button className="small-button" type="submit">Зберегти</button>
              <button className="small-button" type="button" onClick={() => { setDraft(name); setEditing(false) }}>Скасувати</button>
            </form>
          ) : <h2>{name}</h2>}
          <p>{email}</p>
        </div>
        {!editing && <button className="small-button" type="button" onClick={() => setEditing(true)}>Змінити ім’я</button>}
      </section>}
      {section === 'games' && <section className="cabinet-section" aria-labelledby="favorites-title">
        <span className="eyebrow">Доступ</span>
        <h2>Мої ігри</h2>
        <div className="empty-panel">
          <strong>Немає ігор із придбаним доступом</strong>
          <p>Після підключення акаунта тут з’являться ваші доступні ігри.</p>
        </div>
        <div className="section-heading">
          <div><span className="eyebrow">Колекція</span><h2 id="favorites-title">Обрані ігри</h2></div>
          <a className="small-button" href="#catalog">До каталогу →</a>
        </div>
        {favoriteGames.length ? (
          <div className="game-grid">
            {favoriteGames.map((game) => (
              <article className="game-card" key={game.id}>
                <GameArt game={game} />
                <div className="card-body">
                  <span className="category">{game.category}</span>
                  <h3>{game.name}</h3>
                  <button className="details-button" type="button" onClick={() => onSelect(game)}>Деталі →</button>
                  <button className="remove-button" type="button" onClick={() => onToggleFavorite(game.id)}>Прибрати з обраного</button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-panel">
            <strong>Поки немає обраних ігор</strong>
            <p>Відкрийте деталі гри в каталозі та додайте її до обраного.</p>
          </div>
        )}
      </section>}
      {section === 'subscriptions' && <section className="cabinet-section" aria-labelledby="subscriptions-title">
        <span className="eyebrow">Доступ</span>
        <h2 id="subscriptions-title">Підписки</h2>
        {access?.active ? (
          <div className="empty-panel">
            <strong>Доступ до запуску ігор активний</strong>
            <p>Діє до {new Date(access.until).toLocaleString('uk-UA', { dateStyle: 'long', timeStyle: 'short' })}.</p>
          </div>
        ) : access?.pendingDayPasses ? (
          <div className="empty-panel">
            <strong>У вас є доступ «День»: {access.pendingDayPasses}</strong>
            <p>Відлік 24 годин почнеться, коли ви вперше запустите гру.</p>
          </div>
        ) : (
          <div className="empty-panel">
            <strong>Активного доступу поки немає</strong>
            <p>Щоб запускати ігри, напишіть нам на <a href="mailto:support@funhost.app">support@funhost.app</a>.</p>
            <a className="small-button panel-link" href="#pricing">Переглянути тарифи →</a>
          </div>
        )}
      </section>}
      {section === 'purchases' && <section className="cabinet-section" aria-labelledby="purchases-title">
        <span className="eyebrow">Оплата</span>
        <h2 id="purchases-title">Покупки</h2>
        <div className="empty-panel">
          <strong>Покупок поки немає</strong>
          <p>Історія покупок з’явиться після підключення оплати.</p>
          <a className="small-button panel-link" href="#pricing">Переглянути тарифи →</a>
        </div>
      </section>}
      {section === 'devices' && <section className="cabinet-section" aria-labelledby="devices-title">
        <span className="eyebrow">Налаштування</span>
        <h2 id="devices-title">Мої пристрої</h2>
        <div className="empty-panel">
          <p>Керування пристроями буде доступне після підключення акаунта.</p>
        </div>
      </section>}
      {section === 'history' && <section className="cabinet-section" aria-labelledby="history-title">
        <span className="eyebrow">Активність</span>
        <h2 id="history-title">Історія сесій</h2>
        <div className="empty-panel">
          <strong>Сесій поки немає</strong>
          <p>Тут з’явиться історія після запуску ігрових сесій.</p>
        </div>
      </section>}
    </main>
  )
}

function App() {
  const [games, setGames] = useState([])
  const [catalogStatus, setCatalogStatus] = useState('loading')
  const [catalogAttempt, setCatalogAttempt] = useState(0)
  const [category, setCategory] = useState(allGames)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(null)
  const [hash, setHash] = useState(() => window.location.hash)
  const [user, setUser] = useState(null)
  const [authStatus, setAuthStatus] = useState('loading')
  const [favorites, setFavorites] = useState(() => {
    const stored = readLocal('funhost-favorites', readLocal('zungo-favorites', []))
    return Array.isArray(stored) ? stored : []
  })
  useEffect(() => {
    const controller = new AbortController()
    const apiBase = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')
    fetch(`${apiBase}/api/games`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('Catalog unavailable')
        return response.json()
      })
      .then((data) => {
        if (!Array.isArray(data.games)) throw new Error('Invalid catalog')
        setGames(data.games)
        setCatalogStatus('ready')
      })
      .catch((error) => {
        if (error.name !== 'AbortError') setCatalogStatus('error')
      })
    return () => controller.abort()
  }, [catalogAttempt])

  function retryCatalog() {
    setCatalogStatus('loading')
    setCatalogAttempt((attempt) => attempt + 1)
  }

  useEffect(() => {
    api('/api/auth/me').then((result) => {
      setUser(result.ok ? result.data.user : null)
      setAuthStatus('ready')
    })
  }, [])

  const hashPath = hash.slice(1).split('?')[0]
  const hashToken = new URLSearchParams(hash.split('?')[1] || '').get('token') || ''

  const categories = [allGames, ...new Set(games.map((game) => game.category))]
  const inCabinet = hashPath === 'cabinet'
  const inCatalog = hashPath === 'catalog'
  const inPricing = hashPath === 'pricing'
  const inAccount = hashPath === 'account'
  const inVerify = hashPath === 'verify-email'
  const inReset = hashPath === 'reset-password'
  const inAdmin = hashPath === 'admin'
  const inInfo = hashPath === 'support' || hashPath === 'terms' || hashPath === 'privacy'

  useEffect(() => {
    const onHashChange = () => {
      setHash(window.location.hash)
      setSelected(null)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    if (hashPath) document.getElementById(hashPath)?.scrollIntoView()
    else window.scrollTo(0, 0)
  }, [hashPath])

  async function saveName(value) {
    const result = await api('/api/auth/me', { method: 'PATCH', body: { name: value } })
    if (result.ok) setUser(result.data.user)
    return result.ok
  }

  function handleAuth(nextUser) {
    setUser(nextUser)
    window.location.hash = '#cabinet'
  }

  async function logout() {
    await api('/api/auth/logout', { method: 'POST' })
    setUser(null)
    window.location.hash = '#top'
  }

  function toggleFavorite(id) {
    const next = favorites.includes(id) ? favorites.filter((item) => item !== id) : [...favorites, id]
    setFavorites(next)
    try { localStorage.setItem('funhost-favorites', JSON.stringify(next)) } catch { /* Storage may be unavailable. */ }
  }

  useEffect(() => {
    if (!selected) return
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setSelected(null)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [selected])

  const visibleGames = games.filter((game) =>
    (category === allGames || game.category === category) &&
    game.name.toLocaleLowerCase('uk').includes(query.trim().toLocaleLowerCase('uk'))
  )

  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <a className="brand" href="#top" aria-label="FunHost, на початок">
            <span className="brand-mark">F</span> FunHost
          </a>
          <nav aria-label="Основна навігація">
            <a href="#catalog" aria-current={inCatalog ? 'page' : undefined}>Ігри</a>
            <a href="#how-it-works">Як це працює</a>
            <a href="#pricing" aria-current={inPricing ? 'page' : undefined}>Ціни</a>
            {user ? <>
              {user.isAdmin && <a href="#admin" aria-current={inAdmin ? 'page' : undefined}>Адмін</a>}
              <a className="cabinet-link" href="#cabinet" aria-current={inCabinet ? 'page' : undefined}>Кабінет</a>
              <button className="nav-button" type="button" onClick={logout}>Вийти</button>
            </> : <a href="#account" aria-current={inAccount ? 'page' : undefined}>Увійти</a>}
          </nav>
        </div>
      </header>
      {inCabinet ? (
        authStatus === 'loading' ? <main className="cabinet"><p className="empty" role="status">Завантаження…</p></main>
          : user ? <Cabinet name={user.name || 'Гравець'} email={user.email} access={user.access} onNameChange={saveName} games={games} favorites={favorites} onSelect={setSelected} onToggleFavorite={toggleFavorite} />
            : <AccountPage notice="Увійдіть, щоб відкрити особистий кабінет." onAuth={handleAuth} />
      ) : inVerify ? <VerifyEmailPage key={hashToken} token={hashToken} /> : inReset ? <ResetPasswordPage key={hashToken} token={hashToken} /> : inPricing ? <Pricing /> : inAdmin ? (
        user?.isAdmin ? <AdminPage /> : <main className="cabinet"><p className="page-intro">Ця сторінка доступна лише адміністраторам.</p></main>
      ) : inInfo ? (
        <LegalPage key={hashPath} kind={hashPath} />
      ) : inAccount ? (
        user ? <main className="cabinet"><p className="page-intro">Ви вже увійшли як {user.email}. <a className="text-button" href="#cabinet">Перейти до кабінету →</a></p></main>
          : <AccountPage onAuth={handleAuth} />
      ) : <main id="top">
        {!inCatalog && <section className="hero-section">
          <div className="hero-copy">
            <span className="eyebrow"><span className="dot" /> Ігрова платформа</span>
            <h1>Ігри для твоїх <span>подій.</span></h1>
            <p>Обирай гру, отримуй доступ і запускай її для гостей.</p>
            <a className="primary-button" href="#catalog">Переглянути ігри <span aria-hidden="true">↗</span></a>
          </div>
          {games[0] && <div className="hero-art"><GameArt game={games[0]} large /></div>}
        </section>}
        <section id="catalog" className="catalog">
          <div className="section-heading">
            <div><span className="eyebrow">Колекція</span><h2>Каталог ігор</h2></div>
            <label className="search">
              <span aria-hidden="true">⌕</span>
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Пошук гри" aria-label="Пошук гри" />
            </label>
          </div>
          {inCatalog && <div className="filters" aria-label="Категорії ігор">
            {categories.map((item) => <button key={item} type="button" aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</button>)}
          </div>}
          {catalogStatus === 'loading' && <p className="empty" role="status">Завантажуємо каталог…</p>}
          {catalogStatus === 'error' && <div className="empty-panel" role="status">
            <strong>Не вдалося завантажити каталог</strong>
            <button className="small-button" type="button" onClick={retryCatalog}>Спробувати ще раз</button>
          </div>}
          <div className="game-grid">
            {visibleGames.map((game) => (
              <article className="game-card" key={game.id}>
                <GameArt game={game} />
                <div className="card-body">
                  <span className="category">{game.category}</span>
                  <h3>{game.name}</h3>
                  <p className="game-meta">Доступна</p>
                  <button className="details-button" type="button" onClick={() => setSelected(game)}>Деталі <span aria-hidden="true">→</span></button>
                </div>
              </article>
            ))}
          </div>
          {catalogStatus === 'ready' && visibleGames.length === 0 && <p className="empty">Ігор за цим запитом не знайдено.</p>}
        </section>
        {!inCatalog && <section id="how-it-works" className="how-section">
          <span className="eyebrow">Початок</span>
          <h2>Як це працює</h2>
          <p>Перегляньте каталог, оберіть гру та ознайомтеся з її описом. Запуск ігрових сесій з’явиться пізніше.</p>
        </section>}
      </main>}
      <footer><span>© FunHost</span><a href="#support">Підтримка</a><a href="#terms">Умови</a><a href="#privacy">Конфіденційність</a></footer>
      {selected && (
        <div className="modal-backdrop" onClick={() => setSelected(null)}>
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="dialog-title" onClick={(event) => event.stopPropagation()}>
            <button className="close" type="button" autoFocus onClick={() => setSelected(null)} aria-label="Закрити">×</button>
            <GameArt game={selected} />
            <div className="modal-body">
              <span className="category">{selected.category}</span>
              <h2 id="dialog-title">{selected.name}</h2>
              <p>{selected.description}</p>
              <p className="game-meta">Доступна</p>
              <div className="modal-actions">
                {user
                  ? <a className="primary-button" href={`/games/${selected.id}/host.html`}>Запустити гру</a>
                  : <a className="primary-button" href="#account">Увійти, щоб запустити</a>}
                <button className="small-button" type="button" onClick={() => toggleFavorite(selected.id)}>
                  {favorites.includes(selected.id) ? 'Прибрати з обраного' : 'Додати до обраного'}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </>
  )
}

export default App
