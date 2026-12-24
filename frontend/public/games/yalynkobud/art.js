// Піксельні малюнки «Ялинкобуда» для великого екрана й телефона. Сцена 480×270, збільшує її CSS (image-rendering: pixelated).
// Картинки: bg (площа), tree (стовбур, каркаси ярусів і 7 станів ялинки), site (риштування), men (чоловічки), items (дрібниці).
window.ART = (() => {
  const W = 480, H = 270, BX = 236, BY = 226, INK = '#1a1030';
  const TIERS = [[0, 86, 34], [24, 76, 34], [47, 66, 32], [69, 55, 31], [90, 44, 29], [110, 33, 27], [128, 22, 24]]; // низ над землею, півширина, висота
  const COLS = ['#ffd23e', '#ff5a5a', '#5bd0ff', '#ff8fd8', '#8dff7a'];
  const POSE = { idle: 0, walk: 1, carry: 2, climb: 3, cheer: 4, reach: 5, hammer: 6 };
  const ITEM = { cat: [0, 0, 64, 54], star2: [66, 0, 34, 32], star: [102, 0, 17, 16], branch: [122, 2, 26, 14], gift0: [150, 1, 16, 18], gift1: [168, 1, 15, 23], gift2: [186, 1, 13, 16] };
  // іграшки на ялинці: ярус, зсув від стовбура, висота над низом ярусу
  const ORNS = [[0, -62, 12], [0, -38, 9], [0, -12, 6], [0, 18, 7], [0, 46, 9], [0, 68, 13], [1, -52, 12], [1, -26, 8], [1, 4, 7], [1, 32, 9], [1, 56, 13], [2, -44, 11], [2, -16, 8], [2, 14, 8], [2, 42, 12], [3, -34, 11], [3, -6, 8], [3, 24, 9], [4, -26, 11], [4, 2, 8], [4, 22, 11], [5, -15, 9], [5, 10, 9], [6, -4, 6]]
    .map(([t, dx, dy], j) => ({ t, x: BX + dx, y: BY - 8 - TIERS[t][0] - dy - 3, c: j * 5 % 6 }));
  const img = {};
  const load = names => Promise.all(names.map(n => new Promise((ok, no) => { const i = img[n] = new Image(); i.onload = ok; i.onerror = no; i.src = 'img/' + n + '.png'; })));
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  const rect = (g, x, y, w, h, c) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); };
  const item = (g, name, x, y) => { const [a, b, w, h] = ITEM[name]; g.drawImage(img.items, a, b, w, h, Math.round(x), Math.round(y), w, h); };
  // іграшка: r = 3 (мала) або 5 (велика), x та y — центр
  const orn = (g, x, y, c, big) => big ? g.drawImage(img.items, 145 + c * 16, 39, 14, 16, Math.round(x) - 7, Math.round(y) - 9, 14, 16) : g.drawImage(img.items, 69 + c * 12, 41, 11, 12, Math.round(x) - 5, Math.round(y) - 7, 11, 12);
  // чоловічок: x — середина, y — земля під ногами, ph — фаза руху (ціле число = повний цикл)
  function man(g, k, pose, ph, x, y, flip, z) {
    const f = Math.floor((((ph % 1) + 1) % 1) * 12), sx = (POSE[pose] * 12 + f) * 40, s = z || 1;
    x = Math.round(x); y = Math.round(y);
    if (flip) { g.save(); g.translate(x, 0); g.scale(-1, 1); g.drawImage(img.men, sx, k * 46, 40, 46, -20 * s, y - 41 * s, 40 * s, 46 * s); g.restore(); }
    else g.drawImage(img.men, sx, k * 46, 40, 46, x - 20 * s, y - 41 * s, 40 * s, 46 * s);
  }
  const shadow = (g, x, y) => { rect(g, x - 5, y, 11, 2, 'rgba(26,16,48,.35)'); rect(g, x - 7, y, 15, 1, 'rgba(26,16,48,.25)'); };
  function spark(g, x, y, r) { x = Math.round(x); y = Math.round(y); rect(g, x - r, y, 2 * r + 1, 1, '#fff6c4'); rect(g, x, y - r, 1, 2 * r + 1, '#fff6c4'); rect(g, x - 1, y - 1, 3, 3, '#fff'); }

  // Світіння з «піксельним» розсипом замість плавного розмиття; кожне малюємо один раз і далі лише копіюємо.
  const glows = new Map();
  function glow(g, x, y, r, c, a) {
    const key = r + c; let s = glows.get(key);
    if (!s) {
      s = canvas(2 * r + 1, 2 * r + 1); const q = s.getContext('2d'), d = q.createImageData(s.width, s.height), n = parseInt(c.slice(1), 16);
      for (let j = 0; j <= 2 * r; j++) for (let i = 0; i <= 2 * r; i++) {
        const k = 1 - Math.hypot(i - r, j - r) / r; if (k <= 0) continue;
        let b = Math.floor(k * 4); if (k * 4 - b > ((i % 2) * 2 + (j % 2) * 3) % 4 / 4 + .12) b++;
        const o = (j * s.width + i) * 4; d.data[o] = n >> 16; d.data[o + 1] = n >> 8 & 255; d.data[o + 2] = n & 255; d.data[o + 3] = b / 4 * 255;
      }
      q.putImageData(d, 0, 0); glows.set(key, s);
    }
    g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = a; g.drawImage(s, Math.round(x) - r, Math.round(y) - r); g.restore();
  }

  // Ялинка в стані b (0…7 готових ярусів) на власному полотні 192×210; його лівий верхній кут у сцені — (140, 36).
  const TX = 140, TY = 36, tw = 192, th = 210, jag = Array.from({ length: tw }, (_, i) => Math.round(Math.sin(i * 1.7) * 2 + Math.sin(i * .63) * 2));
  const cell = (g, n) => g.drawImage(img.tree, n % 5 * tw, Math.floor(n / 5) * th, tw, th, 0, 0, tw, th);
  const tree = { c: canvas(tw, th), b: -1, edge: null };
  function drawTree(b) {
    b = Math.round(Math.max(0, Math.min(7, b)) * 60) / 60;
    if (tree.b === b) return tree;
    tree.b = b; const g = tree.c.getContext('2d'), full = Math.floor(b), part = b - full;
    g.clearRect(0, 0, tw, th); cell(g, 0);
    for (let i = 6; i >= full; i--) cell(g, 1 + i);
    if (full) cell(g, 7 + full);
    tree.edge = null;
    if (full < 7 && part > 0) { // новий ярус росте знизу вгору з нерівним краєм
      const [up, , h] = TIERS[full], e = BY - 8 - up + 10 - part * (h + 22) - TY, n = 8 + full, sx = n % 5 * tw, sy = Math.floor(n / 5) * th;
      for (let x = 0; x < tw; x++) { const y = Math.max(0, Math.round(e + jag[x])); g.drawImage(img.tree, sx + x, sy + y, 1, th - y, x, y, 1, th - y); }
      tree.edge = e + TY;
    }
    return tree;
  }
  // Дріт гірлянди: зигзагом знизу догори, точка на кожен крок
  const wire = [];
  for (let i = 0; i < 6; i++) { const [up, hw] = TIERS[i], w = hw * .82, row = []; for (let u = -20; u <= 20; u++) row.push([BX + Math.trunc(u / 20 * w), BY - 17 - up + Math.trunc((1 - (u / 20) ** 2) * 7)]); wire.push(...(i % 2 ? row.reverse() : row)); }
  function garland(g, k, t, dx) {
    const m = Math.floor(k * (wire.length - 1)), off = dx || (() => 0); g.fillStyle = '#0a2230';
    for (let i = 1; i <= m; i++) { const [x, y] = wire[i], x0 = wire[i - 1][0]; if (Math.abs(x - x0) < 8) g.fillRect(Math.min(x, x0) + off(y), y, Math.abs(x - x0) + 1, 1); }
    for (let i = 0; i <= m; i += 4) {
      const [x0, y] = wire[i], x = x0 + off(y), j = i / 4, fresh = k < 1 && m - i < 10, on = fresh || (j + Math.floor(t * 3)) % 4 !== 0, c = COLS[j % 5];
      if (on) glow(g, x, y + 1, fresh ? 9 : 6, c, fresh ? .6 : .45);
      rect(g, x - 1, y, 2, 3, c); if (on) rect(g, x - 1, y, 1, 1, '#fff'); else rect(g, x - 1, y, 2, 3, 'rgba(26,16,48,.5)');
    }
    if (k > 0 && k < 1) { const [x, y] = wire[m]; glow(g, x, y, 16, '#fff0b0', .7); spark(g, x, y, 3 + Math.floor(t * 12) % 3); }
  }
  return { W, H, BX, BY, INK, TIERS, COLS, ORNS, TX, TY, img, load, canvas, rect, item, orn, man, shadow, spark, glow, drawTree, garland, ease: k => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); } };
})();
