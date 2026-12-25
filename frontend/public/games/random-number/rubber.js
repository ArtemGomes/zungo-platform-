// Гумові цифри: барабани на весь екран, цифри розтягуються до країв
class Rubber {
  constructor(cv) { this.cv = cv; this.g = cv.getContext('2d'); this.t = 9; this.cols = [] }
  resize(w, h, d) { this.w = w; this.h = h; this.d = d; this.cv.width = w * d; this.cv.height = h * d }
  setPal(p) {
    this.pal = p; const all = [p.bg, ...p.c]
    // для кожного барабана пара з найбільшою різницею, але сусідні барабани різні
    const pairs = []
    all.forEach((a, i) => all.forEach((b, j) => { if (i < j) pairs.push([a, b, NumberColors.contrast(a, b)]) }))
    const good = pairs.filter(q => q[2] > 3).sort((a, b) => b[2] - a[2]), out = []
    while (out.length < 4 && good.length) {
      const prev = out[out.length - 1], other = q => q[0] === p.bg ? q[1] : q[0], f = good.findIndex(q => !prev || !out.some(o => o.includes(other(q)))), i = Math.max(0, f)
      const q = good.splice(i, 1)[0]; out.push(q[1] === p.bg ? [q[1], q[0]] : [q[0], q[1]])
    }
    while (out.length < 4) out.push([...out[out.length % 2]].reverse())
    this.pairs = out
  }
  glyph(ch) {
    this.gl ||= {}
    if (!this.gl[ch]) { const g = this.g; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.font = '400px Dela'; const m = g.measureText(ch); g.restore(); this.gl[ch] = [m.actualBoundingBoxLeft, m.actualBoundingBoxAscent, m.actualBoundingBoxLeft + m.actualBoundingBoxRight, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent] }
    return this.gl[ch]
  }
  // n = null: чисел ще не було, барабани повільно крутяться самі
  show(n, r) {
    this.t = 9; this.cb = null; this.idle = n === null
    if (this.idle) { this.t = 0; this.cols = [...String(r[1])].map((_, i) => ({ a: i * 3, b: i * 3, w0: 1, w1: 1, T: .01 })); return }
    const s = String(n); this.cols = [...s].map(c => ({ a: +c, b: +c, w0: 1, w1: 1, T: .01 }))
  }
  spin(n, cb, r) {
    const len = Math.max(String(r?.[1] ?? n).length, String(n).length), s = String(n).padStart(len, ' '), old = this.cols.slice(-len)
    while (old.length < len) old.unshift({ b: 0, w1: 0 })
    this.cols = [...s].map((c, i) => {
      const from = this.idle ? old[i].b + this.t * .45 : old[i].b, a = ((from % 10) + 10) % 10, a0 = Math.ceil(a), digit = c === ' ' ? 0 : +c, turns = 20 + i * 10
      return { a, b: a0 + turns + ((digit - a0 - turns) % 10 + 10) % 10, w0: old[i].w1, w1: c === ' ' ? 0 : 1, T: 1.9 + i * .85 }
    })
    this.idle = false; this.t = 0; this.cb = cb; this.end = 1.9 + (len - 1) * .85
  }
  frame(dt) {
    const { g, w, h, d } = this; this.t += dt; const t = this.t
    if (this.cb && t > this.end + .9) { const c = this.cb; this.cb = null; c() }
    const spring = x => x <= 0 ? 0 : 1 - Math.exp(-6 * x) * Math.cos(13 * x)
    const st = this.cols.map(c => {
      if (this.idle) return { p: c.b + t * .45, k: 2, width: 1 }
      const u = Math.min(1, t / c.T), p = c.a + (c.b - c.a) * (1 - (1 - u) ** 2.6), settle = spring(t - c.T)
      const start = Math.min(1, t / .5), endW = c.w0 + (1 - c.w0) * start * start * (3 - 2 * start)
      // порожній барабан схлопується, а барабан, що крутиться останнім, ширшає
      const focus = u < 1 && c.T === Math.min(...this.cols.filter(q => q.T > t).map(q => q.T)) ? 1 : 0
      c.f = (c.f ?? 0) + (focus - (c.f ?? 0)) * Math.min(1, dt * 6)
      const width = c.w1 ? endW + c.f * .45 : endW * Math.max(0, 1 - Math.max(0, spring((t - c.T * .55) * .8)))
      return { p, k: 2 + 4.6 * Math.max(0, settle) + 1.2 * (1 - start), width: Math.max(0, width) }
    })
    const sum = st.reduce((a, s) => a + s.width, 0) || 1; let x = 0
    g.setTransform(d, 0, 0, d, 0, 0)
    st.forEach((s, i) => {
      const cw = s.width / sum * w; if (cw < .5) return
      const pr = this.pairs[i % 4], c0 = Math.round(s.p), W = z => h * (.5 + .5 * Math.tanh(s.k * z))
      for (let n = c0 - 3; n <= c0 + 3; n++) {
        let y0 = W(n - .5 - s.p), y1 = W(n + .5 - s.p); if (n === c0 - 3) y0 = 0; if (n === c0 + 3) y1 = h
        const ch = y1 - y0; if (ch < .4) continue
        const odd = ((n - Math.round(this.cols[i].b)) % 2 + 2) % 2
        g.fillStyle = pr[1 - odd]; g.fillRect(x - .5, y0 - .5, cw + 1, ch + 1)
        const D = String(((n % 10) + 10) % 10), q = this.glyph(D), mx = Math.min(cw * .07, 40), my = Math.min(ch * .07, 40), gw = cw - mx * 2, gh = ch - my * 2
        if (gw < 2 || gh < 1) continue
        g.save(); g.translate(x + mx, y0 + my); g.scale(gw / q[2], gh / q[3]); g.fillStyle = pr[odd]; g.font = '400px Dela'; g.fillText(D, q[0], q[1]); g.restore()
      }
      x += cw
    })
  }
}
