export function readLang() {
  try { return localStorage.getItem('funhost-lang') === 'en' ? 'en' : 'uk' } catch { return 'uk' }
}
export function saveLang(lang) {
  try { localStorage.setItem('funhost-lang', lang) } catch { /* Storage may be unavailable. */ }
}
