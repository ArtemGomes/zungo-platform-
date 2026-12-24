const apiBase = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')

const OFFLINE = 'Не вдалося з’єднатися із сервером. Перевірте інтернет і спробуйте ще раз.'
const IN_APP = /Instagram|FBAN|FBAV|Threads|TikTok|musical_ly/i
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Сервер доступний, а форма не надсилається: підказуємо інший браузер. Інакше річ у зв'язку.
async function explainFailure() {
  try {
    const health = await fetch(`${apiBase}/api/health`, { cache: 'no-store' })
    if (!health.ok) return OFFLINE
  } catch { return OFFLINE }
  return IN_APP.test(navigator.userAgent)
    ? 'Браузер усередині застосунку не зміг надіслати форму. Відкрийте funhost.app у Safari або Chrome і спробуйте там.'
    : 'Браузер не зміг надіслати форму. Оновіть сторінку або відкрийте funhost.app в іншому браузері.'
}

// Small wrapper around fetch: always sends the session cookie and never throws.
// retry: Safari й вбудовані браузери на iPhone не повторюють POST, якщо з'єднання обірвалося, тож повторюємо самі.
// Вмикати лише там, де повторний запит безпечний (вхід, реєстрація, листи), і не для оплат чи промокодів.
export async function api(path, { method = 'GET', body, retry = false } = {}) {
  const options = {
    method,
    credentials: 'include',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  }
  for (const wait of retry ? [700, 2000, null] : [null]) {
    try {
      const response = await fetch(`${apiBase}${path}`, options)
      if (wait !== null && response.status === 503) { await pause(wait); continue } // база ожила: наступна спроба вдасться
      const data = await response.json().catch(() => ({}))
      return { ok: response.ok, status: response.status, data }
    } catch {
      if (wait !== null) await pause(wait)
    }
  }
  return { ok: false, status: 0, data: { error: retry ? await explainFailure() : OFFLINE } }
}
