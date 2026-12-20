import { useEffect, useState } from 'react'
import { api } from './api'
import { ideaGroups, themes, answerOptions, accentPresets, bgPresets, fontChoices, countdownChoices } from './quizIdeas'
import { themeVars } from './quizStyle'

const apiBase = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')
const letters = ['А', 'Б', 'В', 'Г']
const blankQuestion = () => ({ text: '', options: ['', '', '', ''], correct: 0, allCorrect: false, imageId: null })
const blankQuiz = () => ({ id: null, title: '', caption: '', theme: 'club', style: {}, answerSeconds: 20, isPublic: false, questions: [blankQuestion()] })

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

// Живий приклад: так гості побачать екран гри з обраним оформленням.
function QuizPreview({ quiz }) {
  const [view, setView] = useState('question')
  const q = quiz.questions.find((x) => x.text.trim()) || quiz.questions[0]
  const opts = (q?.options || []).map((o, i) => o.trim() || `Варіант ${letters[i]}`)
  const shown = opts.length >= 2 ? opts : ['Так', 'Ні']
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
          <div className="pv-q">
            <div className="pv-top"><span>Питання 1 з {quiz.questions.length}</span><span>{quiz.answerSeconds} с</span></div>
            <div className="pv-bar"><i /></div>
            <p className="pv-text">{q?.text.trim() || 'Тут буде текст запитання?'}</p>
            <div className="pv-opts" data-n={shown.length}>
              {shown.map((o, i) => <div key={i} className={`pv-opt o${i + 1} ${i === (q?.correct ?? 0) ? 'ok' : ''}`}><b>{letters[i]}</b><span>{o}</span></div>)}
            </div>
          </div>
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

  const setStyle = (patch) => setQuiz((q) => ({ ...q, style: Object.fromEntries(Object.entries({ ...q.style, ...patch }).filter(([, v]) => v !== undefined)) }))
  const setCount = (i, n) => setQuiz((q) => ({ ...q, questions: q.questions.map((x, k) => {
    if (k !== i) return x
    const options = Array.from({ length: n }, (_, m) => x.options[m] || '')
    return { ...x, options, correct: Math.min(x.correct, n - 1) }
  }) }))
  const setQuestion = (i, patch) => setQuiz((q) => ({ ...q, questions: q.questions.map((x, k) => (k === i ? { ...x, ...patch } : x)) }))
  const setOption = (i, j, value) => setQuiz((q) => ({ ...q, questions: q.questions.map((x, k) => (k === i ? { ...x, options: x.options.map((o, m) => (m === j ? value : o)) } : x)) }))
  const addQuestion = (text = '') => setQuiz((q) => (q.questions.length >= 20 ? q : { ...q, questions: [...q.questions, { ...blankQuestion(), text }] }))
  const removeQuestion = (i) => setQuiz((q) => ({ ...q, questions: q.questions.filter((_, k) => k !== i) }))

  function validate(q) {
    if (!q.title.trim()) return 'Впишіть назву вікторини.'
    if (q.questions.length === 0) return 'Додайте хоча б одне запитання.'
    const bad = q.questions.findIndex((x) => !x.text.trim() || x.options.some((o) => !o.trim()))
    return bad >= 0 ? `Заповніть запитання й усі чотири варіанти відповіді (запитання ${bad + 1}).` : ''
  }

  async function save(current = quiz, note = 'Збережено.') {
    const problem = validate(current)
    if (problem) return setMessage({ text: problem, ok: false })
    setBusy(true)
    const body = { title: current.title, caption: current.caption, theme: current.theme, answerSeconds: current.answerSeconds, style: current.style || {}, isPublic: !!current.isPublic, questions: current.questions }
    const result = current.id ? await api(`/api/quizzes/${current.id}`, { method: 'PUT', body }) : await api('/api/quizzes', { method: 'POST', body })
    setBusy(false)
    if (!result.ok) return setMessage({ text: result.data.error || 'Не вдалося зберегти.', ok: false })
    setQuiz(result.data.quiz)
    setMessage({ text: note, ok: true })
    onSaved()
  }

  async function uploadImage(i, file) {
    if (!file || !quiz.id) return
    setBusy(true)
    try {
      const blob = await compress(file)
      if (!blob) throw new Error('Картинка завелика, оберіть меншу.')
      const response = await fetch(`${apiBase}/api/quizzes/${quiz.id}/images`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'image/jpeg' }, body: blob })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'Не вдалося завантажити картинку.')
      const next = { ...quiz, questions: quiz.questions.map((x, k) => (k === i ? { ...x, imageId: data.imageId } : x)) }
      setQuiz(next)
      setBusy(false)
      if (validate(next)) setMessage({ text: 'Картинку додано. Заповніть решту й натисніть «Зберегти».', ok: true })
      else await save(next, 'Картинку додано й збережено.')
      return
    } catch (error) {
      setMessage({ text: error.message || 'Не вдалося завантажити картинку.', ok: false })
    }
    setBusy(false)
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

      <section className="q-card">
        <h2>Запитання <small>({quiz.questions.length} з 20)</small></h2>
        <p className="page-intro">Впишіть запитання й від двох до чотирьох варіантів. Правильний позначте колом ліворуч.</p>
        {quiz.questions.map((q, i) => (
          <div className="q-item" key={i}>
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
              {q.imageId && <><img src={`${apiBase}/api/quizzes/images/${q.imageId}`} alt="" /><button className="text-button" type="button" onClick={() => setQuestion(i, { imageId: null })}>Прибрати картинку</button></>}
              {!q.imageId && (quiz.id
                ? <label className="small-button q-upload">Додати картинку<input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={busy} onChange={(e) => { uploadImage(i, e.target.files[0]); e.target.value = '' }} /></label>
                : <span className="q-hint">Картинки можна додати після першого збереження.</span>)}
            </div>
          </div>
        ))}
        <button className="small-button" type="button" disabled={quiz.questions.length >= 20} onClick={() => addQuestion()}>+ Додати запитання</button>
      </section>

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
