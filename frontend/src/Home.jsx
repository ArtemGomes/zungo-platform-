import { useState } from 'react'
import { JoinForm } from './Join'
import { GameArt } from './GameArt'
import { ContactButtons } from './Legal'
import { T, gameText } from './homeText'

const localize = (game, lang) => ({ ...game, ...(gameText[lang]?.[game.id] || {}) })
const fmtDate = (value, lang) => new Date(value).toLocaleString(lang === 'en' ? 'en-GB' : 'uk-UA', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

function StatusCard({ t, lang, user, authReady }) {
  const s = t.status
  let title, text, actions
  if (!authReady) {
    title = '…'; text = ''; actions = null
  } else if (!user) {
    [title, text] = s.guest
    actions = <a className="primary-button" href="#account">{t.btn.login}</a>
  } else {
    const a = user.access || {}
    const demo = a.demo || {}
    const goTariffs = <a className="small-button" href="#tariffs">{t.btn.tariffs}</a>
    if (user.emailVerified === false) {
      [title, text] = s.verify; actions = null
    } else if (a.active || user.isAdmin) {
      [title, text] = a.until ? s.active(fmtDate(a.until, lang)) : s.active('—')
      if (!a.until) text = ''
      actions = <a className="primary-button" href="#games">{t.btn.play}</a>
    } else if (a.pendingDayPasses > 0) {
      [title, text] = s.pending(a.pendingDayPasses)
      actions = <a className="primary-button" href="#games">{t.btn.play}</a>
    } else if (demo.active) {
      [title, text] = s.demoRunning(fmtDate(demo.until, lang))
      actions = <>{goTariffs}</>
    } else if (demo.available) {
      [title, text] = s.none
      actions = <><a className="primary-button" href="#games">{t.btn.demo}</a>{goTariffs}</>
    } else {
      [title, text] = s.noneUsed
      actions = <a className="primary-button" href="#tariffs">{t.btn.tariffs}</a>
    }
  }
  return (
    <aside className="status-card" aria-live="polite">
      <span className="eyebrow">{s.label}</span>
      <h2>{title}</h2>
      {text && <p>{text}</p>}
      {actions && <div className="status-actions">{actions}</div>}
    </aside>
  )
}

function GameCard({ game, t, user, onHow }) {
  const a = user?.access || {}
  const demo = a.demo || {}
  const hasAccess = a.active || a.pendingDayPasses > 0 || user?.isAdmin
  const href = `/games/${game.id}/host.html`
  let action
  if (!user) action = <a className="card-action primary" href="#account">{t.games.login}</a>
  else if (hasAccess) action = <a className="card-action primary" href={href}>{t.games.launch}</a>
  else if (demo.available || demo.active) action = <a className="card-action primary" href={href}>{t.games.demo}</a>
  else action = <a className="card-action primary" href="#tariffs">{t.games.access}</a>
  return (
    <article className="game-card">
      <GameArt game={game} />
      <div className="card-body">
        <span className="category">{game.category}</span>
        <h3>{game.name}</h3>
        <p className="game-meta">{game.description}</p>
        <div className="card-actions">
          <button className="card-action" type="button" onClick={() => onHow(game)}>{t.games.how}</button>
          {action}
        </div>
      </div>
    </article>
  )
}

function Faq({ t }) {
  return (
    <section id="faq" className="home-section">
      <span className="eyebrow">{t.faq.eyebrow}</span>
      <h2>{t.faq.title}</h2>
      <div className="faq-list">
        {t.faq.items.map(([q, a]) => (
          <details key={q} className="faq-item"><summary>{q}</summary><p>{a}</p></details>
        ))}
      </div>
    </section>
  )
}

export function Home({ lang, user, authReady, games, catalogStatus, onRetry, query, onQuery, favorites, onToggleFavorite }) {
  const t = T[lang]
  const [how, setHow] = useState(null)
  const list = games.map((g) => localize(g, lang))
  const shown = list.filter((g) => g.name.toLocaleLowerCase(lang).includes(query.trim().toLocaleLowerCase(lang)))
  const popular = list.length > 2 ? list.slice(0, 2) : []
  const steps = how ? (t.howto[({ 'loud-races': 'loud', 'evening-quiz': 'quiz' })[how.id] || 'generic']) : []
  const a = user?.access || {}
  const canPlay = a.active || a.pendingDayPasses > 0 || user?.isAdmin
  const firstName = user ? (user.name || user.email.split('@')[0]) : ''
  return (
    <main id="top">
      <section className="home-hero">
        <div className="hero-copy">
          <span className="eyebrow"><span className="dot" /> FunHost</span>
          <h1>{user ? t.hello(firstName) : <>{t.guestTitle.replace('.', '')}<span>.</span></>}</h1>
          <p>{t.lead}</p>
        </div>
        <StatusCard t={t} lang={lang} user={user} authReady={authReady} />
      </section>

      <section className="join-strip" aria-label={lang === 'uk' ? 'Приєднатися до гри' : 'Join a game'}>
        <strong>{lang === 'uk' ? 'Маєте код гри?' : 'Have a game code?'}</strong>
        <JoinForm lang={lang} compact />
      </section>

      <section id="games" className="home-section">
        <div className="section-heading">
          <div><span className="eyebrow">{t.games.eyebrow}</span><h2>{t.games.title}</h2></div>
          {list.length > 3 && <label className="search">
            <span aria-hidden="true">⌕</span>
            <input value={query} onChange={(e) => onQuery(e.target.value)} placeholder={t.games.search} aria-label={t.games.search} />
          </label>}
        </div>
        {user && !canPlay && a.demo?.available && <p className="demo-hint">{t.games.demoHint}</p>}
        {catalogStatus === 'loading' && <p className="empty" role="status">{t.games.loading}</p>}
        {catalogStatus === 'error' && <div className="empty-panel" role="status">
          <strong>{t.games.error}</strong>
          <button className="small-button" type="button" onClick={onRetry}>{t.games.retry}</button>
        </div>}
        {popular.length > 0 && <>
          <h3 className="sub-title">{t.games.popular}</h3>
          <div className="game-grid">{popular.map((g) => <GameCard key={g.id} game={g} t={t} user={user} onHow={setHow} />)}</div>
          <h3 className="sub-title">{t.games.all}</h3>
        </>}
        <div className="game-grid">{shown.map((g) => <GameCard key={g.id} game={g} t={t} user={user} onHow={setHow} />)}</div>
        {catalogStatus === 'ready' && shown.length === 0 && <p className="empty">{t.games.none}</p>}
      </section>

      <section id="tariffs" className="home-section">
        <span className="eyebrow">{t.tariffs.eyebrow}</span>
        <h2>{t.tariffs.title}</h2>
        <p className="page-intro">{t.tariffs.intro}</p>
        <div className="plan-grid">
          {t.tariffs.plans.map((p) => (
            <article className="plan-card" key={p.name}>
              <h3>{p.name}</h3>
              <p className="plan-price">{p.price}</p>
              <p>{p.text}</p>
            </article>
          ))}
        </div>
        <div className="plan-how">
          <h3>{t.tariffs.how}</h3>
          <ol>{t.tariffs.steps.map((s) => <li key={s}>{s}</li>)}</ol>
          <ContactButtons lang={lang} subject={t.tariffs.subject} />
          <p className="plan-note">{t.tariffs.note} <a href="#terms">{t.tariffs.terms}</a>.</p>
        </div>
      </section>

      <Faq t={t} />

      {how && (
        <div className="modal-backdrop" onClick={() => setHow(null)}>
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="how-title" onClick={(e) => e.stopPropagation()}>
            <button className="close" type="button" autoFocus onClick={() => setHow(null)} aria-label={t.games.close}>×</button>
            <GameArt game={how} />
            <div className="modal-body">
              <span className="category">{how.category}</span>
              <h2 id="how-title">{how.name}</h2>
              <p>{how.description}</p>
              <h3 className="sub-title">{t.games.how}</h3>
              <ol className="howto">{steps.map((s) => <li key={s}>{s}</li>)}</ol>
              <div className="modal-actions">
                <button className="small-button" type="button" onClick={() => onToggleFavorite(how.id)}>
                  {favorites.includes(how.id) ? t.games.favDel : t.games.favAdd}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </main>
  )
}
