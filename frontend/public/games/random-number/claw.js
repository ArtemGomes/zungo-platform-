// Автомат: клешня дістає капсулу, всередині число
class Claw {
  constructor(cv) { this.cv = cv; this.g = cv.getContext('2d'); this.b = []; this.t = 0; this.mode = 'idle'; this.mt = 0; this.cx = .5; this.cy = 0; this.open = 1; this.sway = 0; this.sv = 0 }
  resize(w, h, d) {
    this.w = w; this.h = h; this.d = d; this.cv.width = w * d; this.cv.height = h * d
    this.m = Math.min(w, h) * .035; this.r = Math.sqrt(w * h * .42 / 46 / Math.PI) * .95; this.fill()
    if (this.tg) this.b[0] = this.tg // вікно змінили посеред ходу клешні: її капсула лишається
  }
  setPal(p) {
    this.pal = p; this.caps = p.c.filter(c => NumberColors.contrast(c, '#ffffff') > 1.35) // друга половина капсули біла, тож майже білі кольори не беремо
    const c = [...p.c].sort((a, b) => NumberColors.contrast(b, p.bg) - NumberColors.contrast(a, p.bg)); this.steel = c[0]; this.frameC = c[1]
    const L = [...p.c].sort((a, b) => NumberColors.contrast(b, '#000000') - NumberColors.contrast(a, '#000000')); this.card = L[0]; this.ink = [p.bg, ...p.c, '#171626'].sort((a, b) => NumberColors.contrast(b, L[0]) - NumberColors.contrast(a, L[0]))[0]
  }
  fill() {
    this.b = []; const { w, r } = this
    for (let i = 0; i < 46; i++) this.b.push(this.ball(w * (.25 + .5 * Math.random()), this.h - r - Math.floor(i / 6) * r * 1.8))
    for (let i = 0; i < 260; i++) this.phys(1 / 60)
  }
  ball(x, y) { return { x, y, px: x, py: y, a: Math.random() * 6.28, c: Math.random() * 12 | 0 } }
  phys(dt) {
    const { b, r, w, h, m } = this, G = h * 3.2
    for (const o of b) { if (o.held) continue; const vx = (o.x - o.px) * .985, vy = (o.y - o.py) * .985; o.px = o.x; o.py = o.y; o.x += vx; o.y += vy + G * dt * dt }
    for (let k = 0; k < 7; k++) {
      for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) {
        const A = b[i], B = b[j]; if (A.held || B.held) continue
        const dx = B.x - A.x, dy = B.y - A.y, q = dx * dx + dy * dy
        if (q < 4 * r * r && q > 0) { const l = Math.sqrt(q), s = (2 * r - l) / l * .5; A.x -= dx * s; A.y -= dy * s; B.x += dx * s; B.y += dy * s }
      }
      for (const o of b) { if (o.held) continue; o.x = Math.min(w - m - r, Math.max(m + r, o.x)); if (o.y > h - m - r) { o.y = h - m - r; o.px += (o.x - o.px) * .06 } }
    }
    for (const o of b) if (!o.held) { const v = o.x - o.px; if (Math.abs(v) > .02) o.a += v / r }
  }
  show(n) { this.n = n; this.mode = 'idle'; this.tg = this.out = null; this.cb = null; this.win = n === null ? null : { n, c: 0, a: 0, s: 1, o: 1 }; this.cx = .5; this.cy = 0; this.open = 1; this.b.forEach(o => { o.held = false }) }
  target() { // верхня капсула, над якою нічого не лежить
    const { b, r, w } = this
    const free = b.filter(o => o.x > w * .18 && o.x < w * .82 && !b.some(q => q !== o && q.y < o.y && Math.abs(q.x - o.x) < r * 1.2))
    return free[Math.random() * free.length | 0] || b.reduce((a, o) => o.y < a.y ? o : a)
  }
  spin(n, cb) { this.n = n; this.cb = cb; if (this.win) { this.out = this.win; this.outT = 0 } this.win = null; this.go('move'); this.slip = n * 7 % 5 < 2 /* від числа, щоб на ноутбуці й на проєкторі клешня працювала однаково довго */; this.tg = this.target(); this.x0 = this.cx }
  go(m) { this.mode = m; this.mt = 0 }
  capsule(x, y, r, col, a, gap = 0) {
    const g = this.g; g.save(); g.translate(x, y); g.rotate(a)
    for (const s of [1, -1]) {
      g.save(); g.translate(0, s * gap); g.beginPath(); g.arc(0, 0, r, s > 0 ? 0 : Math.PI, s > 0 ? Math.PI : Math.PI * 2); g.closePath()
      g.fillStyle = s > 0 ? col : '#fff'; g.fill()
      g.save(); g.clip(); g.fillStyle = '#0000001f'; g.beginPath(); g.arc(-r * .22, -r * .26 , r * 1.02, 0, 7); g.rect(r * 2, -r * 2, -r * 4, r * 4); g.fill('evenodd'); g.restore()
      g.fillStyle = '#00000026'; g.fillRect(-r, s > 0 ? 0 : -r * .07, r * 2, r * .07); g.restore()
    }
    g.restore()
    if (!gap) { g.strokeStyle = '#ffffffb8'; g.lineWidth = r * .12; g.lineCap = 'round'; g.beginPath(); g.arc(x, y, r * .72, Math.PI * 1.08, Math.PI * 1.38); g.stroke() }
  }
  claw() {
    const { g, r, m, h } = this, x = this.cx * this.w, top = m + h * .045, y = top + r * 1.1 + this.cy, a = this.sway
    g.lineCap = 'round'; g.lineJoin = 'round'
    g.strokeStyle = this.steel; g.lineWidth = r * .13
    const hx = x + Math.sin(a) * (y - top), hy = y
    g.beginPath(); g.moveTo(x, top); g.lineTo(hx, hy); g.stroke()
    g.fillStyle = this.steel; g.beginPath(); g.roundRect(x - r * .8, m, r * 1.6, h * .06, r * .16); g.fill()
    g.save(); g.translate(hx, hy); g.rotate(-a * .8)
    const o = this.open
    for (const s of [-1, 1]) {
      g.save(); g.translate(s * r * .3, r * .1); g.rotate(-s * o * .48); g.lineWidth = r * .24; g.strokeStyle = this.steel
      g.beginPath(); g.moveTo(0, 0); g.lineTo(s * r * .92, r * .62); g.quadraticCurveTo(s * r * 1.12, r * 1.45, s * r * .38, r * 2.0); g.stroke()
      g.fillStyle = this.pal.bg; g.beginPath(); g.arc(s * r * .92, r * .62, r * .075, 0, 7); g.fill(); g.restore()
    }
    g.lineWidth = r * .24; g.beginPath(); g.moveTo(0, r * .1); g.lineTo(0, r * .52); g.stroke()
    g.beginPath(); g.roundRect(-r * .52, -r * .34, r * 1.04, r * .62, r * .2); g.fill()
    g.fillStyle = this.pal.bg; g.beginPath(); g.arc(0, -r * .03, r * .13, 0, 7); g.fill()
    g.restore(); return [hx, hy + r * 1.22]
  }
  frame(dt) {
    const { g, w, h, d, r, m } = this; this.t += dt; this.mt += dt; const t = this.mt, ease = u => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u) }
    if (dt) for (let i = 0, k = Math.max(1, Math.round(dt * 60)); i < k; i++) this.phys(1 / 60)
    const pcx = this.cx, top = m + h * .045 + r * 1.1
    if (this.mode === 'move') {
      const tx = this.tg.x / w, a = this.x0 < .5 ? .84 : .16
      if (t < .9) this.cx = this.x0 + (a - this.x0) * ease(t / .9); else this.cx = a + (tx - a) * ease((t - .9) / 1.05)
      this.open += (1 - this.open) * Math.min(1, dt * 8)
      if (t > 2.15) { this.go('down'); this.y1 = Math.max(0, this.tg.y - r * 1.22 - top) }
    } else if (this.mode === 'down') { this.cx += (this.tg.x / w - this.cx) * .2; this.cy = this.y1 * ease(t / .75); if (t > .8) this.go('grab') }
    else if (this.mode === 'grab') { this.open = 1 - ease(t / .3); if (t > .42) { this.tg.held = true; this.go('up') } }
    else if (this.mode === 'up') {
      this.cy = this.y1 * (1 - ease(t / 1.05))
      if (this.slip && t > .55) { this.slip = false; this.tg.held = false; this.tg.px = this.tg.x - r * .05; this.tg.py = this.tg.y; this.go('oops') }
      else if (t > 1.1) { this.win = { n: this.n, c: this.tg.c, a: this.tg.a, s: 0, o: 0, x: this.tg.x, y: this.tg.y }; this.b.splice(this.b.indexOf(this.tg), 1); this.tg = null; this.go('reveal') }
    } else if (this.mode === 'oops') { this.open = Math.min(1, t * 6); if (t > .9) { this.tg = this.target(); this.x0 = this.cx; this.y2 = this.cy; this.go('again') } }
    else if (this.mode === 'again') { this.cx = this.x0 + (this.tg.x / w - this.x0) * ease(t / .6); this.cy = this.y2 * (1 - ease(t / .6)); if (t > .7) { this.go('down'); this.y1 = Math.max(0, this.tg.y - r * 1.22 - top) } }
    else if (this.mode === 'reveal') {
      this.open = Math.min(1, t * 5); this.win.s = ease(t / .55); this.win.o = t < 1.05 ? 0 : 1 - Math.exp(-7 * (t - 1.05)) * Math.cos(11 * (t - 1.05))
      if (t > 1.9) { this.mode = 'idle'; this.b.push(this.ball(w * (.3 + Math.random() * .4), -r)); const c = this.cb; this.cb = null; c?.() }
    }
    this.sv += (-this.sway * 60 - this.sv * 3.2) * dt - (this.cx - pcx) * 6; this.sway += this.sv * dt; this.sway = Math.max(-.3, Math.min(.3, this.sway))
    g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = this.pal.bg; g.fillRect(0, 0, w, h)
    g.fillStyle = '#0000001c'; for (let i = 0; i < 12; i += 2) g.fillRect(w / 12 * i, 0, w / 12, h) // смугаста задня стінка
    g.fillStyle = this.steel; g.fillRect(0, m + h * .014, w, h * .02)
    if (this.tg?.held) { const hx = this.cx * w + Math.sin(this.sway) * (this.cy + r * 1.1); this.tg.x = this.tg.px = hx; this.tg.y = this.tg.py = top + this.cy + r * 1.22 }
    for (const o of this.b) if (!o.held) this.capsule(o.x, o.y, r, this.caps[o.c % this.caps.length], o.a)
    if (this.tg?.held) this.capsule(this.tg.x, this.tg.y, r, this.caps[this.tg.c % this.caps.length], this.tg.a)
    this.claw()
    // рамка автомата з лампочками
    g.fillStyle = this.frameC; g.beginPath(); g.rect(0, 0, w, h); g.roundRect(m, m, w - 2 * m, h - 2 * m, m * 1.1); g.fill('evenodd')
    const run = this.mode === 'idle' ? 1.5 : 7, step = m * 2.1, bulbs = (n, f) => { for (let i = 0; i < n; i++) { const [x, y] = f(i, n); g.fillStyle = (i + (this.t * run | 0)) % 3 ? '#00000038' : '#fff7d6'; g.beginPath(); g.arc(x, y, m * .2, 0, 7); g.fill() } }
    const nx = Math.round(w / step), ny = Math.round(h / step)
    bulbs(nx, (i, n) => [(i + .5) * w / n, m / 2]); bulbs(nx, (i, n) => [w - (i + .5) * w / n, h - m / 2]); bulbs(ny - 1, (i, n) => [w - m / 2, (i + 1) * h / (n + 1)]); bulbs(ny - 1, (i, n) => [m / 2, h - (i + 1) * h / (n + 1)])
    if (this.out) { this.outT += dt; const u = this.outT / .4; if (u >= 1) this.out = null; else this.drawWin(this.out, 1, 1, h * u * u * 1.3) }
    if (this.win) this.drawWin(this.win, this.win.s, this.win.o, 0)
  }
  drawWin(v, s, o, drop) {
    const { g, w, h, r } = this, txt = String(v.n), R = Math.min(h * .24, w * .3)
    const x = (v.x ?? w / 2) + (w / 2 - (v.x ?? w / 2)) * s, y = (v.y ?? h / 2) + (h * .5 - (v.y ?? h / 2)) * s + drop, q = r + (R - r) * s
    const shake = o ? 0 : Math.sin(this.mt * 55) * .09 * s
    if (o > 0) {
      g.font = '200px Dela'; const m = g.measureText(txt), tw = m.actualBoundingBoxLeft + m.actualBoundingBoxRight, th = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent
      const k = Math.min(h * .36 / th, w * .7 / tw), pw = Math.max(R * 2.1, tw * k + h * .14), ph = h * .47 * Math.max(.02, o)
      const gap = ph / 2 - R * .06
      this.half(x, y - gap, R, '#ffffff', -1); this.half(x, y + gap, R, this.caps[v.c % this.caps.length], 1)
      g.fillStyle = this.card; g.beginPath(); g.roundRect(x - pw / 2, y - ph / 2, pw, ph, h * .035); g.fill()
      g.save(); g.beginPath(); g.rect(x - pw / 2, y - ph / 2, pw, ph); g.clip(); g.translate(x, y); g.scale(k, k * Math.max(.02, o)); g.fillStyle = this.ink
      g.fillText(txt, -(m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2); g.restore()
    } else this.capsule(x, y, q, this.caps[v.c % this.caps.length], v.a * (1 - s) + shake)
  }
  half(x, y, r, col, s) {
    const g = this.g; g.fillStyle = col; g.beginPath(); g.arc(x, y, r, s > 0 ? 0 : Math.PI, s > 0 ? Math.PI : 0); g.closePath(); g.fill()
    g.save(); g.clip(); g.fillStyle = '#0000001f'; g.beginPath(); g.rect(x - 2 * r, y - 2 * r, 4 * r, 4 * r); g.arc(x - r * .2, y - r * .2, r * 1.02, 0, 7); g.fill('evenodd'); g.restore()
  }
}
