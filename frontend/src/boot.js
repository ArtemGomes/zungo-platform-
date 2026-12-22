// Щоб після оновлення сторінки не блимав проміжний вигляд (запасні кольори, порожній каталог,
// текст для гостя), пам'ятаємо в браузері останній каталог, тему й ознаку «був увійшовши».
// Це лише підказка для першого кадру: свіжі дані з сервера завжди її замінюють.
const GAMES = 'funhost-games-v1'
const SIGNED_IN = 'funhost-signed-in'
const THEME = 'funhost-site-theme'

export function readCachedGames() {
  try {
    const games = JSON.parse(localStorage.getItem(GAMES))
    return Array.isArray(games) && games.every((g) => g && typeof g.id === 'string' && typeof g.name === 'string') ? games : []
  } catch { return [] }
}
export function saveCachedGames(games) {
  try { localStorage.setItem(GAMES, JSON.stringify(games)) } catch { /* Storage may be unavailable. */ }
}
export function wasSignedIn() {
  try { return localStorage.getItem(SIGNED_IN) === '1' } catch { return false }
}
export function saveSignedIn(yes) {
  try { if (yes) localStorage.setItem(SIGNED_IN, '1'); else localStorage.removeItem(SIGNED_IN) } catch { /* Storage may be unavailable. */ }
}
export function applySiteTheme(theme) {
  document.documentElement.dataset.siteTheme = theme
  try { localStorage.setItem(THEME, theme) } catch { /* Storage may be unavailable. */ }
}
// Викликається до першого рендера.
export function applyCachedTheme() {
  let theme = 'default'
  try { theme = localStorage.getItem(THEME) || 'default' } catch { /* Storage may be unavailable. */ }
  document.documentElement.dataset.siteTheme = theme
}
