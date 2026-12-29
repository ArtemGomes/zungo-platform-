import { useLayoutEffect, useMemo, useState } from 'react'
import { GameWall } from './GameWall'
import { JoinForm } from './Join'
import { OfferShowcase } from './HostPage'
import { TimingShowcase } from './Timing'
import { NumbersShowcase } from './Numbers'
import { DjShowcase } from './Dj'
import { PLAN_KINDS, hasPaidAccess } from './access'
import { ContactButtons } from './Legal'
import { T, gameText, HOME_PALETTE } from './homeText'

const localize = (game, lang) => ({ ...game, ...(gameText[lang]?.[game.id] || {}) })
const fmtDate = (value, lang) => new Date(value).toLocaleString(lang === 'en' ? 'en-GB' : 'uk-UA', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

// Рядок над іграми: вітання, стан доступу й кнопки залежать від того, що людина вже має.
function heroContent(t, lang, user, authPending) {
  const s = t.status
  // Невидима заготовка тієї ж висоти, що й готовий рядок, щоб сторінка не стрибала.
  if (authPending) return { title: t.hello('…'), lead: '' }
  if (!user) return { title: t.guestTitle, lead: t.lead, primary: { href: '#account', label: t.btn.login }, secondary: { href: '#tariffs', label: t.btn.prices } }
  const a = user.access || {}
  const demo = a.demo || {}
  const title = t.hello(user.name || user.email.split('@')[0])
  const primary = { href: '#tariffs', label: t.btn.tariffs }
  if (user.emailVerified === false) return { title, lead: s.verify[1] }
  if (a.active || user.isAdmin) {
    const [label, , until] = a.until ? s.active(fmtDate(a.until, lang)) : ['']
    return { title, lead: until ? `${label} ${until}` : '' }
  }
  if (a.pendingDayPasses > 0) return { title, lead: s.pending(a.pendingDayPasses)[1] }
  if (demo.active) return { title, lead: s.demoRunning(fmtDate(demo.until, lang))[1], primary }
  if (demo.available) return { title, lead: t.games.demoHint, primary }
  return { title, lead: s.noneUsed[1], primary }
}

function JoinDemo({ t, lang, user }) {
  const j = t.join
  const [picked, setPicked] = useState(null)
  // Хто вже увійшов, того ведемо до ігор або до тарифів, а не на сторінку входу.
  const demo = user?.access?.demo
  const next = !user ? ['#account', j.tryDemo] : hasPaidAccess(user) ? ['#games', t.btn.play] : demo?.available || demo?.active ? ['#games', j.tryDemo] : ['#tariffs', t.btn.tariffs]
  const letters = lang === 'en' ? ['A', 'B', 'C', 'D'] : ['А', 'Б', 'В', 'Г']
  return (
    <div className="duo">
      <div className="screen-mock">
        <span className="mock-label">{j.bigScreen}</span>
        <p className="mock-q">{j.question}</p>
        {picked === null ? <p className="mock-waiting">{j.waiting}</p> : (
          <div className="res">
            <p className="mock-result">{picked === j.correctIdx ? j.correctMsg : j.wrongMsg(`${letters[j.correctIdx]}, ${j.options[j.correctIdx]}`)}</p>
            <a className="gold-button" href={next[0]}>{next[1]}</a>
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

  // Колір сторінки (шапка, ігри, ціни, питання). Layout-ефект ставить його ще до першого кадру.
  useLayoutEffect(() => {
    const root = document.documentElement.style
    for (const k of ['bg', 'deep', 'ac', 'ink']) root.setProperty(`--${k}`, HOME_PALETTE[k])
    return () => { for (const k of ['bg', 'deep', 'ac', 'ink']) root.removeProperty(`--${k}`) }
  }, [])

  const hero = heroContent(t, lang, user, authPending)

  return (
    <main id="top">
      <section id="games" className="home-section stage">
        <div className="section-inner">
          <div className={user || authPending ? 'hero' : 'hero guest'} style={authPending ? { visibility: 'hidden' } : undefined}>
            <div className="hero-copy">
              <h1>{hero.title}</h1>
              {hero.lead && <p>{hero.lead}</p>}
            </div>
            {hero.primary && <div className="hero-ctas">
              <a className="gold-button" href={hero.primary.href}>{hero.primary.label}</a>
              {hero.secondary && <a className="text-link" href={hero.secondary.href}>{hero.secondary.label}</a>}
            </div>}
          </div>
          {catalogStatus === 'loading' && <p className="empty" role="status">{t.games.loading}</p>}
          {catalogStatus === 'error' && <div className="empty-panel" role="status">
            <strong>{t.games.error}</strong>
            <button className="small-button" type="button" onClick={onRetry}>{t.games.retry}</button>
          </div>}
          {catalogStatus === 'ready' && list.length === 0 && <p className="empty">{t.games.none}</p>}
          {list.length > 0 && <GameWall list={list} user={user} authPending={authPending} t={t} />}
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
            <JoinDemo t={t} lang={lang} user={user} />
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
          <NumbersShowcase text={t.helpers.numbers} href={authPending || hasPaidAccess(user) ? '/games/random-number/host.html' : '#tariffs'} />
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
