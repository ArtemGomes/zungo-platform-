import { useEffect, useState } from 'react'
import './App.css'

const allGames = 'Усі ігри'

const plans = [
  { name: 'Безкоштовний тест', description: 'Одноразовий обмежений доступ до гри.' },
  { name: 'Один запуск', description: 'Одна повноцінна ігрова сесія без обмеження часу.' },
  { name: 'Місячна підписка', description: 'Доступ до ігор за умовами тарифу протягом місяця.' },
  { name: 'Річна підписка', description: 'Доступ до ігор за умовами тарифу протягом року.' },
]

function Pricing() {
  return (
    <main className="cabinet">
      <span className="eyebrow">ZUNGO</span>
      <h1>Тарифи</h1>
      <p className="page-intro">Оберіть формат доступу для своєї події.</p>
      <div className="plan-grid">
        {plans.map((plan) => (
          <article className="plan-card" key={plan.name}>
            <h2>{plan.name}</h2>
            <p>{plan.description}</p>
            <span className="category">Умови оплати готуються</span>
          </article>
        ))}
      </div>
    </main>
  )
}

function AccountPreview() {
  const [mode, setMode] = useState('login')
  const [showRecovery, setShowRecovery] = useState(false)
  const register = mode === 'register'
  return (
    <main className="account-page">
      <section className="account-card">
        <span className="eyebrow">ZUNGO · Прототип</span>
        <h1>{showRecovery ? 'Відновлення доступу' : register ? 'Створити акаунт' : 'Вхід до ZUNGO'}</h1>
        <p className="page-intro">Попередній перегляд інтерфейсу. Введення даних поки недоступне.</p>
        {!showRecovery && <div className="account-tabs">
          <button type="button" aria-pressed={!register} onClick={() => setMode('login')}>Увійти</button>
          <button type="button" aria-pressed={register} onClick={() => setMode('register')}>Реєстрація</button>
        </div>}
        <div className="preview-fields">
          {register && !showRecovery && <label>Ім’я<input disabled placeholder="Ваше ім’я" /></label>}
          <label>Електронна пошта<input disabled placeholder="name@example.com" /></label>
          {!showRecovery && <label>Пароль<input disabled type="password" placeholder="Пароль" /></label>}
          <button className="primary-button" type="button" disabled>
            {showRecovery ? 'Надіслати лист' : register ? 'Створити акаунт' : 'Увійти'}
          </button>
        </div>
        {!register && !showRecovery && <button className="text-button" type="button" onClick={() => setShowRecovery(true)}>Забули пароль?</button>}
        {showRecovery && <button className="text-button" type="button" onClick={() => setShowRecovery(false)}>← Назад до входу</button>}
        <a className="small-button panel-link" href="#cabinet">Переглянути кабінет →</a>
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

function Cabinet({ name, onNameChange, games, favorites, onSelect, onToggleFavorite }) {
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

  function saveName(event) {
    event.preventDefault()
    if (!draft.trim()) return
    onNameChange(draft.trim())
    setEditing(false)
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
          <p>Локальний профіль у цьому браузері</p>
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
        <div className="empty-panel">
          <strong>Активних підписок поки немає</strong>
          <p>Перегляньте доступні формати підписки.</p>
          <a className="small-button panel-link" href="#pricing">Переглянути тарифи →</a>
        </div>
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
  const [name, setName] = useState(() => {
    const stored = readLocal('zungo-profile-name', 'Гравець')
    return typeof stored === 'string' && stored.trim() ? stored : 'Гравець'
  })
  const [favorites, setFavorites] = useState(() => {
    const stored = readLocal('zungo-favorites', [])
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

  const categories = [allGames, ...new Set(games.map((game) => game.category))]
  const inCabinet = hash === '#cabinet'
  const inCatalog = hash === '#catalog'
  const inPricing = hash === '#pricing'
  const inAccount = hash === '#account'
  const inInfo = hash === '#support' || hash === '#terms'

  useEffect(() => {
    const onHashChange = () => {
      setHash(window.location.hash)
      setSelected(null)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    const target = hash.slice(1)
    if (target) document.getElementById(target)?.scrollIntoView()
    else window.scrollTo(0, 0)
  }, [hash])

  function saveName(value) {
    setName(value)
    try { localStorage.setItem('zungo-profile-name', JSON.stringify(value)) } catch { /* Storage may be unavailable. */ }
  }

  function toggleFavorite(id) {
    const next = favorites.includes(id) ? favorites.filter((item) => item !== id) : [...favorites, id]
    setFavorites(next)
    try { localStorage.setItem('zungo-favorites', JSON.stringify(next)) } catch { /* Storage may be unavailable. */ }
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
          <a className="brand" href="#top" aria-label="ZUNGO, на початок">
            <span className="brand-mark">Z</span> ZUNGO
          </a>
          <nav aria-label="Основна навігація">
            <a href="#catalog" aria-current={inCatalog ? 'page' : undefined}>Ігри</a>
            <a href="#how-it-works">Як це працює</a>
            <a href="#pricing" aria-current={inPricing ? 'page' : undefined}>Ціни</a>
            <a href="#account" aria-current={inAccount ? 'page' : undefined}>Увійти</a>
            <a className="cabinet-link" href="#cabinet" aria-current={inCabinet ? 'page' : undefined}>Кабінет</a>
          </nav>
        </div>
      </header>
      {inCabinet ? <Cabinet name={name} onNameChange={saveName} games={games} favorites={favorites} onSelect={setSelected} onToggleFavorite={toggleFavorite} /> : inPricing ? <Pricing /> : inInfo ? (
        <main className="cabinet">
          <span className="eyebrow">ZUNGO</span>
          <h1>{hash === '#support' ? 'Підтримка' : 'Умови'}</h1>
          <p className="page-intro">{hash === '#support' ? 'Контакти підтримки з’являться пізніше.' : 'Умови користування будуть опубліковані пізніше.'}</p>
        </main>
      ) : inAccount ? (
        <AccountPreview />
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
      <footer><span>© ZUNGO</span><a href="#support">Підтримка</a><a href="#terms">Умови</a></footer>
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
              <button className="primary-button" type="button" onClick={() => toggleFavorite(selected.id)}>
                {favorites.includes(selected.id) ? 'Прибрати з обраного' : 'Додати до обраного'}
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  )
}

export default App
