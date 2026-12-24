import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { GameArt } from './GameArt'
import { JoinForm } from './Join'
import { OfferShowcase } from './HostPage'
import { TimingShowcase } from './Timing'
import { DjShowcase } from './Dj'
import { PLAN_KINDS, hasPaidAccess } from './access'
import { ContactButtons } from './Legal'
import { T, gameText, DEFAULT_PALETTE } from './homeText'

const localize = (game, lang) => ({ ...game, ...(gameText[lang]?.[game.id] || {}) })
const fmtDate = (value, lang) => new Date(value).toLocaleString(lang === 'en' ? 'en-GB' : 'uk-UA', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
const howtoKey = { 'loud-races': 'loud', 'evening-quiz': 'quiz', 'greetings-wall': 'wall', ceremony: 'ceremony', 'catch-moment': 'moment', 'photo-tree': 'tree', 'who-among-us': 'who', 'winter-battle': 'battle' }

// Текст заголовка/підпису й кнопки в геро-блоці — залежить від стану доступу користувача,
// так само як раніше StatusCard, лише вписано в єдиний рядок тексту нового дизайну.
function heroContent(t, lang, user, authPending) {
  const s = t.status
  const prices = { href: '#tariffs', label: t.btn.prices }
  // Невидима заготовка тієї ж висоти, що й готовий блок, щоб сторінка не стрибала.
  if (authPending) return { eyebrow: s.label, title: t.hello('…'), lead: '', primary: { href: '#games', label: t.btn.play }, secondary: null }
  if (!user) return { eyebrow: 'Event Space', title: t.guestTitle, lead: t.lead, primary: { href: '#account', label: t.btn.login }, secondary: prices }
  const a = user.access || {}
  const demo = a.demo || {}
  const firstName = user.name || user.email.split('@')[0]
  const title = t.hello(firstName)
  const goTariffs = { href: '#tariffs', label: t.btn.tariffs }
  if (user.emailVerified === false) return { eyebrow: s.label, title, lead: s.verify[1], primary: null, secondary: null }
  if (a.active || user.isAdmin) {
    // Статус і дату закінчення показуємо одним бейджем зверху (не окремим рядком під заголовком).
    const badge = a.until ? s.active(fmtDate(a.until, lang)) : null
    const eyebrow = badge ? { label: badge[0], until: badge[2] } : s.label
    return { eyebrow, title, lead: '', primary: { href: '#games', label: t.btn.play }, secondary: null }
  }
  if (a.pendingDayPasses > 0) return { eyebrow: s.label, title, lead: s.pending(a.pendingDayPasses)[1], primary: { href: '#games', label: t.btn.play }, secondary: null }
  if (demo.active) return { eyebrow: s.label, title, lead: s.demoRunning(fmtDate(demo.until, lang))[1], primary: goTariffs, secondary: null }
  if (demo.available) return { eyebrow: s.label, title, lead: s.none[1], primary: { href: '#games', label: t.btn.demo }, secondary: goTariffs }
  return { eyebrow: s.label, title, lead: s.noneUsed[1], primary: goTariffs, secondary: null }
}

// Яку дію показати для обраної гри — та сама логіка доступу, що й у GameCard раніше.
function gameAction(game, user, t) {
  const a = user?.access || {}
  const demo = a.demo || {}
  const hasAccess = a.active || a.pendingDayPasses > 0 || user?.isAdmin
  const href = `/games/${game.id}/host.html`
  if (!user) return { href: '#account', label: t.games.login }
  if (hasAccess) return { href, label: t.games.launch }
  if (demo.available || demo.active) return { href, label: t.games.demo }
  return { href: '#tariffs', label: t.games.access }
}

function GameThumbs({ list, active, setActive, t }) {
  const scrollerRef = useRef(null)
  const [showArrows, setShowArrows] = useState(false)
  const [atStart, setAtStart] = useState(true)
  const [atEnd, setAtEnd] = useState(true)

  const sync = () => {
    const el = scrollerRef.current
    if (!el) return
    setShowArrows(el.scrollWidth > el.clientWidth + 8)
    setAtStart(el.scrollLeft < 8)
    setAtEnd(el.scrollLeft + el.clientWidth > el.scrollWidth - 8)
  }
  useEffect(() => {
    sync()
    const el = scrollerRef.current
    if (!el) return undefined
    const onResize = () => sync()
    el.addEventListener('scroll', sync)
    window.addEventListener('resize', onResize)
    return () => { el.removeEventListener('scroll', sync); window.removeEventListener('resize', onResize) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.length])

  const go = (dir) => {
    const el = scrollerRef.current
    if (!el) return
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollBy({ left: dir * (el.clientWidth - 24), behavior: reduced ? 'auto' : 'smooth' })
  }

  return (
    <>
      <div className="section-heading">
        <div><span className="eyebrow">{t.games.eyebrow}</span><h2>{t.games.title}</h2></div>
        {showArrows && <div className="arrows">
          <button className="arr" type="button" aria-label={t.games.prevArrow} disabled={atStart} onClick={() => go(-1)}>
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20"><path d="M12.5 4 6.5 10l6 6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
          <button className="arr" type="button" aria-label={t.games.nextArrow} disabled={atEnd} onClick={() => go(1)}>
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20"><path d="m7.5 4 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
        </div>}
      </div>
      <div className="thumbs" ref={scrollerRef}>
        {list.map((g, i) => (
          <button key={g.id} className="thumb" type="button" aria-pressed={i === active} onClick={() => setActive(i)}>
            <GameArt game={g} outline={i === active} />
            <span>{g.name}</span>
          </button>
        ))}
      </div>
    </>
  )
}

function JoinDemo({ t, lang }) {
  const j = t.join
  const [picked, setPicked] = useState(null)
  const letters = lang === 'en' ? ['A', 'B', 'C', 'D'] : ['А', 'Б', 'В', 'Г']
  return (
    <div className="duo">
      <div className="screen-mock">
        <span className="mock-label">{j.bigScreen}</span>
        <p className="mock-q">{j.question}</p>
        {picked === null ? <p className="mock-waiting">{j.waiting}</p> : (
          <div className="res">
            <p className="mock-result">{picked === j.correctIdx ? j.correctMsg : j.wrongMsg(`${letters[j.correctIdx]}, ${j.options[j.correctIdx]}`)}</p>
            <a className="gold-button" href="#account">{j.tryDemo}</a>
          </div>
        )}
      </div>
      <div className="phone-mock">
        <span className="phone-label">{j.yourAnswer}</span>
        {j.options.map((opt, i) => (
          <button key={opt} className={`ans ans-${i}`} type="button" aria-pressed={picked === i} style={{ opacity: picked === null || picked === i || i === 1 ? 1 : .4 }} onClick={() => setPicked(i)}>
            <span>{letters[i]}</span>{opt}
          </button>
        ))}
        <button type="button" className="again-button" style={{ visibility: picked === null ? 'hidden' : 'visible' }} onClick={() => setPicked(null)}>{j.again}</button>
      </div>
    </div>
  )
}

function Faq({ t, payOnline }) {
  // Відповідь про оплату залежить від того, чи ввімкнено оплату на сайті.
  const items = t.faq.items.map(([q, a]) => [q, payOnline && q === t.faq.payQuestion ? t.tariffs.online.faq : a])
  return (
    <section id="faq" className="home-section stage">
      <div className="section-inner">
        <span className="eyebrow">{t.faq.eyebrow}</span>
        <h2>{t.faq.title}</h2>
        <div className="faq-list">
          {items.map(([q, a]) => (
            <details key={q} className="faq-item"><summary>{q}</summary><p>{a}</p></details>
          ))}
        </div>
      </div>
    </section>
  )
}

export function Home({ lang, user, authPending, games, catalogStatus, onRetry, payOnline }) {
  const t = T[lang]
  const list = useMemo(() => games.map((g) => localize(g, lang)), [games, lang])
  const [active, setActive] = useState(0)
  useEffect(() => { if (active >= list.length) setActive(0) }, [list.length, active])
  const activeGame = list[active] || list[0]

  // Колір сторінки (шапка + геро + ціни + питання) змінюється разом з обраною грою.
  // Layout-ефект: колір стає на місце ще до першого кадру, без переливу із запасного.
  useLayoutEffect(() => {
    const p = activeGame?.palette || DEFAULT_PALETTE
    const root = document.documentElement.style
    root.setProperty('--bg', p.bg); root.setProperty('--deep', p.deep); root.setProperty('--ac', p.ac); root.setProperty('--ink', p.ink)
    return () => { for (const k of ['--bg', '--deep', '--ac', '--ink']) root.removeProperty(k) }
  }, [activeGame])

  const hero = heroContent(t, lang, user, authPending)
  const a = user?.access || {}
  const showDemoHint = user && !(a.active || a.pendingDayPasses > 0 || user.isAdmin) && a.demo?.available
  const steps = activeGame ? (t.howto[howtoKey[activeGame.id] || 'generic']) : []
  const action = activeGame ? gameAction(activeGame, user, t) : null

  return (
    <main id="top">
      <section className="hero">
        <div className="hero-copy" style={authPending ? { visibility: 'hidden' } : undefined}>
          <span className="eyebrow"><span className="dot" /> {typeof hero.eyebrow === 'string'
            ? hero.eyebrow
            : <>{hero.eyebrow.label} <span className="eyebrow-sep">·</span> <span className="eyebrow-until">{hero.eyebrow.until}</span></>}</span>
          <h1>{hero.title}</h1>
          {hero.lead && <p>{hero.lead}</p>}
          {(hero.primary || hero.secondary) && <div className="hero-ctas">
            {hero.primary && <a className="gold-button" href={hero.primary.href}>{hero.primary.label}</a>}
            {hero.secondary && <a className="text-link" href={hero.secondary.href}>{hero.secondary.label}</a>}
          </div>}
        </div>
        <div className="hero-shot">
          {list.map((g, i) => (
            <img key={g.id} className="shot" alt="" style={{ opacity: i === active ? 1 : 0 }} src={`/games/${g.id}/cover.jpg`} />
          ))}
        </div>
      </section>

      <section id="games" className="home-section stage">
        <div className="section-inner">
          {catalogStatus === 'loading' && <p className="empty" role="status">{t.games.loading}</p>}
          {catalogStatus === 'error' && <div className="empty-panel" role="status">
            <strong>{t.games.error}</strong>
            <button className="small-button" type="button" onClick={onRetry}>{t.games.retry}</button>
          </div>}
          {catalogStatus === 'ready' && list.length === 0 && <p className="empty">{t.games.none}</p>}
          {list.length > 0 && <>
            {showDemoHint && <p className="demo-hint">{t.games.demoHint}</p>}
            <GameThumbs list={list} active={active} setActive={setActive} t={t} />
            {activeGame && <div className="info">
              <div className="info-copy">
                <h3>{activeGame.name}</h3>
                <p>{activeGame.description}</p>
                {action && <a className="gold-button" style={authPending ? { visibility: 'hidden' } : undefined} href={action.href}>{action.label}</a>}
              </div>
              <div>
                <h4>{t.games.how}</h4>
                <ol className="howto">{steps.map((s) => <li key={s}>{s}</li>)}</ol>
              </div>
            </div>}
          </>}
        </div>
      </section>

      <section id="join" className="home-section light">
        <div className="section-inner join-grid">
          <div>
            <h2>{t.join.title}</h2>
            <p>{t.join.intro}</p>
            <div className="join-code-block">
              <JoinForm lang={lang} compact />
            </div>
          </div>
          <div>
            <p className="try-label">{t.join.tryLabel}</p>
            <JoinDemo t={t} lang={lang} />
          </div>
        </div>
      </section>

      {/* Поки лише укр. текст. Перша картка працює (HostPage.jsx), решта — заглушки. */}
      {t.helpers && <section id="helpers" className="home-section stage">
        <div className="section-inner">
          <h2>{t.helpers.title}</h2>
          <p className="page-intro">{t.helpers.intro}</p>
          <OfferShowcase text={t.helpers.offer} games={list} href={authPending || hasPaidAccess(user) ? '#my-page' : '#tariffs'} />
          <TimingShowcase text={t.helpers.timing} href={authPending || hasPaidAccess(user) ? '#timings' : '#tariffs'} />
          <div className="helper-grid">
            {t.helpers.items.map((item) => (
              <div className="helper-card" key={item}>
                <span className="helper-soon">Незабаром</span>
                <h3>{item}</h3>
              </div>
            ))}
          </div>
        </div>
      </section>}

      {t.dj && <section id="for-dj" className="home-section stage">
        <div className="section-inner">
          <h2>{t.dj.title}</h2>
          <p className="page-intro">{t.dj.intro}</p>
          <DjShowcase text={t.dj} paid={authPending || hasPaidAccess(user)} />
        </div>
      </section>}

      <section id="tariffs" className="home-section light stage">
        <div className="section-inner">
          <h2>{t.tariffs.title}</h2>
          <p className="page-intro">{t.tariffs.intro}</p>
          <div className="price-rows">
            {t.tariffs.plans.map((p, i) => (
              <div className={payOnline ? 'price-row payable' : 'price-row'} key={p.name}>
                <h3>{p.name}</h3><p className="plan-price">{p.price}</p><p className="plan-text">{p.text}</p>
                {payOnline && <a className="pay-link" href={`#checkout?plan=${PLAN_KINDS[i]}`} aria-label={`${t.tariffs.online.pay}: ${p.name}, ${p.price}`}>{t.tariffs.online.pay}</a>}
              </div>
            ))}
          </div>
          <div className="tariffs-how">
            <div>
              <h3>{t.tariffs.how}</h3>
              <ol>{(payOnline ? t.tariffs.online.steps : t.tariffs.steps).map((s) => <li key={s}>{s}</li>)}</ol>
            </div>
            <div>
              <ContactButtons lang={lang} subject={t.tariffs.subject} />
              <p className="plan-note">{t.tariffs.note} <a href="#terms">{t.tariffs.terms}</a>.</p>
            </div>
          </div>
        </div>
      </section>

      <Faq t={t} payOnline={payOnline} />
    </main>
  )
}
