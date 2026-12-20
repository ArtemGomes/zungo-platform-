const apiBase = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')

// Small wrapper around fetch: always sends the session cookie and never throws.
export async function api(path, { method = 'GET', body } = {}) {
  try {
    const response = await fetch(`${apiBase}${path}`, {
      method,
      credentials: 'include',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
    const data = await response.json().catch(() => ({}))
    return { ok: response.ok, status: response.status, data }
  } catch {
    return { ok: false, status: 0, data: { error: 'Не вдалося з’єднатися із сервером. Спробуйте пізніше.' } }
  }
}
