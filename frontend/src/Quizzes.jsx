import { useEffect, useState } from 'react'
import { api } from './api'
import { ideaGroups, themes, answerOptions, accentPresets, bgPresets, fontChoices, countdownChoices } from './quizIdeas'
import { themeVars } from './quizStyle'

const apiBase = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')
const letters = ['А', 'Б', 'В', 'Г']
const blankQuestion = () => ({ text: '', options: ['', '', '', ''], correct: 0, allCorrect: false, imageId: null })
const blankQuiz = () => ({ id: null, title: '', caption: '', theme: 'club', style: {}, answerSeconds: 20, isPublic: false, questions: [blankQuestion()] })

// Сторінка дозволяє картинки лише зі свого сервера та data:, тому для показу до збереження беремо data-адресу, а не blob:.
const toDataUrl = (blob) => new Promise((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.readAsDataURL(blob) })

// Стискає картинку в браузері: до 1280 пікселів, JPEG до ~280 КБ.
async function compress(file) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  for (const quality of [0.85, 0.75, 0.65, 0.55, 0.45]) {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
    if (blob && blob.size <= 280 * 1024) return blob
  }
  return null
}

const imageSrc = (q) => (q?.pending ? q.pending.url : q?.imageId ? `${apiBase}/api/quizzes/images/${q.imageId}` : '')
const shownOptions = (q) => {
  const opts = (q?.options || []).map((o, i) => o.trim() || `Варіант ${letters[i]}`)
  return opts.length >= 2 ? opts : ['Так', 'Ні']
}

// Екран запитання таким, яким його побачать гості на великому екрані.
function QuestionView({ quiz, q, num }) {
  const shown = shownOptions(q)
  const src = imageSrc(q)
  return (
    <div className={`pv-q ${src ? 'has-img' : ''}`}>
      <div className="pv-top"><span>Питання {num} з {quiz.questions.length}</span><span>{quiz.answerSeconds} с</span></div>
      <div className="pv-bar"><i /></div>
      {src && <img className="pv-img" src={src} alt="" />}
      <p className="pv-text">{q?.text.trim() || 'Тут буде текст запитання?'}</p>
      <div className="pv-opts" data-n={shown.length}>
        {shown.map((o, i) => <div key={i} className={`pv-opt o${i + 1} ${i === (q?.correct ?? 0) || q?.allCorrect ? 'ok' : ''}`}><b>{letters[i]}</b><span>{o}</span></div>)}
      </div>
    </div>
  )
}

