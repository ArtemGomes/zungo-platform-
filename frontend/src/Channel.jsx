import { useEffect, useRef, useState } from 'react'
import { api } from './api'

// Два канали з окремими постами; порядок вкладок той самий, що й тут.
const CHANNELS = [['/api/admin/channel/races', 'EventSpace 2.0'], ['/api/admin/channel', 'Event Space']]
const SECTIONS = [['games', 'Ігри'], ['helpers', 'Помічники ведучого'], ['dj', 'Для діджея'], ['guides', 'Запуск і гайди'], ['buy', 'Як купити'], ['other', 'Інше']]
const GAMES = [['loud-races', 'Гучні перегони'], ['evening-quiz', 'Вікторина вечора'], ['catch-moment', 'Лови мить'], ['greetings-wall', 'Стіна вітань'], ['who-among-us', 'Хто серед нас'], ['yalynkobud', 'Ялинкобуд'], ['ceremony', 'Церемонія нагородження'], ['photo-tree', 'Ялинка гостей']]
const PICTURES = [['offer', 'Комерційна пропозиція'], ['timing', 'Програма свята'], ['dj-songs', 'Замовлення пісень'], ['dj-timing', 'Програма для діджея'], ['dj-remote', 'Пульт для діджея'], ['start', 'Перша гра'], ['screen', 'Великий екран'], ['faq', 'Часті питання'], ['buy', 'Як купити'], ['buy-races', 'Як купити (Гучні перегони)']]
const STATE = { draft: 'ще не в каналі', changed: 'є неопубліковані зміни', published: 'у каналі' }
const LINK = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g
const BOLD = /\*\*([^*\n]+)\*\*/g
const textLength = (text) => text.trim().replace(LINK, '$1').replace(BOLD, '$1').length

// Так само, як на сервері: дві сусідні половинки стають в один ряд.
function navRows(nav) {
  const rows = []
  let open = false
  for (const b of nav) {
    if (b.header) { rows.push([b]); open = false; continue }
    if (b.half && open) { rows[rows.length - 1].push(b); open = false } else { rows.push([b]); open = b.half }
  }
  return rows
}

// Кнопки під постом разом із «Навігацією», як на сервері: поруч із короткою назвою, інакше окремим рядом.
function postRows(buttons) {
  const rows = buttons.map((b) => [b.label])
  const last = rows.at(-1)
  if (last && [...last[0]].length <= 20) last.push('📌 Навігація')
  else rows.push(['📌 Навігація'])
  return rows
}

// Розмітка поста: **жирний** і [текст](посилання), решта як є.
function Rich({ text }) {
  const parts = text.split(/(\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|\*\*[^*\n]+\*\*)/g)
  return parts.map((part, i) => {
    if (i % 2 === 0) return part
    if (part.startsWith('**')) return <b key={i}>{part.slice(2, -2)}</b>
    return <span key={i} className="tg-link">{part.slice(1, part.indexOf(']('))}</span>
  })
}

// Фото з телефона чи комп'ютера → JPEG до 1280 пікселів.
async function toJpeg(file) {
  const bitmap = await createImageBitmap(file)
  const k = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * k); canvas.height = Math.round(bitmap.height * k)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.88)
}

function Connect({ data, run, busy }) {
  const [ref, setRef] = useState('')
  const [open, setOpen] = useState(false)
  if (!data.botEnabled) return <p className="form-message error">Бота не налаштовано на цьому сервері (немає TELEGRAM_BOT_TOKEN), тож публікація недоступна. Тексти можна редагувати.</p>
  if (data.channel && !open) return <p className="ch-connected">✓ Підключено: <strong>{data.channel.title}</strong> <button type="button" className="text-button" onClick={() => setOpen(true)}>Змінити канал</button>
    {data.invite === 'ready' && <><br />✓ Після прив’язки Telegram бот запрошує людей у цей канал кнопкою «Підписатися». Кнопка з’являється, коли навігацію опубліковано.</>}
    {data.invite === 'missing' && <><br /><span className="ch-invite">Бот ще не може запрошувати людей у цей канал. Дайте йому в Telegram право «Додавати підписників» і натисніть </span><button type="button" className="text-button" disabled={busy} onClick={() => run('/invite', { method: 'POST', body: {} }, 'Готово: бот запрошуватиме людей у канал.')}>Увімкнути запрошення</button></>}
  </p>
  return (
    <form className="q-card" onSubmit={async (e) => {
      e.preventDefault()
      if (data.channel && !window.confirm('Якщо це інший канал, усі пости доведеться опублікувати в ньому заново. Продовжити?')) return
      if (await run('/connect', { method: 'POST', body: { ref } }, 'Канал підключено.')) { setOpen(false); setRef('') }
    }}>
      <h2>Підключіть канал</h2>
      <ol className="ch-steps">
        <li>Додайте бота Event Space у канал адміністратором. Дозвольте публікувати, редагувати й видаляти повідомлення.</li>
        <li>Скопіюйте посилання на будь-який пост каналу (якщо канал порожній, напишіть у ньому щось тимчасове).</li>
        <li>Вставте посилання сюди.</li>
      </ol>
      <div className="admin-search">
        <input aria-label="Посилання на пост із каналу" placeholder="https://t.me/c/1234567890/2" value={ref} onChange={(e) => setRef(e.target.value)} />
        <button className="small-button" type="submit" disabled={busy || !ref.trim()}>Підключити</button>
        {data.channel && <button className="small-button" type="button" onClick={() => setOpen(false)}>Скасувати</button>}
      </div>
    </form>
  )
}

