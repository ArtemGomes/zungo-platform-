import { useEffect, useRef, useState } from 'react'
import { api } from './api'
import './News.css'

const fmtDay = (value) => new Date(value).toLocaleDateString('uk-UA', { dateStyle: 'long' })

const KINDS = { GAME: 'Нова гра', FEATURE: 'Нова можливість', FIX: 'Виправлення', IMPORTANT: 'Важливо' }
const NewsTag = ({ kind }) => <span className={`news-tag ${kind.toLowerCase()}`}>{KINDS[kind]}</span>

function NewsLink({ item, className, onClick }) {
  if (!item.linkText || !item.linkUrl) return null
  const outside = item.linkUrl.startsWith('https://')
  return <a className={className} href={item.linkUrl} onClick={onClick} {...(outside && { target: '_blank', rel: 'noopener' })}>{item.linkText}</a>
}

const updates = (n) => `${n} ${{ one: 'оновлення', few: 'оновлення' }[new Intl.PluralRules('uk').select(n)] || 'оновлень'}`

// Вікно посередині: решта сайту затемнена й не натискається (рідний <dialog>).
// Одна новина займає все вікно; кілька: головна (найсвіжіша з картинкою) зверху, решта списком, який гортається.
function NewsDialog({ items, total = items.length, onClose }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    const { overflow } = document.documentElement.style
    document.documentElement.style.overflow = 'hidden'
    return () => { document.documentElement.style.overflow = overflow; dialog.close() }
  }, [])
  const main = items.find((n) => n.image) || items[0]
  const rest = items.filter((n) => n !== main)
  const many = rest.length > 0
  const Title = many ? 'h3' : 'h2'
  return (
    <dialog ref={ref} className="news-dialog" aria-labelledby="news-title" onCancel={(e) => { e.preventDefault(); onClose() }} onClick={(e) => { if (e.target === ref.current) onClose() }}>
      <div className="news-window">
        {many && <header><h2 id="news-title" tabIndex={-1} autoFocus>Що нового</h2><span>{updates(total)}</span></header>}
        <div className="news-scroll" tabIndex={many ? 0 : undefined} role={many ? 'region' : undefined} aria-label={many ? 'Список оновлень' : undefined}>
          {main.image && <img src={main.image} alt="" width="960" height="540" />}
          <div className="news-copy">
            <NewsTag kind={main.kind} />
            <Title className="news-main" {...(!many && { id: 'news-title', tabIndex: -1, autoFocus: true })}>{main.title}</Title>
            <p>{main.text}</p>
            {many && <NewsLink item={main} className="primary-button" onClick={onClose} />}
          </div>
          {many && <ul className="news-rest">
            {rest.map((n) => <li key={n.id}><NewsTag kind={n.kind} /><h3>{n.title}</h3><p>{n.text}</p><NewsLink item={n} className="news-inline" onClick={onClose} /></li>)}
            {total > items.length && <li><a className="news-inline" href="#news" onClick={onClose}>Ще {updates(total - items.length)}</a></li>}
          </ul>}
        </div>
        <div className="news-actions">
          {!many && <NewsLink item={main} className="primary-button" onClick={onClose} />}
          <button className={!many && main.linkText ? 'news-close' : many ? 'news-close wide' : 'primary-button'} type="button" onClick={onClose}>{!many && main.linkText ? 'Закрити' : 'Зрозуміло'}</button>
        </div>
      </div>
    </dialog>
  )
}

// Показує ведучому все, що вийшло після його останнього перегляду; пам'ятає сервер, тож на іншому пристрої не повториться.
// quiet: зараз не час (оплата, адмінка, робочі сторінки).
export function NewsPopup({ user, quiet }) {
  const [news, setNews] = useState(null)
  const id = user?.id
  useEffect(() => {
    if (!id) return undefined
    let alive = true
    api('/api/news/unseen').then((r) => { if (alive && r.ok && r.data.items.length) setNews(r.data) })
    return () => { alive = false; setNews(null) }
  }, [id])
  if (!news || quiet) return null
  return <NewsDialog items={news.items} total={news.total} onClose={() => { setNews(null); api('/api/news/seen', { method: 'POST', body: { id: news.items[0].id } }) }} />
}