// Панель праворуч від запитань: показує запитання, яке зараз редагується, на екрані й на телефоні.
function LivePreview({ quiz, index }) {
  const [view, setView] = useState('screen')
  const q = quiz.questions[index] || quiz.questions[0]
  const shown = shownOptions(q)
  return (
    <div className="pv-wrap">
      <div className="filters pv-tabs">
        {[['screen', 'Великий екран'], ['phone', 'Телефон']].map(([id, name]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>{name}</button>)}
      </div>
      <p className="pv-label">Приклад: запитання {Math.min(index, quiz.questions.length - 1) + 1}</p>
      {view === 'screen' ? (
        <div className="pv" style={themeVars(quiz.theme, quiz.style)}><QuestionView quiz={quiz} q={q} num={Math.min(index, quiz.questions.length - 1) + 1} /></div>
      ) : (
        <div className="ph-frame">
          <div className="ph" style={themeVars(quiz.theme, quiz.style)}>
            <div className="ph-top"><span>Питання {Math.min(index, quiz.questions.length - 1) + 1} з {quiz.questions.length}</span><span>{quiz.answerSeconds} с</span></div>
            <div className="ph-bar"><i /></div>
            <div className="ph-grid" data-n={shown.length}>
              {shown.map((o, i) => <div key={i} className={`ph-ans o${i + 1}`}><b>{letters[i]}</b><span>{o}</span></div>)}
            </div>
          </div>
        </div>
      )}
      <p className="pv-note">{view === 'phone' ? 'На телефоні гравця картинки немає, вона показується лише на великому екрані.' : 'Так це побачать гості на великому екрані.'}</p>
    </div>
  )
}

function QuizPreview({ quiz }) {
  const [view, setView] = useState('question')
  const qi = Math.max(0, quiz.questions.findIndex((x) => x.text.trim()))
  const q = quiz.questions[qi]
  const cd = quiz.style?.countdown ?? 3
  return (
    <div className="pv-wrap">
      <div className="filters pv-tabs">
        {[['countdown', 'Відлік'], ['question', 'Питання'], ['podium', 'Переможці']].map(([id, name]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>{name}</button>)}
      </div>
      <div className="pv" style={themeVars(quiz.theme, quiz.style)}>
        {view === 'countdown' && (
          <div className="pv-center"><p className="pv-cap">{quiz.caption || quiz.title || 'Назва вашого свята'}</p><div className="pv-num">{cd || 3}</div><p className="pv-sub">Питання 1 з {quiz.questions.length}</p>{cd === 0 && <p className="pv-sub">(відлік вимкнено)</p>}</div>
        )}
        {view === 'question' && (
          <QuestionView quiz={quiz} q={q} num={qi + 1} />
        )}
        {view === 'podium' && (
          <div className="pv-center">
            <p className="pv-cap">ПЕРЕМОЖЦІ</p>
            <div className="pv-pod">
              {[['🦊', 'Олена', '2', '66%'], ['🐼', 'Макс', '1', '100%'], ['🐸', 'Іра', '3', '46%']].map(([a, n, p, h]) => <div key={p} className={`pv-step ${p === '1' ? 'first' : ''}`} style={{ height: h }}><span className="pv-av">{a}</span><strong>{n}</strong><em>{p}</em></div>)}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function ColorRow({ label, value, presets, onChange }) {
  return (
    <div className="q-field">{label}
      <div className="swatches">
        {presets.map((c) => <button key={c} type="button" className="swatch" style={{ background: c }} aria-label={c} aria-pressed={value === c} onClick={() => onChange(c)} />)}
        <input type="color" value={value || presets[0]} onChange={(e) => onChange(e.target.value)} aria-label={`${label}: свій колір`} />
        {value && <button className="text-button" type="button" onClick={() => onChange(undefined)}>Скинути</button>}
      </div>
    </div>
  )
}

function QuizEditor({ initial, onClose, onSaved }) {
  const [quiz, setQuiz] = useState(initial)
  const [message, setMessage] = useState({ text: '', ok: false })
  const [busy, setBusy] = useState(false)
  const [ideaTab, setIdeaTab] = useState(0)
  const [active, setActive] = useState(0)

  const setStyle = (patch) => setQuiz((q) => ({ ...q, style: Object.fromEntries(Object.entries({ ...q.style, ...patch }).filter(([, v]) => v !== undefined)) }))
  const setCount = (i, n) => setQuiz((q) => ({ ...q, questions: q.questions.map((x, k) => {
    if (k !== i) return x
    const options = Array.from({ length: n }, (_, m) => x.options[m] || '')
    return { ...x, options, correct: Math.min(x.correct, n - 1) }
  }) }))
  const setQuestion = (i, patch) => setQuiz((q) => ({ ...q, questions: q.questions.map((x, k) => (k === i ? { ...x, ...patch } : x)) }))
  const setOption = (i, j, value) => setQuiz((q) => ({ ...q, questions: q.questions.map((x, k) => (k === i ? { ...x, options: x.options.map((o, m) => (m === j ? value : o)) } : x)) }))
  const addQuestion = (text = '') => setQuiz((q) => (q.questions.length >= 20 ? q : { ...q, questions: [...q.questions, { ...blankQuestion(), text }] }))
  const removeQuestion = (i) => { setQuiz((q) => ({ ...q, questions: q.questions.filter((_, k) => k !== i) })); setActive((a) => Math.max(0, a > i ? a - 1 : a)) }

  function validate(q) {
    if (!q.title.trim()) return 'Впишіть назву вікторини.'
    if (q.questions.length === 0) return 'Додайте хоча б одне запитання.'
    const bad = q.questions.findIndex((x) => !x.text.trim() || x.options.some((o) => !o.trim()))
    return bad >= 0 ? `Заповніть запитання й усі чотири варіанти відповіді (запитання ${bad + 1}).` : ''
  }

  // Картинки лишаються в браузері й завантажуються під час збереження, тому їх можна додавати до першого збереження.
  async function pickImage(i, file) {
    if (!file) return
    setBusy(true)
    try {
      const blob = await compress(file)
      if (!blob) throw new Error('Картинка завелика, оберіть меншу.')
      setQuestion(i, { imageId: null, pending: { blob, url: await toDataUrl(blob) } })
      setMessage({ text: 'Картинку додано. Вона збережеться разом із вікториною.', ok: true })
    } catch (error) {
      setMessage({ text: error.message || 'Не вдалося обробити картинку.', ok: false })
    }
    setBusy(false)
  }

  async function save(current = quiz, note = 'Збережено.') {
    const problem = validate(current)
    if (problem) return setMessage({ text: problem, ok: false })
    setBusy(true)
    const clean = (ids = {}) => current.questions.map((q, i) => ({ text: q.text, options: q.options, correct: q.correct, allCorrect: !!q.allCorrect, imageId: ids[i] ?? q.imageId ?? null }))
    const payload = (ids) => ({ title: current.title, caption: current.caption, theme: current.theme, answerSeconds: current.answerSeconds, style: current.style || {}, isPublic: !!current.isPublic, questions: clean(ids) })
    const put = (id, ids) => api(`/api/quizzes/${id}`, { method: 'PUT', body: payload(ids) })
    let result = current.id ? await put(current.id) : await api('/api/quizzes', { method: 'POST', body: payload() })
    if (!result.ok) { setBusy(false); return setMessage({ text: result.data.error || 'Не вдалося зберегти.', ok: false }) }
    const saved = result.data.quiz
    const pendingIdx = current.questions.map((q, i) => (q.pending ? i : -1)).filter((i) => i >= 0)
    if (pendingIdx.length) {
      const ids = {}
      for (const i of pendingIdx) {
        const response = await fetch(`${apiBase}/api/quizzes/${saved.id}/images`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'image/jpeg' }, body: current.questions[i].pending.blob }).catch(() => null)
        const data = response ? await response.json().catch(() => ({})) : {}
        if (!response || !response.ok) {
          // Вікторину вже збережено; картинки лишаємо в редакторі, щоб повторити.
          setQuiz({ ...saved, questions: saved.questions.map((q, k) => ({ ...q, pending: current.questions[k]?.pending || null })) })
          setBusy(false); onSaved()
          return setMessage({ text: `Вікторину збережено, але картинку до запитання ${i + 1} не вдалося завантажити${data.error ? ': ' + data.error : ''}. Натисніть «Зберегти» ще раз.`, ok: false })
        }
        ids[i] = data.imageId
      }
      result = await put(saved.id, ids)
      if (!result.ok) { setBusy(false); return setMessage({ text: result.data.error || 'Не вдалося зберегти картинки.', ok: false }) }
    }
    setBusy(false)
    setQuiz(result.data.quiz)
    setMessage({ text: note, ok: true })
    onSaved()
  }

  return (
    <div className="quiz-editor">
      <button className="text-button" type="button" onClick={onClose}>← До бібліотеки вікторин</button>
      <h1>{quiz.id ? 'Редагування вікторини' : 'Нова вікторина'}</h1>

      <section className="q-card">
        <h2>Основне</h2>
        <label className="q-field">Назва
          <input value={quiz.title} maxLength={60} onChange={(e) => setQuiz({ ...quiz, title: e.target.value })} placeholder="Наприклад, Новорічний корпоратив" />
        </label>
        <label className="q-field">Підпис на екрані (можна лишити порожнім)
          <input value={quiz.caption} maxLength={80} onChange={(e) => setQuiz({ ...quiz, caption: e.target.value })} placeholder="Новорічний корпоратив Ромашки" />
        </label>
        <div className="q-field">Хто бачить цю вікторину
          <div className="visibility-picker">
            <button type="button" className="theme-card" aria-pressed={!quiz.isPublic} onClick={() => setQuiz({ ...quiz, isPublic: false })}>
              <strong>🔒 Приватна</strong><span>Бачите лише ви.</span>
            </button>
            <button type="button" className="theme-card" aria-pressed={!!quiz.isPublic} onClick={() => setQuiz({ ...quiz, isPublic: true })}>
              <strong>🌍 Публічна</strong><span>З’явиться в бібліотеці — інші зможуть скопіювати собі (відповіді теж). Потрібна підтверджена пошта.</span>
            </button>
          </div>
        </div>
        <label className="q-field q-inline">Час на відповідь
          <select value={quiz.answerSeconds} onChange={(e) => setQuiz({ ...quiz, answerSeconds: Number(e.target.value) })}>
            {answerOptions.map((s) => <option key={s} value={s}>{s} секунд</option>)}
          </select>
        </label>
      </section>

      <section className="q-card">
        <h2>Оформлення</h2>
        <p className="page-intro">Праворуч видно, як це буде на екрані. Усе можна міняти й підлаштувати під ваше свято.</p>
        <div className="style-grid">
          <div className="style-controls">
            <div className="q-field">Основа
              <div className="theme-picker">
                {themes.map((t) => (
                  <button key={t.id} type="button" className={`theme-card theme-${t.id}`} aria-pressed={quiz.theme === t.id} onClick={() => setQuiz({ ...quiz, theme: t.id, style: { ...quiz.style, accent: undefined, bg: undefined } })}>
                    <strong>{t.name}</strong><span>{t.text}</span>
                  </button>
                ))}
              </div>
            </div>
            <ColorRow label="Колір акценту (кнопки, таймер, цифри)" value={quiz.style?.accent} presets={accentPresets} onChange={(c) => setStyle({ accent: c })} />
            <ColorRow label="Колір фону" value={quiz.style?.bg} presets={bgPresets} onChange={(c) => setStyle({ bg: c })} />
            <div className="q-field">Шрифт
              <div className="theme-picker">
                {fontChoices.map((f) => <button key={f.id} type="button" className="theme-card" aria-pressed={(quiz.style?.font || 'modern') === f.id} onClick={() => setStyle({ font: f.id })}><strong>{f.name}</strong><span>{f.text}</span></button>)}
              </div>
            </div>
            <div className="q-field">Відлік перед питанням
              <div className="filters">
                {countdownChoices.map((c) => <button key={c.id} type="button" aria-pressed={(quiz.style?.countdown ?? 3) === c.id} onClick={() => setStyle({ countdown: c.id })}>{c.name}</button>)}
              </div>
            </div>
          </div>
          <QuizPreview quiz={quiz} />
        </div>
      </section>

      <div className="q-split">
      <section className="q-card">
        <h2>Запитання <small>({quiz.questions.length} з 20)</small></h2>
        <p className="page-intro">Впишіть запитання й від двох до чотирьох варіантів. Правильний позначте колом ліворуч.</p>
        {quiz.questions.map((q, i) => (
          <div className={`q-item ${i === Math.min(active, quiz.questions.length - 1) ? 'active' : ''}`} key={i} onFocusCapture={() => setActive(i)} onClick={() => setActive(i)}>
            <div className="q-head">
              <span className="q-num">{i + 1}</span>
              <textarea value={q.text} maxLength={200} rows={2} onChange={(e) => setQuestion(i, { text: e.target.value })} placeholder="Текст запитання" aria-label={`Запитання ${i + 1}`} />
              <button className="small-button" type="button" onClick={() => removeQuestion(i)} aria-label={`Видалити запитання ${i + 1}`}>×</button>
            </div>
            <div className="q-options">
              {q.options.map((o, j) => (
                <label key={j} className={`q-opt ${q.allCorrect || q.correct === j ? 'right' : ''}`}>
                  <input type="radio" name={`c${i}`} checked={q.correct === j} disabled={q.allCorrect} onChange={() => setQuestion(i, { correct: j })} aria-label={`Правильна відповідь ${letters[j]}`} />
                  <span className="q-letter">{letters[j]}</span>
                  <input value={o} maxLength={80} onChange={(e) => setOption(i, j, e.target.value)} placeholder={`Варіант ${letters[j]}`} aria-label={`Запитання ${i + 1}, варіант ${letters[j]}`} />
                </label>
              ))}
            </div>
            <div className="q-count">Варіантів відповіді:
              {[2, 3, 4].map((n) => <button key={n} type="button" aria-pressed={q.options.length === n} onClick={() => setCount(i, n)}>{n}</button>)}
            </div>
            <label className="q-check"><input type="checkbox" checked={q.allCorrect} onChange={(e) => setQuestion(i, { allCorrect: e.target.checked })} /> Усі варіанти правильні (жартівливе запитання)</label>
            <div className="q-image">
              {imageSrc(q) && <><img src={imageSrc(q)} alt="" /><button className="text-button" type="button" onClick={() => setQuestion(i, { imageId: null, pending: null })}>Прибрати картинку</button></>}
              {!imageSrc(q) && <label className="small-button q-upload">Додати картинку<input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={busy} onChange={(e) => { pickImage(i, e.target.files[0]); e.target.value = '' }} /></label>}
            </div>
          </div>
        ))}
        <button className="small-button" type="button" disabled={quiz.questions.length >= 20} onClick={() => addQuestion()}>+ Додати запитання</button>
      </section>
      <aside className="q-live"><LivePreview quiz={quiz} index={active} /></aside>
      </div>

      <section className="q-card">
        <h2>Ідеї запитань</h2>
        <p className="page-intro">Натисніть на ідею, і вона з’явиться в списку. Лишиться вписати варіанти відповіді.</p>
        <div className="filters">
          {ideaGroups.map((g, i) => <button key={g.name} type="button" aria-pressed={ideaTab === i} onClick={() => setIdeaTab(i)}>{g.name}</button>)}
        </div>
        <div className="idea-list">
          {ideaGroups[ideaTab].items.map((text) => <button key={text} type="button" className="idea" onClick={() => addQuestion(text)}>+ {text}</button>)}
        </div>
        <ul className="q-tips">
          <li>Правильну відповідь дізнайтеся заздалегідь у замовника.</li>
          <li>Неправильні варіанти робіть схожими на правду, один можна смішним.</li>
          <li>8–10 запитань вистачає на 10–15 хвилин гри.</li>
        </ul>
      </section>

      {message.text && <p className={message.ok ? 'form-message ok' : 'form-message'} role="status">{message.text}</p>}
      <div className="q-actions">
        <button className="primary-button" type="button" disabled={busy} onClick={() => save()}>{busy ? 'Зачекайте…' : 'Зберегти'}</button>
        {quiz.id && <a className="small-button" href={`/games/evening-quiz/host.html?quiz=${quiz.id}`}>Запустити гру →</a>}
      </div>
    </div>
  )
}

const LIBRARY = '/games/evening-quiz/host.html'

// Лише редактор вікторини. Бібліотека (список, опубліковані, запуск) живе на сторінці запуску гри.
export function QuizzesPage() {
  const params = new URLSearchParams(window.location.hash.split('?')[1] || '')
  const editId = params.get('edit')
  const [editing, setEditing] = useState(() => (params.get('new') ? blankQuiz() : null))
  const [error, setError] = useState('')
  const hasTarget = Boolean(editing || editId)

  useEffect(() => {
    if (!hasTarget) { window.location.replace(LIBRARY); return }
    if (editId) {
      api(`/api/quizzes/${editId}`).then((result) => {
        if (result.ok) setEditing(result.data.quiz)
        else setError(result.data.error || 'Не вдалося відкрити вікторину.')
      })
    }
  }, [hasTarget, editId])

  if (error) return <main className="cabinet quizzes"><p className="form-message" role="status">{error}</p><a className="text-button" href={LIBRARY}>← До бібліотеки вікторин</a></main>
  if (!editing) return <main className="cabinet quizzes"><p className="empty">Завантаження…</p></main>
  return <main className="cabinet quizzes"><QuizEditor key={editing.id || 'new'} initial={editing} onClose={() => { window.location.href = LIBRARY }} onSaved={() => {}} /></main>
}
