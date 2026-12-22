// Розрахунок часу таймінгу. Час — хвилини від півночі дня свята; після півночі йде далі (00:30 → 1470).
const DAY = 1440

// Зафіксований час доби найближчий до того, де програма вже перебуває (щоб 00:30 після 23:50 було «наступного дня»).
const near = (clock, ref) => { let t = clock; while (ref != null && t < ref - DAY / 2) t += DAY; return t }

// Для кожного блоку: from/to (null — невідомо), gap — вільні хвилини перед ним, over — на скільки хвилин накладається на попередній.
export function schedule(blocks) {
  const rows = []
  let ref = null
  let cursor = null
  blocks.forEach((b) => {
    const from = b.start != null ? near(b.start, ref) : cursor
    const row = { from, to: null, gap: 0, over: 0 }
    if (from != null) {
      const prev = rows.at(-1)
      if (prev?.from != null && prev.to == null) prev.to = Math.max(prev.from, from) // тривалість не вказана: до початку цього
      if (cursor != null) { row.gap = Math.max(0, from - cursor); row.over = Math.max(0, cursor - from) }
      if (b.dur != null) row.to = from + b.dur
      ref = Math.max(ref ?? from, from)
    }
    cursor = row.to
    rows.push(row)
  })
  return rows
}
// Час пункту всередині блоку: out — не потрапляє в межі блоку.
export function itemTime(time, row) {
  if (time == null) return null
  const at = near(time, row.from)
  return { at, out: row.from != null && (at < row.from || (row.to != null && at > row.to)) }
}
export const hhmm = (m) => { const t = ((m % DAY) + DAY) % DAY; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}` }
// Приймає 13:30, 13.30, 1330, 9:05, 9. Інакше null.
export function parseTime(s) {
  const m = /^(\d{1,2})(?:[:.,\s-]?(\d{2}))?$/.exec((s || '').trim())
  return m && m[1] < 24 && (m[2] || 0) < 60 ? m[1] * 60 + Number(m[2] || 0) : null
}

// Перший блок завжди має початок: після перестановки чи видалення новий перший переймає його.
export function keepStart(before, after) {
  const start = before[0]?.start
  if (!after.length || start == null || after[0].start != null) return after
  return after.map((b, i) => (i === 0 ? { ...b, start } : b.id === before[0].id ? { ...b, start: null } : b))
}

// Дати: рядки РРРР-ММ-ДД у місцевому часі.
export const toDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
export const toIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return toIso(d) }
export const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 86400000)

// Де ми зараз: { day, now } — день, чия програма триває, і хвилини від його півночі (для ночі після свята > 1440).
export function whereNow(date, days, at = new Date()) {
  for (let i = 0; i < days.length; i++) {
    const now = Math.floor((at - toDate(addDays(date, i))) / 60000)
    const rows = schedule(days[i].blocks).filter((r) => r.from != null)
    if (!rows.length || now < 0) continue
    const last = rows.at(-1)
    if (now < Math.max(DAY, last.to ?? last.from + 60)) {
      // Перші години нової доби належать попередньому дню лише доти, доки там іде програма.
      return { day: i, now }
    }
  }
  return null
}
