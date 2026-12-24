// Великий екран «Ялинкобуда»: площа, ялинка, чоловічки гостей, перешкоди й фінал.
// low — полотно 480×270 (збільшене в 4 рази), top — полотно 1920×1080 для імен і «+10».
window.YalynkaScene = (low, top) => {
  const A = ART, { W, H, BX, BY, rect } = A, g = low.getContext('2d'), G = top.getContext('2d'), S = Math.sin, PI = Math.PI;
  g.imageSmoothingEnabled = false;
  let s = null, t = 0, last = performance.now(), b = 0, gar = 0, phase = '', phaseAt = 0, amp = 0, evK = 0;
  let ev = null, evAt = 0, out = null, snowy = 0; // out: чим скінчилась перешкода
  const men = new Map(), pops = [], bits = [];
  const MAX = 56, TAGS = 30; // скільки чоловічків і підписів показуємо одночасно
  const rnd = (a, z) => a + Math.random() * (z - a);

  /* ---- робочі місця: драбини, риштування, верстак ---- */
  const JOBS = [
    { pose: 'climb', path: k => [182 + 12 * k, 216 - 84 * k], air: 1 }, { pose: 'climb', path: k => [268 - 5 * k, 222 - 56 * k], air: 1 },
    { pose: 'hammer', x: 337, y: 114, flip: 1, air: 1 }, { pose: 'reach', x: 331, y: 152, flip: 1, air: 1 }, { pose: 'hammer', x: 340, y: 190, flip: 1, air: 1 },
    { pose: 'reach', x: 134, y: 136, air: 1 }, { pose: 'hammer', x: 131, y: 180, air: 1 }, { pose: 'hammer', x: 38, y: 236, air: 1 },
  ];
  let jobsAt = -99, shift = 0;
  // Кожні 12 секунд місця на риштуваннях переходять до інших гостей, а в великому залі міняється й натовп на площі.
  function assign() {
    const on = s.players.filter(p => p.on), n = on.length; shift++;
    const pick = on.length > MAX ? Array.from({ length: MAX }, (_, i) => on[(shift * 23 + i) % n]) : on, ids = new Set(pick.map(p => p.id));
    for (const m of men.values()) { m.seen = ids.has(m.id); m.job = -1; }
    if (s.phase === 'lobby' || s.phase === 'final') return;
    const free = pick.slice().sort((p, q) => hash(p.id + shift) - hash(q.id + shift)).slice(0, Math.min(JOBS.length, Math.ceil(n * .7)));
    free.forEach((p, i) => { const m = men.get(p.id); if (m) m.job = i; });
  }
  const hash = v => { let h = 7; for (const c of String(v)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 9973; };
  let born = 0;
  function newMan(p) {
    const h = hash(p.id), i = born++, left = i % 2 === 0, u = (i * .7548777) % 1; // місця розкладаємо рівномірно, щоб гості не збивались у купу
    return { id: p.id, n: p.n, ph: h % 100 / 100, x: left ? -20 : W + 20, y: 238 + Math.round((i * .5698403) % 1 * 28), home: left ? 14 + u * 150 : 318 + u * 148, near: left ? 120 + u * 90 : 262 + u * 90, go: 0, load: h % 3, busy: 0, job: -1, seen: true, wait: 0, tag: null, air: 0 };
  }

  function state(next) {
    const was = s; s = next;
    if (!was || was.phase !== s.phase) {
      const from = phase; phase = s.phase; phaseAt = t; jobsAt = -99;
      if (s.phase === 'lobby') { b = 0; gar = 0; out = null; ev = null; }
      if (s.phase === 'final' && from) { for (let i = 0; i < 160; i++) bits.push({ x: rnd(0, W), y: rnd(-120, 0), vx: rnd(-6, 6), vy: rnd(22, 48), c: A.COLS[i % 5], life: 9, w: 1 + i % 2 }); }
    }
    if (s.ev && (!ev || ev.i !== s.ev.i)) { ev = s.ev; evAt = t; out = null; evK = 0; }
    if (ev && !s.ev && !out) out = { ok: Boolean(s.last && s.last.i === ev.i && s.last.ok), at: t };
    const ids = new Set();
    for (const p of s.players) {
      ids.add(p.id); let m = men.get(p.id); if (!m) { m = newMan(p); men.set(p.id, m); jobsAt = Math.min(jobsAt, t - 11.5); }
      Object.assign(m, { look: p.look, on: p.on });
      if (m.name !== p.name) { m.name = p.name; m.tag = null; }
      if (p.n > m.n) { m.busy = t; if (Math.floor(p.n / 10) > Math.floor(m.n / 10) && m.seen) m.pop = true; } else if (p.n < m.n) m.pop = false;
      m.n = p.n;
    }
    for (const id of men.keys()) if (!ids.has(id)) men.delete(id);
  }

  /* ---- імена й «+10» готуємо один раз на своєму полотні ---- */
  function label(text, font, color) {
    const c = A.canvas(8, 8), q = c.getContext('2d'); q.font = font; const w = Math.ceil(q.measureText(text).width) + 12, h = 48; c.width = w; c.height = h;
    q.font = font; q.textBaseline = 'alphabetic'; q.fillStyle = A.INK;
    for (const x of [-4, 0, 4]) for (const y of [-4, 0, 4]) if (x || y) q.fillText(text, 6 + x, 38 + y);
    q.fillStyle = color; q.fillText(text, 6, 38); return c;
  }
  const P = {}; const plus = i => P[i] || (P[i] = label('+10', '32px "Press Start 2P"', ['#8dea7a', '#ffe27a', '#ff9fe0'][i]));

  /* ---- люди ---- */
  function people(dt) {
    if (t - jobsAt > 12) { jobsAt = t; assign(); }
    const joy = phase === 'final', event = ev && !out, play = ['build', 'event', 'garland'].includes(phase);
    const podium = joy ? s.players.slice().sort((p, q) => q.n - p.n).filter(p => p.n > 0).slice(0, 3).map(p => p.id) : [];
    const draw = [];
    for (const m of men.values()) {
      const place = podium.indexOf(m.id), job = m.job >= 0 ? JOBS[m.job] : null;
      if ((!m.seen && place < 0) || !m.on) continue;
      const active = t - m.busy < 1.2; let pose = 'idle', x, y, flip = false, air = 0, load = -1;
      m.ph += dt * (active || joy ? 1.5 : .5);
      if (place >= 0) { [x, y] = [[BX, 243], [BX - 27, 249], [BX + 27, 252]][place]; pose = 'cheer'; air = 1; }
      else if (job) {
        pose = event ? 'cheer' : job.pose; flip = Boolean(job.flip); air = 1;
        if (job.path) { m.k = (m.k || hash(m.id) % 100 / 100) + (active ? dt / 3.6 : 0); const u = m.k % 2, v = u < 1 ? u : 2 - u; [x, y] = job.path(v); pose = 'climb'; if (!active) m.ph -= dt * .5; }
        else { [x, y] = [job.x, job.y]; if (!active && !event) pose = 'idle'; }
        m.x = x; m.y = 240 + hash(m.id) % 28;
      } else {
        // по землі: до ялинки з вантажем, назад без нього
        const target = joy ? (m.home < BX ? Math.min(168, m.home + 14) : Math.max(304, m.home - 14)) : play && m.go ? m.near : m.home, d = target - m.x, sp = joy ? 46 : play ? (active ? 34 : 13) : 30;
        if (Math.abs(d) > 1.5 && !event) { m.x += Math.sign(d) * Math.min(Math.abs(d), sp * dt); pose = m.go && play ? 'carry' : 'walk'; flip = d < 0; load = m.go && play ? m.load : -1; }
        else { pose = joy || event || (phase === 'lobby' && hash(m.id + Math.floor(t / 3)) % 4 === 0) ? 'cheer' : 'idle'; flip = m.x > BX; m.wait += dt; if (m.wait > .7 && play && !event) { m.wait = 0; m.go = m.go ? 0 : 1; } }
        x = m.x; y = m.y;
      }
      m.dx = x; m.dy = y; m.air = air; draw.push([y + (air ? -100 : 0), m, pose, x, y, flip, load]);
      if (m.pop) { m.pop = false; if (pops.length < 26) pops.push({ x: x + rnd(-6, 6), y: y - 44, at: t, i: m.n % 50 < 10 ? 2 : hash(m.id) % 2 }); }
    }
    draw.sort((p, q) => p[0] - q[0]);
    if (joy) podiumArt();
    for (const [, m, pose, x, y, flip, load] of draw) {
      if (!m.air) A.shadow(g, x, y);
      A.man(g, m.look, pose, m.ph, x, y, flip);
      if (load >= 0) { const u = x + (flip ? -20 : 20), v = y - 24; if (load === 0) A.item(g, 'branch', u - 13, v); else if (load === 1) A.orn(g, u, v + 8, hash(m.id) % 6, true); else A.item(g, 'gift' + hash(m.id) % 3, u - 7, v - 4); }
    }
    return draw;
  }
  function podiumArt() {
    const k = A.ease((t - phaseAt) / .8);
    [[222, 18, '#ffd23e', '#b98a2a'], [196, 12, '#c9d6ee', '#8d9bc0'], [248, 9, '#e09a5a', '#9c6038']].forEach(([x, h0, c, d]) => { const h = Math.round(h0 * k); rect(g, x - 1, 261 - h, 27, h + 2, A.INK); rect(g, x, 262 - h, 25, h, c); rect(g, x + 20, 262 - h, 5, h, d); rect(g, x, 262 - h, 25, 2, '#fff'); });
  }

  /* ---- ялинка ---- */
  function tree(dt) {
    const goal = phase === 'lobby' || phase === 'intro' ? 0 : phase === 'garland' || phase === 'final' ? 7 : s.pct / 100 * 7;
    b += Math.max(-dt * .6, Math.min(dt * 2.2, goal - b));
    evK += ((ev && !out ? s.k : 0) - evK) * Math.min(1, dt * 5);
    const cat = ev && ev.id === 'cat' && !out && t - evAt > .8; amp += ((cat ? 1.2 + evK * 3 : 0) - amp) * Math.min(1, dt * 6);
    const dx = amp > .15 ? y => Math.round(S(t * 24) * amp * Math.max(0, (BY - y) / 150)) : () => 0;
    const T = A.drawTree(b);
    if (amp > .15) for (let y = 0; y < 210; y += 2) g.drawImage(T.c, 0, y, 192, 2, A.TX + dx(y + A.TY), A.TY + y, 192, 2); else g.drawImage(T.c, A.TX, A.TY);
    if (T.edge && phase === 'build') for (let i = 0; i < 6; i++) rect(g, BX + rnd(-34, 34), T.edge + rnd(-8, 6), 1 + i % 2, 1, ['#a6e27a', '#68c662', '#fff'][i % 3]);
    // іграшки з'являються, коли їхній ярус готовий; перешкода трохи їх струшує
    A.ORNS.forEach((o, j) => {
      const k = b - o.t - .9 - (j % 4) * .12; if (k <= 0) return;
      const loose = ev && (out ? !out.ok && t - out.at < 2.4 : cat) && (j % 5 === ev.i % 5);
      if (loose) { const f = out ? t - out.at : (t - evAt - 1) % 2.6 - j % 3 * .3; if (f > 0) { const fall = o.y + 150 * f * f, land = 232 + j % 3 * 6; if (fall < land) A.orn(g, o.x + f * 8 * (j % 2 ? 1 : -1), fall, o.c); return; } }
      A.orn(g, o.x + dx(o.y), o.y, o.c); if (k < .12) A.spark(g, o.x, o.y - 4, 2 + Math.floor(k * 25));
    });
    if (phase === 'garland' || phase === 'final') { const goal2 = phase === 'final' ? 1 : s.garland; gar += Math.max(0, Math.min(dt * .35, goal2 - gar)); A.garland(g, gar, t); }
    return dx;
  }
  // Кран із зіркою: під час гри вона гойдається, у фіналі летить на верхівку
  function star() {
    const f = t - phaseAt;
    if (phase === 'final' && f > .9) {
      A.glow(g, BX, 56, 50 + Math.round(2 * S(t * 5)) * 2, '#ffb82e', .5); A.item(g, 'star2', BX - 17, 42);
      for (let q = 0; q < 5; q++) A.spark(g, BX + S(q * 2.4 + t * 1.2) * (34 + q * 3), 58 + Math.cos(q * 2.4 + t * 1.2) * 22, 2 + (Math.floor(t * 8) + q) % 3); return;
    }
    let x, y; const a = .22 * S(t * 1.7);
    if (phase === 'final') { const k = A.ease(f / .9); x = 288 + (BX - 288) * k; y = 66 - 14 * k - 24 * S(PI * k); }
    else { x = 288 + S(a) * 18; y = 50 + Math.cos(a) * 16; g.fillStyle = '#f3e3c0'; for (let i = 0; i <= 16; i++) g.fillRect(Math.round(288 + (x - 288) * i / 16), 50 + i, 1, 1); }
    A.glow(g, x, y + 7, 17, '#ffc52e', .35); A.item(g, 'star', x - 8, y - 1);
  }

  /* ---- перешкоди ---- */
  let mask = null, maskAt = -1; // сніг на гілках під час хуртовини
  function snowOnTree(k) {
    k = Math.round(k * 20) / 20; if (k <= 0) return;
    if (!mask) { mask = A.canvas(192, 210); mask.src = A.drawTree(b).c.getContext('2d').getImageData(0, 0, 192, 210); }
    if (maskAt !== k) {
      maskAt = k; const q = mask.getContext('2d'), d = q.createImageData(192, 210), a = mask.src.data;
      for (let y = 0; y < 210; y++) for (let x = 0; x < 192; x++) { const o = (y * 192 + x) * 4; if (!a[o + 3]) continue; const n = (S(x * .21 + S(y * .17) * 3) + S(y * .55 + S(x * .13) * 2) + 2) / 4 * .8 + (S(x * 12.9 + y * 78.2) * 43758.5 % 1 + 1) / 7; if (n < k * .8) { const w = n < k * .62; d.data[o] = w ? 244 : 176; d.data[o + 1] = w ? 249 : 203; d.data[o + 2] = w ? 255 : 243; d.data[o + 3] = 255; } }
      q.putImageData(d, 0, 0);
    }
    g.drawImage(mask, A.TX, A.TY);
  }
  function event(dt, dx) {
    if (!ev) return;
    const f = t - evAt, o = out ? t - out.at : 0;
    if (ev.id === 'cat') {
      const lvl = Math.min(6, Math.floor(b)), seat = Math.max(112, BY - 8 - A.TIERS[lvl][0] - 40); // кіт сидить на верхівці того, що вже збудовано
      if (f < .7) { const k = f / .7; A.item(g, 'cat', -64 + k * 270, 150 + (seat - 150) * k - 70 * S(PI * k)); }
      else if (!out) A.item(g, 'cat', 206 + dx(130) * 2, seat + S(t * 25) * amp * .5 + evK * 12);
      else if (o < .8) { const k = o / .8; A.item(g, 'cat', 206 + k * 110, seat + 12 + (196 - seat) * k * k - 46 * S(PI * k)); }
      else A.item(g, 'cat', 316 + (o - .8) * 130, 208 - Math.abs(S((o - .8) * 14)) * 5);
      if (out && o < 1.2 && out.ok) A.spark(g, 236, 140, 3 + Math.floor(o * 6) % 4);
    } else if (ev.id === 'toys') {
      const k = out ? Math.max(0, 1 - o / 1) : 1;
      for (let i = 0; i < 16; i++) { // що більше спіймали, то менше іграшок долітає до землі
        const p = (f * .55 + i * .137) % 1.15, x = 150 + (i * 53) % 176 + S(t * 3 + i) * 4, y = 60 + p * p * 178; if (k < 1 && i / 16 > k) continue;
        const hit = i / 16 < evK && p > .55; if (hit) { if (p < .68) A.spark(g, x, 60 + .3025 * 178, 2 + Math.floor((p - .55) * 30)); } else if (p < 1) A.orn(g, x, y, i % 6, true);
      }
    } else {
      snowy += ((out ? 0 : 1 - evK * .9) - snowy) * Math.min(1, dt * 3); snowOnTree(snowy);
    }
    if (out && o > 3) { ev = null; out = null; mask = null; maskAt = -1; snowy = 0; }
  }
  function weather(dt) {
    const storm = ev && ev.id === 'snow' ? (out ? Math.max(0, 1 - (t - out.at)) : Math.min(1, (t - evAt) * 2)) : 0;
    for (let i = 0; i < 120 + storm * 200; i++) {
      const q = (i * 7919) % 1000 / 1000, r = (i * 104729) % 997 / 997, v = 10 + r * 22;
      let y = (q * H + v * t * (1 + storm * 2)) % H, x = (r * W * 7 + S(t * 1.1 + i) * 4 + (i >= 120 ? t * 260 : storm * t * 60)) % W;
      if (i >= 120) rect(g, x, y, 4 + i % 9, 1, i % 3 ? '#a9c0f0' : '#fff'); else rect(g, x, y, q < .15 ? 2 : 1, q < .15 ? 2 : 1, r < .6 ? '#fff' : '#b9ccff');
    }
    if (storm) { g.fillStyle = `rgba(200,220,255,${.16 * storm})`; g.fillRect(0, 0, W, H); }
    for (let i = bits.length - 1; i >= 0; i--) { const p = bits[i]; p.life -= dt; p.x += (p.vx + S(t * 3 + i) * 6) * dt; p.y += p.vy * dt; if (p.life < 0 || p.y > H) bits.splice(i, 1); else rect(g, p.x, p.y, p.w, 1 + (Math.floor(t * 6 + i) % 2), p.c); }
  }
  function fireworks() {
    if (phase !== 'final') return;
    [[110, 80, '#ff7fb0'], [392, 96, '#8dea7a'], [40, 112, '#5bd0ff'], [330, 74, '#ffd23e'], [160, 66, '#8dff7a']].forEach(([x, y, c], i) => {
      const a0 = t - phaseAt - 1 - i * .5; if (a0 < 0) return; const f = a0 % 2.6, r = 34 * (1 - (1 - Math.min(1, f / .8)) ** 2); if (f > 1.1) return;
      if (f < .5) A.glow(g, x, y, 12 + Math.floor(f * 8) * 6, c, .35 * (1 - f));
      for (let a = 0; a < 18; a++) for (let q = 0; q < 3; q++) { const d = r - q * 4; if (d > 0 && !(f > .8 && (a + Math.floor(t * 20)) % 2)) rect(g, x + Math.cos(a * PI / 9) * d, y + S(a * PI / 9) * d + f * f * 8, q ? 1 : 2, q ? 1 : 2, q ? c : '#fff'); }
    });
  }

  function names(draw) {
    G.clearRect(0, 0, 1920, 1080);
    if (phase === 'intro') return;
    const few = draw.length <= TAGS;
    for (const [, m, , x, y] of draw) if (few || m.air) { if (!m.tag) m.tag = label(m.name, '32px "Tiny5"', '#fff'); G.drawImage(m.tag, Math.round(x * 4 - m.tag.width / 2), Math.round((y - 47) * 4)); }
    for (let i = pops.length - 1; i >= 0; i--) { const p = pops[i], f = (t - p.at) / .9; if (f >= 1) { pops.splice(i, 1); continue; } const c = plus(p.i); G.drawImage(c, Math.round(p.x * 4 - c.width / 2), Math.round((p.y - 12 * A.ease(f)) * 4 - 44)); }
  }

  let drop = 0; // риштування: 0 стоїть, 1 прибрано
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(.1, (now - last) / 1000); last = now; t += dt;
    if (!s) return;
    g.drawImage(A.img.bg, 0, 0); fireworks();
    const lobby = phase === 'lobby'; if (!lobby) event2(dt);
    drop += ((phase === 'final' || lobby ? 1 : 0) - drop) * Math.min(1, dt * 4);
    if (drop < .98) g.drawImage(A.img.site, 0, Math.round(drop * 230));
    if (!lobby) star();
    const d = people(dt); if (!lobby) late(dt); weather(dt); names(d);
  }
  let dxNow = () => 0;
  function event2(dt) { dxNow = tree(dt); if (ev && ev.id === 'snow') event(dt, dxNow); }
  function late(dt) { if (ev && ev.id !== 'snow') event(dt, dxNow); }
  requestAnimationFrame(frame);
  return { state };
};