function NavEditor({ data, nav, setNav, navText, setNavText, dirty, busy, onSave }) {
  const posts = new Map(data.posts.map((p) => [p.id, p]))
  const change = (i, patch) => setNav(nav.map((b, n) => (n === i ? { ...b, ...patch } : b)))
  function move(i, by) {
    const next = [...nav]
    const [b] = next.splice(i, 1)
    next.splice(i + by, 0, b)
    setNav(next)
  }
  const missing = nav.filter((b) => b.postId && !posts.get(b.postId)?.url).length
  const state = dirty ? 'changed' : data.navState
  return (
    <section className="q-card">
      <h2>Закріплена навігація <small className={`ch-state ${state}`}>{STATE[state]}</small></h2>
      <div className="ch-split">
        <div>
          <label className="ch-field">Текст над кнопками
            <textarea rows="7" value={navText} onChange={(e) => setNavText(e.target.value)} />
          </label>
          <ul className="ch-buttons">
            {nav.map((b, i) => (
              <li key={b.id} className={b.header ? 'ch-head' : undefined}>
                <input aria-label={b.header ? 'Назва підрозділу' : 'Назва кнопки'} value={b.label} maxLength="64" onChange={(e) => change(i, { label: e.target.value })} />
                {!b.header && <select aria-label="Куди веде кнопка" value={b.postId || ''} onChange={(e) => change(i, { postId: e.target.value || null })}>
                  <option value="">Своє посилання</option>
                  {data.posts.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                </select>}
                {!b.header && !b.postId && <input className="ch-url" aria-label="Посилання" placeholder="https://" value={b.url} onChange={(e) => change(i, { url: e.target.value })} />}
                <div className="ch-tools">
                  <button type="button" className="small-button" aria-label={`Вище: ${b.label}`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                  <button type="button" className="small-button" aria-label={`Нижче: ${b.label}`} disabled={i === nav.length - 1} onClick={() => move(i, 1)}>↓</button>
                  {!b.header && <label className="ch-check"><input type="checkbox" checked={b.half} onChange={(e) => change(i, { half: e.target.checked })} /> пів ряду</label>}
                  <button type="button" className="small-button" aria-label={`Прибрати кнопку: ${b.label}`} onClick={() => setNav(nav.filter((_, n) => n !== i))}>Прибрати</button>
                </div>
              </li>
            ))}
          </ul>
          <button type="button" className="small-button" onClick={() => setNav([...nav, { id: `b-${Date.now()}`, label: 'Нова кнопка', postId: null, url: '', half: false, header: false }])}>+ Додати кнопку</button>{' '}
          <button type="button" className="small-button" onClick={() => setNav([...nav, { id: `b-${Date.now()}`, label: 'НОВИЙ ПІДРОЗДІЛ', postId: null, url: '', half: false, header: true }])}>+ Додати підрозділ</button>
        </div>
        <div className="ch-preview" aria-label="Вигляд у Telegram">
          <p className="pv-label">Вигляд у Telegram</p>
          <div className="tg-bubble"><Rich text={navText} /></div>
          {navRows(nav).map((row) => <div className="tg-row" key={row[0].id}>{row.map((b) => <span key={b.id} className={b.header ? 'tg-key head' : b.postId && !posts.get(b.postId)?.url ? 'tg-key off' : 'tg-key'}>{b.label}</span>)}</div>)}
          {missing > 0 && <p className="pv-note">Бліді кнопки з’являться в каналі, коли ви опублікуєте їхні пости.</p>}
        </div>
      </div>
      <div className="modal-actions">
        <button type="button" className="primary-button" disabled={busy || !data.channel || (!dirty && data.navState === 'published')} onClick={() => onSave(true)}>{data.navState === 'draft' ? 'Опублікувати й закріпити' : 'Оновити в каналі'}</button>
        <button type="button" className="small-button" disabled={busy || !dirty} onClick={() => onSave(false)}>Лише зберегти</button>
        {data.navUrl && <a href={data.navUrl} target="_blank" rel="noreferrer">Відкрити в Telegram</a>}
      </div>
    </section>
  )
}

function PostEditor({ base, post, data, busy, onSave, onDelete, onClose }) {
  const [form, setForm] = useState(() => ({ section: post?.section || 'games', title: post?.title || '', text: post?.text || '', buttons: post?.buttons || [], image: post?.image?.startsWith('upload:') ? 'upload' : post?.image || '' }))
  const [photo, setPhoto] = useState(null)
  const [error, setError] = useState('')
  const area = useRef(null)
  const set = (patch) => setForm({ ...form, ...patch })
  const setButton = (i, patch) => set({ buttons: form.buttons.map((b, n) => (n === i ? { ...b, ...patch } : b)) })
  const hasStored = post?.image?.startsWith('upload:')
  const max = form.image ? 1024 : 4096
  const count = textLength(form.text)
  const src = form.image.startsWith('game:') ? `/games/${form.image.slice(5)}/cover.jpg` : form.image.startsWith('site:') ? `/channel/${form.image.slice(5)}.jpg` : form.image === 'upload' ? photo || (hasStored ? `${base}/posts/${post.id}/photo?v=${post.image.slice(7)}` : null) : null

  async function pick(e) {
    const file = e.target.files[0]
    if (!file) return
    try { setPhoto(await toJpeg(file)); setError('') } catch { setError('Не вдалося відкрити це фото. Спробуйте JPEG або PNG.') }
  }
  function bold() {
    const { selectionStart: a, selectionEnd: b } = area.current
    if (a === b) return
    set({ text: `${form.text.slice(0, a)}**${form.text.slice(a, b)}**${form.text.slice(b)}` })
  }
  const ready = form.title.trim() && form.text.trim() && count <= max && (form.image !== 'upload' || src)
  const save = (publish) => onSave(post?.id || null, { ...form, photo: form.image === 'upload' ? photo : null }, publish)

  return (
    <div className="ch-split ch-editor">
      <div>
        <div className="ch-two">
          <label className="ch-field">Назва<input value={form.title} maxLength="64" onChange={(e) => set({ title: e.target.value })} /></label>
          <label className="ch-field">Розділ<select value={form.section} onChange={(e) => set({ section: e.target.value })}>{SECTIONS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        </div>
        <label className="ch-field">Фото
          <select value={form.image} onChange={(e) => set({ image: e.target.value })}>
            <option value="">Без фото</option>
            <option value="upload">Своє фото</option>
            {PICTURES.map(([id, name]) => <option key={id} value={`site:${id}`}>Картинка: {name}</option>)}
            {GAMES.map(([id, name]) => <option key={id} value={`game:${id}`}>Обкладинка: {name}</option>)}
          </select>
        </label>
        {form.image === 'upload' && <label className="ch-field">Файл<input type="file" accept="image/*" onChange={pick} /></label>}
        <label className="ch-field">Текст<textarea ref={area} rows="14" value={form.text} onChange={(e) => set({ text: e.target.value })} /></label>
        <p className="ch-hint"><button type="button" className="small-button" onClick={bold}>Жирний</button> <span>Посилання: [текст](https://адреса)</span> <span className={count > max ? 'ch-over' : ''}>{count} / {max}</span></p>
        <p className="ch-section">Кнопки під постом</p>
        <ul className="ch-buttons">
          {form.buttons.map((b, i) => (
            <li key={i}>
              <input aria-label="Назва кнопки під постом" value={b.label} maxLength="64" onChange={(e) => setButton(i, { label: e.target.value })} />
              <input aria-label="Посилання кнопки під постом" placeholder="https://" value={b.url} onChange={(e) => setButton(i, { url: e.target.value })} />
              <div className="ch-tools"><button type="button" className="small-button" aria-label={`Прибрати кнопку: ${b.label}`} onClick={() => set({ buttons: form.buttons.filter((_, n) => n !== i) })}>Прибрати</button></div>
            </li>
          ))}
        </ul>
        <div className="ch-tools">
          <button type="button" className="small-button" disabled={form.buttons.length >= 6} onClick={() => set({ buttons: [...form.buttons, { label: 'Відкрити', url: '' }] })}>+ Додати кнопку</button>
          <select className="ch-demo" aria-label="Додати кнопку демо" value="" disabled={form.buttons.length >= 6} onChange={(e) => set({ buttons: [...form.buttons, { label: '🎲 Спробувати гру', url: `https://funhost.app/demo/${e.target.value}` }] })}>
            <option value="">+ Кнопка демо гри…</option>
            {GAMES.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </div>
        {!post && <p className="pv-note">Кнопка на цей пост з’явиться в навігації сама, після кнопок того ж розділу.</p>}
        {error && <p className="form-message error" role="alert">{error}</p>}
      </div>
      <div className="ch-preview">
        <p className="pv-label">Вигляд у Telegram</p>
        <div className="tg-bubble">{src && <img src={src} alt="" />}<Rich text={form.text} /></div>
        {postRows(form.buttons).map((row, i) => <div className="tg-row" key={i}>{row.map((label, n) => <span className="tg-key" key={n}>{label}</span>)}</div>)}
        <p className="pv-note">Кнопка «Навігація» додається під кожен пост сама.</p>
      </div>
      <div className="modal-actions ch-wide">
        <button type="button" className="primary-button" disabled={busy || !ready || !data.channel} onClick={() => save(true)}>{post?.url ? 'Зберегти й оновити в каналі' : 'Зберегти й опублікувати'}</button>
        <button type="button" className="small-button" disabled={busy || !ready} onClick={() => save(false)}>Лише зберегти</button>
        <button type="button" className="small-button" onClick={onClose}>Закрити</button>
        {post && <button type="button" className="small-button" disabled={busy} onClick={() => onDelete(post)}>Видалити пост</button>}
      </div>
    </div>
  )
}

export function ChannelPanel() {
  const [active, setActive] = useState(CHANNELS[0][0])
  // Обидва канали лишаються на сторінці: перемикання вкладки не губить незбережений текст.
  return (
    <>
      <h1>Телеграм-канали</h1>
      <p className="page-intro">У кожного каналу свої пости й кнопки. Опубліковане змінюється на місці: посилання й закріплення лишаються.</p>
      <div className="filters" role="tablist" aria-label="Канал">
        {CHANNELS.map(([base, name]) => <button key={base} type="button" role="tab" aria-selected={active === base} aria-pressed={active === base} onClick={() => setActive(base)}>{name}</button>)}
      </div>
      {CHANNELS.map(([base]) => <div key={base} hidden={active !== base}><OneChannel base={base} /></div>)}
    </>
  )
}

function OneChannel({ base }) {
  const [data, setData] = useState(null)
  const [nav, setNavList] = useState([])
  const [navText, setNavBody] = useState('')
  const [dirty, setDirty] = useState(false)
  const [open, setOpen] = useState(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)

  function accept(next) { setData(next); setNavList(next.nav); setNavBody(next.navText); setDirty(false) }
  useEffect(() => {
    let alive = true
    api(base).then((r) => {
      if (!alive) return
      if (r.ok) { setData(r.data); setNavList(r.data.nav); setNavBody(r.data.navText) } else setMessage({ kind: 'error', text: r.data.error || 'Не вдалося завантажити' })
    })
    return () => { alive = false }
  }, [base])

  // Один запит: оновлює стан сторінки або кидає помилку з поясненням.
  async function step(path, options) {
    const r = await api(base + path, options)
    if (!r.ok) throw new Error(r.data.error || 'Не вдалося виконати')
    accept(r.data)
    return r.data
  }
  // Незбережені зміни кнопок зберігаємо перед будь-якою дією, щоб вони не загубилися.
  const keepNav = () => (dirty ? step('/nav', { method: 'PUT', body: { navText, nav } }) : null)
  async function perform(action, done) {
    setBusy(true); setMessage(null)
    try {
      await keepNav()
      const warning = await action()
      setMessage(warning ? { kind: 'error', text: warning } : { kind: 'success', text: done })
      return true
    } catch (e) { setMessage({ kind: 'error', text: e.message }); return false } finally { setBusy(false) }
  }
  const run = (path, options, done) => perform(async () => (await step(path, options)).warning, done)

  const saveNav = (publish) => perform(async () => (publish ? (await step('/nav/publish', { method: 'POST', body: {} })).warning : null), publish ? 'Навігацію в каналі оновлено.' : 'Збережено. У каналі поки що стара навігація.')
  const savePost = (id, body, publish) => perform(async () => {
    const saved = await step(id ? `/posts/${id}` : '/posts', { method: id ? 'PUT' : 'POST', body })
    setOpen(saved.savedId)
    if (!publish) return null
    return (await step(`/posts/${saved.savedId}/publish`, { method: 'POST', body: {} })).warning
  }, publish ? 'Готово: пост у каналі.' : 'Збережено. У каналі змін ще немає.')
  async function deletePost(post) {
    if (!window.confirm(`Видалити «${post.title}»${post.url ? ' тут і в каналі' : ''}? Повернути пост не можна.`)) return
    if (await run(`/posts/${post.id}`, { method: 'DELETE' }, 'Пост видалено.')) setOpen(null)
  }

  if (!data) return message ? <p className="form-message error" role="alert">{message.text}</p> : <p className="empty">Завантаження…</p>

  const waiting = data.posts.filter((p) => p.state !== 'published')
  const pending = waiting.length + (dirty || data.navState !== 'published' ? 1 : 0)
  async function publishAll() {
    if (!window.confirm(`Опублікувати в каналі «${data.channel.title}» усе, що ще не опубліковано? Постів: ${waiting.length}, плюс навігація.`)) return
    await perform(async () => {
      // Навігація перша: кнопка «Навігація» під кожним постом веде на неї. Наприкінці додаємо в неї нові пости.
      const first = await step('/nav/publish', { method: 'POST', body: {} })
      const warnings = first.warning ? [first.warning] : []
      // «Як купити» завжди йде останнім, щоб лишитися найнижчим постом у каналі.
      const list = first.posts.filter((p) => p.state !== 'published').sort((a, b) => (a.section === 'buy') - (b.section === 'buy'))
      for (const [i, p] of list.entries()) {
        setMessage({ kind: 'success', text: `Публікую ${i + 1} з ${list.length}: ${p.title}` })
        try { const r = await step(`/posts/${p.id}/publish`, { method: 'POST', body: { bulk: true } }); if (r.warning) warnings.push(r.warning) } catch (e) { throw new Error(`«${p.title}»: ${e.message}`, { cause: e }) }
      }
      const r = await step('/nav/publish', { method: 'POST', body: {} })
      if (r.warning) warnings.push(r.warning)
      return warnings.join(' ')
    }, 'Готово: усі пости в каналі, навігацію закріплено.')
  }

  return (
    <>
      <Connect data={data} run={run} busy={busy} />
      {data.channel && pending > 0 && <button type="button" className="primary-button ch-all" disabled={busy} onClick={publishAll}>Опублікувати все ({pending})</button>}
      {message && <p className={`form-message ch-message ${message.kind}`} role="status">{message.text}</p>}
      <NavEditor data={data} nav={nav} navText={navText} dirty={dirty} busy={busy} onSave={saveNav}
        setNav={(v) => { setNavList(v); setDirty(true) }} setNavText={(v) => { setNavBody(v); setDirty(true) }} />
      <section className="q-card">
        <h2>Пости</h2>
        <button type="button" className="small-button" onClick={() => setOpen(open === 'new' ? null : 'new')}>+ Новий пост</button>
        {open === 'new' && <PostEditor key="new" base={base} data={data} busy={busy} onSave={savePost} onClose={() => setOpen(null)} />}
        {SECTIONS.map(([id, name]) => {
          const posts = data.posts.filter((p) => p.section === id)
          return posts.length > 0 && (
            <div key={id}>
              <h3 className="ch-section">{name}</h3>
              <ul className="ch-posts">
                {posts.map((p) => (
                  <li key={p.id}>
                    <div className="ch-post">
                      <button type="button" className="ch-title" aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)}>{p.title}</button>
                      <small className={`ch-state ${p.state}`}>{STATE[p.state]}</small>
                      {p.url && <a href={p.url} target="_blank" rel="noreferrer">Відкрити</a>}
                    </div>
                    {open === p.id && <PostEditor key={p.id} base={base} post={p} data={data} busy={busy} onSave={savePost} onDelete={deletePost} onClose={() => setOpen(null)} />}
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </section>
    </>
  )
}
