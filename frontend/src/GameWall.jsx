import { useEffect, useRef, useState } from 'react'
import { GameArt } from './GameArt'
import { hasPaidAccess } from './access'

const howtoKey = { 'loud-races': 'loud', 'evening-quiz': 'quiz', 'greetings-wall': 'wall', ceremony: 'ceremony', 'catch-moment': 'moment', 'photo-tree': 'tree', 'who-among-us': 'who', yalynkobud: 'yalynka' }

// Поки всі ігри вміщаються в два ряди, фільтр за типом лише займав би місце.
const FILTER_FROM = 9

// Що людина може зробити з грою просто зараз. launch: гра запуститься, а не поведе на вхід чи тарифи.
function gameAction(game, user, t) {
  const demo = user?.access?.demo || {}
  const href = `/games/${game.id}/host.html`
  if (!user) return { href: '#account', label: t.games.launch2 }
  if (user.emailVerified === false) return null
  if (hasPaidAccess(user)) return { href, label: t.games.launch, launch: true }
  if (demo.available || demo.active) return { href, label: t.games.demo, launch: true }
  return { href: '#tariffs', label: t.games.access }
}

const PlayIcon = () => <svg aria-hidden="true" width="15" height="15" viewBox="0 0 18 18"><path d="M5 2.8v12.4a.8.8 0 0 0 1.2.7l10-6.2a.8.8 0 0 0 0-1.4l-10-6.2A.8.8 0 0 0 5 2.8Z" fill="currentColor" /></svg>

// Опис гри й кроки: рідний <dialog>, вигляд спільний із вікном новин (News.css).
function GameDialog({ game, action, t, onClose }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    const { overflow } = document.documentElement.style
    document.documentElement.style.overflow = 'hidden'
    return () => { document.documentElement.style.overflow = overflow; dialog.close() }
  }, [])
  const steps = t.howto[howtoKey[game.id] || 'generic']
  return (
    <dialog ref={ref} className="news-dialog game-dialog" aria-labelledby="game-dialog-title" onCancel={(e) => { e.preventDefault(); onClose() }} onClick={(e) => { if (e.target === ref.current) onClose() }}>
      <div className="news-window">
        <div className="news-scroll" tabIndex={0} role="region" aria-labelledby="game-dialog-title">
          <GameArt game={game} />
          <div className="news-copy">
            <h2 id="game-dialog-title" className="news-main" tabIndex={-1} autoFocus>{game.name}</h2>
            <p>{game.description}</p>
            <h3>{t.games.how}</h3>
            <ol className="howto">{steps.map((s) => <li key={s}>{s}</li>)}</ol>
          </div>
        </div>
        <div className="news-actions">
          {action && <a className="gold-button" href={action.href} onClick={onClose}>{action.launch && <PlayIcon />}{action.label}</a>}
          <button className="news-close" type="button" onClick={onClose}>{t.games.close}</button>
        </div>
      </div>
    </dialog>
  )
}

export function GameWall({ list, user, authPending, t }) {
  const [category, setCategory] = useState(null)
  const [openId, setOpenId] = useState(null)
  const categories = [...new Set(list.map((g) => g.category))]
  // Після зміни мови чи каталогу обраного типу може вже не бути: тоді показуємо все.
  const current = categories.includes(category) ? category : null
  const shown = current ? list.filter((g) => g.category === current) : list
  const open = list.find((g) => g.id === openId)
  // Обкладинка запускає гру лише з активним доступом. Демо одноразове, а «День» починає відлік
  // із першого запуску, тож там випадкове натискання на картинку відкриває опис.
  const coverLaunches = !authPending && Boolean(user && user.emailVerified !== false && (user.isAdmin || user.access?.active))

  return (
    <>
      {list.length >= FILTER_FROM && categories.length > 1 && <div className="wall-filter" role="group" aria-label={t.games.filter}>
        {[null, ...categories].map((c) => <button key={c || 'all'} type="button" aria-pressed={c === current} onClick={() => setCategory(c)}>{c || t.games.all}</button>)}
      </div>}
      <ul className="wall">
        {shown.map((game) => {
          const action = authPending ? null : gameAction(game, user, t)
          return (
            <li key={game.id} className="wall-card">
              {/* Дублює кнопки під нею, тому для клавіатури й читача екрана схована. */}
              {coverLaunches
                ? <a className="wall-cover" href={action.href} tabIndex={-1} aria-hidden="true"><GameArt game={game} /></a>
                : <button className="wall-cover" type="button" tabIndex={-1} aria-hidden="true" onClick={() => setOpenId(game.id)}><GameArt game={game} /></button>}
              <div className="wall-row">
                <div>
                  <h2>{game.name}</h2>
                  <button className="how-link" type="button" aria-label={`${t.games.how}: ${game.name}`} onClick={() => setOpenId(game.id)}>{t.games.how}</button>
                </div>
                {authPending && <span className="wall-go" style={{ visibility: 'hidden' }}><PlayIcon />{t.games.launch}</span>}
                {action?.launch && <a className="wall-go" href={action.href} aria-label={`${action.label}: ${game.name}`}><PlayIcon />{action.label}</a>}
              </div>
            </li>
          )
        })}
      </ul>
      {open && <GameDialog game={open} action={authPending ? null : gameAction(open, user, t)} t={t} onClose={() => setOpenId(null)} />}
    </>
  )
}
