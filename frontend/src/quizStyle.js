// Оформлення вікторини для живого прикладу в редакторі. Ті самі правила: frontend/public/games/_shared/quiz-style.js.
const base = {
  club: { '--bg': '#0b0716', '--card': '#1a1330', '--line': '#33285a', '--text': '#f4efff', '--muted': '#a79cc9', '--accent': '#ff4fd8', '--accent-text': '#1a0716', '--glow': '0 0 40px #ff4fd855', '--o1': '#ff4fd8', '--o2': '#6c5cff', '--o3': '#18c5b6', '--o4': '#ffb02e', '--ok': '#3ddc84' },
  party: { '--bg': '#fbf3e4', '--card': '#fffdf7', '--line': '#e5d3ae', '--text': '#2b2118', '--muted': '#85715a', '--accent': '#c8902e', '--accent-text': '#ffffff', '--glow': '0 6px 30px #c8902e33', '--o1': '#e4572e', '--o2': '#2e86ab', '--o3': '#3fa34d', '--o4': '#c8902e', '--ok': '#2e9e57' },
  newyear: { '--bg': '#0a1b3a', '--card': '#14305e', '--line': '#2f5a9a', '--text': '#f3f8ff', '--muted': '#a9c4e6', '--accent': '#ffd166', '--accent-text': '#1a1000', '--glow': '0 0 40px #ffd16655', '--o1': '#e5484d', '--o2': '#3a86ff', '--o3': '#2fbf71', '--o4': '#ffc233', '--ok': '#4be38a' },
  class: { '--bg': '#1f3a2e', '--card': '#2a4a3b', '--line': '#456b58', '--text': '#f2f5ee', '--muted': '#b4cbbd', '--accent': '#f4e285', '--accent-text': '#1f3a2e', '--glow': 'none', '--o1': '#f4a261', '--o2': '#8ecae6', '--o3': '#b7e4a1', '--o4': '#f28482', '--ok': '#9be39b' },
}
const fonts = {
  modern: ['"Unbounded","Arial Black",Impact,sans-serif', '"Onest",system-ui,Arial,sans-serif'],
  classic: ['"Playfair Display",Georgia,serif', '"Onest",system-ui,Arial,sans-serif'],
  fun: ['"Fredoka","Arial Rounded MT Bold",sans-serif', '"Fredoka","Arial Rounded MT Bold",sans-serif'],
}
const HEX = /^#[0-9a-fA-F]{6}$/
function lum(hex) {
  const n = parseInt(hex.slice(1), 16)
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
export function themeVars(theme, style = {}) {
  const v = { ...(base[theme] || base.club) }
  const f = fonts.modern
  v['--display'] = f[0]; v['--body'] = f[1]
  if (HEX.test(style.bg || '')) {
    v['--bg'] = style.bg
    v['--text'] = lum(style.bg) < 0.4 ? '#f4efff' : '#2b2118'
    v['--card'] = 'color-mix(in srgb,var(--text) 9%,var(--bg))'
    v['--line'] = 'color-mix(in srgb,var(--text) 20%,var(--bg))'
    v['--muted'] = 'color-mix(in srgb,var(--text) 62%,var(--bg))'
  }
  if (HEX.test(style.accent || '')) {
    v['--accent'] = style.accent
    v['--accent-text'] = lum(style.accent) > 0.45 ? '#1a1a1a' : '#ffffff'
    v['--glow'] = `0 0 40px ${style.accent}55`
  }
  return v
}