// Сторінка «Що нового».
export function NewsPage() {
  const [news, setNews] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    api('/api/news').then((r) => { if (!alive) return; if (r.ok) setNews(r.data.news); else setError(r.data.error || 'Не вдалося завантажити новини. Оновіть сторінку.') })
    return () => { alive = false }
  }, [])
  return (
    <main className="cabinet news-page">
      <h1>Що нового</h1>
      {error ? <p className="form-message error" role="alert">{error}</p> : news === null ? <p className="empty" role="status">Завантаження…</p> : news.length === 0 ? <p className="empty">Новин поки немає.</p> : (
        <ul>
          {news.map((n) => (
            <li key={n.id}>
              <time dateTime={n.publishedAt}>{fmtDay(n.publishedAt)}</time>
              <div>
                <NewsTag kind={n.kind} />
                <h2>{n.title}</h2>
                <p>{n.text}</p>
                <NewsLink item={n} className="small-button" />
              </div>
              {n.image && <img src={n.image} alt="" width="960" height="540" loading="lazy" />}
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}

const EMPTY = { kind: 'FEATURE', title: '', text: '', linkText: '', linkUrl: '' }

function NewsForm({ value, onChange, onSubmit, busy, submit }) {
  const set = (key) => (e) => onChange({ ...value, [key]: e.target.value })
  return (
    <form className="preview-fields promo-fields" onSubmit={(e) => { e.preventDefault(); onSubmit() }}>
      <label>Мітка<select value={value.kind} onChange={set('kind')}>{Object.entries(KINDS).map(([kind, name]) => <option key={kind} value={kind}>{name}</option>)}</select></label>
      <label className="wide">Заголовок<input value={value.title} onChange={set('title')} maxLength={80} placeholder="Наприклад: Нова гра вже на сайті" required /></label>
      <label className="wide">Текст<textarea value={value.text} onChange={set('text')} maxLength={600} rows={4} placeholder="Два-три речення: що зʼявилося і навіщо це ведучому" required /></label>
      <label>Напис на кнопці<input value={value.linkText} onChange={set('linkText')} maxLength={40} placeholder="Необовʼязково" /></label>
      <label>Куди веде кнопка<input value={value.linkUrl} onChange={set('linkUrl')} maxLength={500} placeholder="https://… або #games" autoComplete="off" spellCheck={false} /></label>
      <div className="wide news-form-actions"><button className="primary-button" type="submit" disabled={busy}>{submit}</button></div>
    </form>
  )
}

function NewsCard({ item, busy, onSend, onPreview }) {
  const [draft, setDraft] = useState(null)
  const path = `/api/admin/news/${item.id}`
  const publish = () => window.confirm('Опублікувати? Новину один раз побачить кожен ведучий, який зайде на сайт.') && onSend(`${path}/publish`, 'POST', undefined, 'Новину опубліковано.')
  const remove = () => window.confirm(`Видалити новину «${item.title}» назавжди?`) && onSend(path, 'DELETE', undefined, 'Новину видалено.')
  return (
    <li className={`ref-card${item.publishedAt ? '' : ' off'}`}>
      <NewsTag kind={item.kind} />
      <h2>{item.title}<small>{item.publishedAt ? `опубліковано ${fmtDay(item.publishedAt)}` : 'чернетка'}</small></h2>
      <p>{item.text}</p>
      <div className="ref-actions">
        {!item.publishedAt && <button className="text-button" type="button" disabled={busy} onClick={publish}>Опублікувати</button>}
        <button className="text-button" type="button" onClick={() => onPreview(item)}>Переглянути вікно</button>
        <button className="text-button" type="button" aria-expanded={Boolean(draft)} onClick={() => setDraft(draft ? null : { kind: item.kind, title: item.title, text: item.text, linkText: item.linkText || '', linkUrl: item.linkUrl || '' })}>Змінити</button>
        {item.publishedAt && <button className="text-button" type="button" disabled={busy} onClick={() => onSend(`${path}/hide`, 'POST', undefined, 'Новину сховано.')}>Сховати</button>}
        <button className="text-button" type="button" disabled={busy} onClick={remove}>Видалити</button>
      </div>
      {draft && <NewsForm value={draft} onChange={setDraft} busy={busy} submit="Зберегти зміни" onSubmit={async () => { if (await onSend(path, 'PUT', draft, 'Зміни збережено.')) setDraft(null) }} />}
    </li>
  )
}

// Вкладка «Новини» в адмінці.
export function NewsPanel() {
  const [news, setNews] = useState(null)
  const [draft, setDraft] = useState(EMPTY)
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)

  useEffect(() => {
    let alive = true
    api('/api/admin/news').then((r) => {
      if (!alive) return
      if (r.ok) setNews(r.data.news)
      else setMessage({ type: 'error', text: r.data.error || 'Не вдалося завантажити. Оновіть сторінку.' })
    })
    return () => { alive = false }
  }, [])

  async function send(path, method, body, done) {
    setBusy(true)
    const r = await api(path, { method, body })
    setBusy(false)
    if (r.ok) setNews(r.data.news)
    setMessage(r.ok ? { type: 'success', text: done } : { type: 'error', text: r.data.error || 'Не вдалося зберегти. Спробуйте ще раз.' })
    return r.ok
  }

  return (
    <>
      <h1>Новини</h1>
      <p className="page-intro">Коли ведучий заходить на сайт, вікно показує йому всі новини, яких він ще не бачив, по одному разу. Усі вони лишаються на сторінці <a className="news-inline" href="#news">«Що нового»</a>.</p>
      <NewsForm value={draft} onChange={setDraft} busy={busy} submit="Зберегти чернетку" onSubmit={async () => { if (await send('/api/admin/news', 'POST', draft, 'Чернетку збережено. Перегляньте вікно й опублікуйте, коли будете готові.')) setDraft(EMPTY) }} />
      {message && <p className={`form-message ${message.type}`} role={message.type === 'error' ? 'alert' : 'status'} style={{ marginTop: 16 }}>{message.text}</p>}
      {news === null ? !message && <p className="empty">Завантаження…</p> : news.length === 0
        ? <p className="empty">Новин ще немає.</p>
        : <ul className="admin-list">{news.map((n) => <NewsCard key={n.id} item={n} busy={busy} onSend={send} onPreview={setPreview} />)}</ul>}
      {preview && <NewsDialog items={[preview]} onClose={() => setPreview(null)} />}
    </>
  )
}
