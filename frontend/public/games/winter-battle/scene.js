// Сцена великого екрана: поле з двох половин, натовп, ялинка, сніжки. Малює canvas 1920×1080, текст поверх додає host.html.
// Персонажів один раз перетворюємо з SVG на картинки, тому 200 гостей не гальмують ноутбук.
window.BattleScene = function (cv) {
  const A = window.ART, C = A.C, g = cv.getContext('2d'), W = 1920, H = 1080, F = { s: A.snowman, e: A.elf };
  let S = null, t0 = performance.now(), border = 960, last = 0;

  /* ---- картинки з SVG ---- */
  const cache = new Map();
  function raster(key, svg, w, h) {
    let c = cache.get(key);
    if (!c) {
      c = document.createElement('canvas'); c.width = w; c.height = h; c.ready = false; cache.set(key, c);
      const im = new Image(); im.onload = () => { c.getContext('2d').drawImage(im, 0, 0, w, h); c.ready = true; };
      im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace('<svg ', `<svg width="${w}" height="${h}" `));
    }
    return c;
  }
  // Персонаж: рамка 340×400, ноги в точці (170, 385). q — якість (пікселів на одиницю).
  function sprite(team, p, m, scarf, q) {
    return raster([team, p, m, scarf, q].join(), A.svg(A.at(170, 385, 1, F[team]({ p, m, scarf: A.scarves[scarf] }), q > 1 ? 'filter="url(#ps)"' : ''), 340, 400), 340 * q, 400 * q);
  }
  function draw(img, x, y, s, o = {}) {
    if (!img.ready) return;
    g.save(); g.translate(x, y); if (o.lean) g.rotate(o.lean); g.scale(s * (o.sx || 1), s * (o.sy || 1)); if (o.alpha) g.globalAlpha = o.alpha;
    g.drawImage(img, -170, -385, 340, 400); g.restore();
  }
  const blue = () => raster('blue', A.svg(A.halfBlue(), W, H), W, H), red = () => raster('red', A.svg(A.halfRed(), W, H), W, H);
  const tree = () => raster('tree', A.svg(A.at(260, 630, 1, A.tree(0, 0, 1)), 520, 660), 520, 660);
  const drawTree = (x, y, s) => { const c = tree(); if (c.ready) g.drawImage(c, x - 260 * s, y - 630 * s, 520 * s, 660 * s); };

  /* ---- поле: межа рухається в бік команди, яка програє ---- */
  function field(x) {
    if (red().ready) g.drawImage(red(), 0, 0);
    const zig = (dx) => { g.beginPath(); g.moveTo(-60, -40); for (let i = -1; i <= 19; i++) g.lineTo(x + dx + (i % 2 ? 26 : -26) + (540 - i * 60) * 0.07, i * 60); g.lineTo(-60, 1140); g.closePath(); };
    g.save(); g.shadowColor = '#0a0f2e80'; g.shadowBlur = 18; g.shadowOffsetX = 6; g.fillStyle = C.cream; zig(14); g.fill(); g.restore();
    g.save(); zig(0); g.clip(); if (blue().ready) g.drawImage(blue(), 0, 0); g.restore();
  }

  /* ---- натовп ---- */
  // Місця для n персонажів у прямокутнику: рядами в шаховому порядку, задні ряди вище.
  function places(n, x0, x1, y0, y1) {
    const w = x1 - x0, h = y1 - y0; let cols = Math.max(4, Math.ceil(Math.sqrt(n * w / h * 1.5)));
    const rows = Math.ceil(n / cols), step = w / (cols + 0.5), s = Math.min(0.62, step / 165, 0.9 * (h / rows + 150) / 385), dy = rows > 1 ? h / (rows - 1) : 0;
    return Array.from({ length: n }, (_, i) => { const r = Math.floor(i / cols), k = i % cols; return { x: x0 + step * (k + 0.5 + (r % 2 ? 0.5 : 0)), y: rows > 1 ? y0 + r * dy : y1, s }; });
  }
  const hop = new Map(); // id гостя → { n, at }: персонаж підстрибує, коли його гість тисне чи рухається
  const byTeam = (team) => S.players.filter((p) => p.team === team && p.on);
  const scarf = (p) => p.no % 7;
  function crowd(team, box, look, now, alpha) {
    const list = byTeam(team);
    places(list.length, ...box).forEach((q, i) => {
      const p = list[i], h = hop.get(p.id), d = h ? (now - h.at) / 260 : 9, up = d < 1 ? Math.sin(d * Math.PI) * 26 * q.s : 0, l = look(p, i, d < 1);
      draw(sprite(team, l.p, l.m, scarf(p), 0.5), q.x, q.y - up - (l.up || 0) * q.s, q.s, { lean: l.lean, sx: l.sx, sy: l.sy, alpha });
    });
  }

  /* ---- рухи в танцях: поза, нахил, стрибок для кожної підказки ---- */
  function dance(i, now, shift) {
    const t = now / 1000 * 2 * Math.PI, b = Math.sin(t + shift), flip = b > 0;
    return [
      { p: flip ? 'up' : 'cheer', m: 'open', up: Math.abs(b) * 14 },
      { p: 'wave', m: 'open', lean: b * 0.1, sx: Math.sin(t / 4 + shift) > 0 ? 1 : -1 },
      { p: 'side', m: 'smile', sx: flip ? 1 : -1, lean: b * 0.13 },
      { p: 'cheer', m: 'open', up: Math.abs(b) * 70 },
      { p: 'hold', m: 'open', sx: Math.cos(t / 2 + shift) || 0.01 },
      { p: 'hold', m: 'smile', sy: 1 - Math.abs(b) * 0.24 },
    ][i];
  }

  /* ---- сніжки ---- */
  let flying = [], seen = { s: 0, e: 0 }, splats = [];
  function throwBalls(now) {
    for (const team of ['s', 'e']) {
      const total = S.thrown[team]; let n = total - seen[team]; seen[team] = total;
      if (n < 0 || flying.length > 260) continue;
      for (n = Math.min(n, 14); n > 0; n--) {
        const L = team === 's', x0 = L ? 90 + Math.random() * 640 : 1190 + Math.random() * 640, x1 = L ? 1190 + Math.random() * 640 : 90 + Math.random() * 640;
        flying.push({ x0, y0: 600 + Math.random() * 180, x1, y1: 600 + Math.random() * 240, h: 230 + Math.random() * 190, r: 11 + Math.random() * 12, at: now + Math.random() * 180, ms: 800 + Math.random() * 350 });
      }
    }
  }
  function balls(now) {
    flying = flying.filter((b) => {
      const k = (now - b.at) / b.ms; if (k < 0) return true;
      if (k >= 1) { splats.push({ x: b.x1, y: b.y1, r: b.r, at: now }); return false; }
      const x = b.x0 + (b.x1 - b.x0) * k, y = b.y0 + (b.y1 - b.y0) * k - Math.sin(k * Math.PI) * b.h;
      g.fillStyle = C.shade; g.beginPath(); g.arc(x, y, b.r, 0, 7); g.fill();
      g.fillStyle = C.snow; g.beginPath(); g.arc(x - b.r * 0.12, y - b.r * 0.14, b.r * 0.84, 0, 7); g.fill(); return true;
    });
    splats = splats.filter((q) => {
      const k = (now - q.at) / 320; if (k >= 1) return false;
      g.fillStyle = C.snow; g.globalAlpha = 1 - k;
      for (let i = 0; i < 6; i++) { const a = i * 1.05 + q.x; g.beginPath(); g.arc(q.x + Math.cos(a) * q.r * 3 * k, q.y + Math.sin(a) * q.r * 3 * k, q.r * 0.4 * (1 - k * 0.5), 0, 7); g.fill(); }
      g.globalAlpha = 1; return true;
    });
  }

  /* ---- хоровід: кожна команда замикає своє півколо ---- */
  const RING = 26, RX = 720, RY = 235, CX = 960, CY = 720;
  const arc = (() => { const L = [0]; for (let i = 1; i <= 180; i++) { const a = (i - 90) * Math.PI / 180, b = (i - 91) * Math.PI / 180; L[i] = L[i - 1] + Math.hypot((Math.cos(a) - Math.cos(b)) * RX, (Math.sin(a) - Math.sin(b)) * RY); } return (k) => (L.findIndex((v) => v >= k * L[180]) - 90) * Math.PI / 180; })();
  const spots = Array.from({ length: RING }, (_, i) => arc((i + 0.5) / RING));
  function ring(now) {
    const items = [{ y: CY + 40, go: () => drawTree(CX, CY + 60, 0.95) }];
    for (const team of ['s', 'e']) {
      const list = byTeam(team), lit = S.score[team] / 100 * RING, dir = team === 's' ? -1 : 1;
      spots.forEach((a, i) => {
        const x = CX + dir * Math.cos(a) * RX, y = CY + Math.sin(a) * RY;
        if (i >= lit || !list.length) items.push({ y: y - 400, go: () => { g.fillStyle = team === 's' ? C.blueXL : C.redXL; g.beginPath(); g.ellipse(x, y, 20, 8, 0, 0, 7); g.fill(); } });
        else items.push({ y, go: () => { const b = Math.sin(now / 1000 * Math.PI * 2 + i); draw(sprite(team, 'hold', 'open', scarf(list[i % list.length]), 0.5), x, y - Math.abs(b) * 10, 0.36 + (y - 480) / 1500, { lean: b * 0.09 }); } });
      });
    }
    items.sort((a, b) => a.y - b.y).forEach((it) => it.go());
  }

  const hero = (team, x, y, s, p, m, o) => draw(sprite(team, p, m, 0, 2), x, y, s, o);
  const L = [70, 740, 640, 860], R = [1180, 1850, 640, 860]; // де стоїть натовп кожної команди

  function frame(now) {
    requestAnimationFrame(frame);
    if (!S) { field(960); return; }
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    const sc = S.score, beat = Math.sin((now - t0) / 1000 * Math.PI * 2), won = S.phase === 'result' ? (S.results[S.results.length - 1] || {}).win : null;
    const champ = S.phase === 'final' ? (S.wins.s === S.wins.e ? null : S.wins.s > S.wins.e ? 's' : 'e') : null;
    let to = 960;
    if (S.phase === 'play' && S.contest !== 'round') to += Math.max(-170, Math.min(170, (sc.s - sc.e) / (sc.s + sc.e + 6) * 700));
    if (S.phase === 'result') to += won === 's' ? 190 : won === 'e' ? -190 : 0;
    if (champ) to = champ === 's' ? 1560 : 360;
    border += (to - border) * (1 - Math.exp(-dt * 2.5));
    field(border);
    const idle = () => ({ p: 'idle', m: 'smile' }), cheer = (p, i) => ({ p: i % 2 ? 'up' : 'cheer', m: 'open', up: Math.abs(Math.sin(now / 1000 * 5 + i)) * 40 }), sad = () => ({ p: 'idle', m: 'sad' });

    if (S.phase === 'lobby') {
      crowd('s', [60, 700, 560, 800], (p) => ({ p: 'idle', m: 'smile' }), now); crowd('e', [1220, 1860, 560, 800], idle, now);
      hero('s', 400, 900, 1.6, 'wave', 'open', { lean: beat * 0.02 }); hero('e', 1520, 900, 1.5, 'wave', 'open', { sx: -1, lean: -beat * 0.02 });
    } else if (S.phase === 'intro') {
      crowd('s', L, idle, now); crowd('e', R, idle, now);
      hero('s', 330, 1040, 1.15, 'cheer', 'open'); hero('e', 1590, 1040, 1.08, 'cheer', 'open');
    } else if (S.phase === 'play' && S.contest === 'round') {
      ring(now);
    } else if (S.phase === 'play' && S.contest === 'snow') {
      drawTree(border, 860, 0.86);
      const look = (p, i, on) => ({ p: on ? 'throw' : 'cheer', m: 'open' });
      crowd('s', L, look, now); crowd('e', R, look, now);
      hero('s', 600, 1050, 1.15, beat > 0 ? 'throw' : 'cheer', 'open', { lean: beat * 0.06 }); hero('e', 1400, 1050, 1.08, beat > 0 ? 'cheer' : 'throw', 'open', { sx: -1, lean: beat * 0.06 });
      throwBalls(now); balls(now);
    } else if (S.phase === 'play') {
      drawTree(border, 800, 0.62);
      const look = (p, i) => dance(S.prompt, now, i * 0.25);
      crowd('s', L, look, now); crowd('e', R, look, now);
      const d = dance(S.prompt, now, 0), o = { lean: d.lean, sx: d.sx, sy: d.sy };
      hero('s', 560, 1055 - (d.up || 0), 1.4, d.p, d.m, o); hero('e', 1360, 1055 - (d.up || 0), 1.32, d.p, d.m, o);
    } else if (S.phase === 'result') {
      crowd('s', L, won === 's' || !won ? cheer : sad, now); crowd('e', R, won === 'e' || !won ? cheer : sad, now);
      hero('s', 400, 1050, 1.35, won === 'e' ? 'idle' : 'up', won === 'e' ? 'sad' : 'open', { lean: won === 'e' ? 0 : beat * 0.05 });
      hero('e', 1520, 1050, 1.27, won === 's' ? 'idle' : 'up', won === 's' ? 'sad' : 'open', { lean: won === 's' ? 0 : beat * 0.05 });
    } else if (champ) {
      const s = champ === 's', other = s ? 'e' : 's';
      crowd(champ, s ? [70, 1440, 650, 830] : [480, 1850, 650, 830], cheer, now); crowd(other, s ? [1630, 1900, 480, 720] : [20, 290, 480, 720], idle, now);
      hero(champ, s ? 420 : 1500, 1060, 1.5, 'up', 'open', { lean: beat * 0.06 }); hero(other, s ? 1770 : 150, 1060, 0.95, 'wave', 'smile');
    } else {
      crowd('s', L, cheer, now); crowd('e', R, cheer, now);
      hero('s', 420, 1050, 1.35, 'up', 'open', { lean: beat * 0.06 }); hero('e', 1500, 1050, 1.27, 'up', 'open', { lean: -beat * 0.06 });
    }
  }
  requestAnimationFrame(frame);

  return {
    state(s) {
      if (!S || s.phase !== 'play') { seen = { s: s.thrown.s, e: s.thrown.e }; if (s.phase !== 'result') flying = []; }
      S = s; const now = performance.now();
      for (const p of s.players) { const h = hop.get(p.id); if (!h) hop.set(p.id, { n: p.n, at: -1e9 }); else if (p.n !== h.n) { if (p.n > h.n && now - h.at > 260) h.at = now; h.n = p.n; } }
      if (hop.size > s.players.length + 200) hop.clear();
    },
  };
};
