// QR-код малює той самий скрипт, що й у іграх; завантажуємо його лише там, де він потрібен.
let loading
function loadQr() {
  if (window.qrcode) return Promise.resolve()
  loading ||= new Promise((ok, fail) => {
    const s = document.createElement('script')
    s.src = '/games/_shared/qrcode.js'; s.onload = ok; s.onerror = () => { loading = null; fail(new Error('qr')) }
    document.head.append(s)
  })
  return loading
}

// PNG близько 1000 пікселів із білим полем, як data-URI.
export async function qrPng(url) {
  await loadQr()
  const q = window.qrcode(0, 'M'); q.addData(url); q.make()
  const n = q.getModuleCount(), cell = Math.floor(1000 / (n + 8)), size = cell * (n + 8)
  const c = document.createElement('canvas'); c.width = c.height = size
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, size, size); x.fillStyle = '#000'
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect((k + 4) * cell, (r + 4) * cell, cell, cell)
  return c.toDataURL('image/png')
}

export function downloadFile(href, name) {
  const a = document.createElement('a'); a.href = href; a.download = name; a.click()
}
