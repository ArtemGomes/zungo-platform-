// Пульт ведучого: сцени, «Готую», «На екрані», перехід і керування грою.
// Кожна запущена гра має дві сторінки: host (її веде сервер, тут вона захована й відкривається кнопкою «Налаштувати»)
// і show (те, що бачать гості). Стан гри та команди йдуть через той самий канал, що й екран для гостей (funhost-game.js).
const $ = (id) => document.getElementById(id);
const { h, key } = PULT;
const game = (id) => [id, PULT.games[id].name];
// Порядок сцен — це порядок клавіш 2–9 і 0. Нові сцени додаємо в кінець, щоб звичні клавіші не змінювались.
const FIXED = [...['evening-quiz', 'catch-moment', 'loud-races', 'photo-tree', 'ceremony', 'greetings-wall', 'who-among-us'].map(game), ['dj', 'Екран діджея'], game('yalynkobud'), game('random-number')];
const SHORT = { 'evening-quiz': 'Вікторина', ceremony: 'Нагородження', 'random-number': 'Генератор' }; // щоб уміщалось під картинкою
const fromSite = new Set(); // ігри, яких у цій версії застосунку ще немає (див. findNew)
const NAME = Object.fromEntries(FIXED), isGame = (id) => Boolean(PULT.games[id]);

const keep = (k, v) => { try { localStorage.setItem('es_pult_' + k, JSON.stringify(v)); return true; } catch { return false; } };
const kept = (k, d) => { try { return { ...d, ...JSON.parse(localStorage.getItem('es_pult_' + k)) }; } catch { return d; } };
// Заставка й сцени, які додав ведучий: влаштовані однаково (див. splash.js). splash — та, яку зараз налаштовують.
function loadSplash(id, name) {
  const s = kept(id, { name, title: '', text: '', theme: 'night', items: [], pick: '' });
  return { ...s, words: { show: true, pos: 4, size: 1, color: '', ...s.words }, clock: { on: false, min: 10, label: 'Починаємо за', done: 'Починаємо!', end: 0, ...s.clock }, at: 0, run: 0, pause: false };
}
const SPLASHES = kept('scenes', { ids: null }).ids || ['splash'], isSplash = (id) => SPLASHES.includes(id);
const splashes = Object.fromEntries(SPLASHES.map((id) => [id, loadSplash(id, id === 'splash' ? 'Заставка' : 'Сцена')]));
if (!localStorage.getItem('es_pult_scenes')) { // у beta.7 були готові «Вітаємо», «Перерва», «Дякуємо»: лишаємо тільки ті, які ведучий змінив
  if (splashes.splash.name === 'Вітаємо') splashes.splash.name = 'Заставка';
  for (const [id, name] of [['splash2', 'Перерва'], ['splash3', 'Дякуємо']]) if (localStorage.getItem('es_pult_' + id)) {
    const s = loadSplash(id, name); if (s.items.length || s.text || s.clock.on || s.theme !== 'night' || !s.words.show || s.words.pos !== 4 || s.words.size !== 1 || s.words.color || s.title !== name || s.name !== name) { SPLASHES.push(id); splashes[id] = s; }
  }
  keep('scenes', { ids: SPLASHES });
}
const cover = (id) => (fromSite.has(id) ? '/games/' + id + '/cover.jpg' : 'cover/' + id);
const scenes = () => ['splash', ...FIXED.map(([id]) => id), ...SPLASHES.slice(1)];
let splash = splashes.splash, back = null; // back — куди вертає повторне L
const nameOf = (id) => (isSplash(id) ? splashes[id].name : NAME[id]);
const opts = kept('opts', { ms: 500 });
const FADES = [0, 300, 500, 1000, 1500, 2000, 3000, 5000];

const runs = new Map(); // запущена сцена → { host, show, showUrl, ch, state, ui, heard, tab }
let prev = 'splash', live = null, black = false, mute = false, over = null, focusOn = 'live';
let screens = { screens: [], target: null, on: false, size: { width: 1920, height: 1080 } };

/* ---------- Сторінки ігор ---------- */

function webview(scene, role, url) {
  const v = document.createElement('webview');
  v.setAttribute('src', 'about:blank'); v.dataset.role = role;
  let placed = false;
  v.addEventListener('dom-ready', () => {
    v.ready = true; sounds();
    if (!placed) { placed = true; app.send('web', { id: v.getWebContentsId(), url, scene, role }); }
  });
  $('views').append(v);
  return v;
}

function start(scene, url) {
  if (isSplash(scene)) return;
  const old = runs.get(scene);
  if (old) { if (url && url !== old.url) { stop(scene); return start(scene, url); } return; }
  if (scene === 'dj') {
    const r = { url, tab: 'style', host: webview(scene, 'dj', url || location.origin + '/dj/screen.html') };
    r.host.addEventListener('did-finish-load', () => { r.look = null; DJ.tidy(r.host); lookAtDj(); });
    runs.set(scene, r);
  }
  else {
    const demo = url && new URL(url).pathname.startsWith('/demo/') || url && new URL(url).searchParams.has('demo');
    const r = { url, state: null, ui: {}, heard: 0, tab: '', auto: true, demo };
    r.ch = new BroadcastChannel('fh_show_' + scene + (demo ? '_demo' : ''));
    r.ch.onmessage = (e) => hear(scene, r, e.data);
    r.host = webview(scene, 'host', url || location.origin + '/games/' + scene + '/host.html');
    r.host.addEventListener('did-finish-load', () => {
      if (r.host.getURL() === 'about:blank') return;
      r.ch.postMessage({ k: 'panel', first: true });
      // Гра чекає на вибір (яка вікторина, які налаштування) або на вхід: показуємо її сторінку.
      clearTimeout(r.wait); r.wait = setTimeout(() => { if (!r.state && runs.get(scene) === r && !over && (prev === scene || live === scene)) open(scene, true); }, 1800);
    });
    runs.set(scene, r);
  }
  paint();
}

function stop(scene) {
  const r = runs.get(scene); if (!r) return;
  runs.delete(scene); clearTimeout(r.wait); if (r.ch) r.ch.close();
  if (r.show) r.show.remove(); r.host.remove();
  if (over === scene) close();
  paint();
}

function hear(scene, r, m) {
  if (m.k === 'state') { const first = !r.state; r.state = m.state; r.heard = Date.now(); if (first) { if (over === scene && r.auto) close(); paint(); } else paintGame(scene); }
  else if (m.k === 'ui') { r.ui = m.ui || {}; paintGame(scene); }
  else if (m.k === 'wait') { r.state = null; paint(); }
}
setInterval(() => { for (const r of runs.values()) if (r.ch) r.ch.postMessage({ k: 'panel' }); }, 1000);

app.on('page', ({ scene, show }) => { const r = runs.get(scene); if (r && show !== r.showUrl) { r.showUrl = show; if (r.show) { r.show.remove(); r.show = null; } paint(); } });
app.on('leave', () => close());
app.on('open', ({ scene, url }) => { if (!NAME[scene]) return; select(scene); start(scene, url); });

/* ---------- Дії ---------- */

const ready = (id) => isSplash(id) || (runs.has(id) && (id === 'dj' || Boolean(runs.get(id).state)));

function select(id) {
  if (id !== live) { prev = id; focusOn = 'prev'; } else focusOn = 'live';
  paint();
}

async function take(id = prev) {
  if (id !== live && !ready(id)) return runs.has(id) ? open(id, true) : start(id);
  if (id === live && !black && screens.on) return;
  if (id !== live) { const old = live; if (old && !isSplash(old)) back = old; live = id; if (prev === id) prev = old || (isSplash(id) ? 'evening-quiz' : 'splash'); }
  if (isSplash(live)) Edit.fresh(splashes[live]);
  black = false; focusOn = 'live';
  await fadeLive();
  paint(true);
}
// «На екрані» в пульті теж змінюється плавно: знімок попередньої картинки лягає зверху й розчиняється, поки те саме триває на проєкторі.
async function fadeLive() {
  if (!opts.ms || over) return;
  const r = $('lSlot').getBoundingClientRect(), late = new Promise((done) => setTimeout(done, 150));
  const shot = await Promise.race([app.snap({ x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) }).catch(() => null), late]);
  if (!shot) return;
  const i = h('img', 'was'); i.alt = ''; i.src = URL.createObjectURL(new Blob([shot], { type: 'image/jpeg' })); await i.decode().catch(() => {});
  $('lSlot').querySelectorAll('.was').forEach((n) => n.remove()); $('lSlot').append(i);
  i.animate([{ opacity: 1 }, { opacity: 0 }], { duration: opts.ms, fill: 'forwards' }).onfinish = () => { URL.revokeObjectURL(i.src); i.remove(); };
}
// Заставка вмикається одразу, повторне натискання повертає попередню сцену.
const lastSplash = () => SPLASHES.find((id) => splashes[id] === splash);
const toggleSplash = () => (isSplash(live) ? back && ready(back) && take(back) : take(lastSplash()));
const toggleBlack = () => { if (!live) return; black = !black; paint(); };
const toggleMute = () => { mute = !mute; paint(); };

function open(id, auto) { const r = runs.get(id); if (!r) return; over = id; r.auto = Boolean(auto); paint(); r.host.focus(); }
function close() { if (!over) return; over = null; document.activeElement?.blur(); window.focus(); paint(); }

function ask(text) {
  const d = $('ask'); d.querySelector('p').textContent = text; d.showModal();
  return new Promise((done) => { d.onclose = () => done(d.returnValue === 'yes'); d.returnValue = 'no'; });
}
$('ask').onclick = (e) => { if (e.target.value) $('ask').close(e.target.value); };

// V лише виводить. Гру запускає тільки кнопка: зайве натискання V не має почати оплачений день.
const takeByKey = () => { if (!isGame(prev) || runs.has(prev)) return take(); $('take').classList.remove('nudge'); void $('take').offsetWidth; $('take').classList.add('nudge'); };
// QR-код на екрані діджея: та сама кнопка сторінки, що й у вкладці «Музика й QR».
const toggleQr = async () => { const r = runs.get('dj'); if (!r || (live !== 'dj' && prev !== 'dj')) return; await r.host.executeJavaScript("document.querySelector('#hideqr')?.click();0").catch(() => {}); lookAtDj(); };
const KEYS = { KeyV: takeByKey, KeyB: toggleBlack, KeyL: toggleSplash, KeyM: toggleMute, KeyQ: toggleQr };
// 1 вибирає заставку, а повторно — наступну сцену ведучого; 2–9 і 0 (десята) — решта сцен за порядком у FIXED.
function pickByDigit(n) {
  if (n > 1) return select(FIXED[n - 2][0]);
  const now = focusOn === 'live' && live ? live : prev; select(isSplash(now) ? SPLASHES[(SPLASHES.indexOf(now) + 1) % SPLASHES.length] : lastSplash());
}
const STEP = { ' ': ' ', Enter: 'Enter', ArrowRight: 'ArrowRight', ArrowLeft: 'ArrowLeft', PageDown: 'PageDown', PageUp: 'PageUp' };
addEventListener('keydown', (e) => {
  const at = e.target;
  if (over || $('ask').open || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName)) return;
  if (/^(Digit|Numpad)[0-9]$/.test(e.code)) { if (!e.repeat) pickByDigit(Number(e.code.slice(-1)) || 10); return; }
  if (KEYS[e.code]) { e.preventDefault(); if (!e.repeat) KEYS[e.code](); return; }
  // Пробіл, стрілки й клікер ведуть гру, яка на екрані. Кнопку, вибрану з клавіатури, пробіл натискає як звичайно.
  if (STEP[e.key] && !(at.matches('button:focus-visible') && /^( |Enter)$/.test(e.key))) { e.preventDefault(); if (e.repeat || black) return; const r = runs.get(live); if (isSplash(live)) Edit.press(splashes[live], e.key); else if (r && r.ch) r.ch.postMessage({ k: 'key', key: e.key }); }
});
// Після клацання мишкою фокус на кнопці не лишаємо: інакше пробіл натискав би її, а не вів гру.
addEventListener('click', (e) => { const b = e.target.closest?.('button'); if (b && e.detail) b.blur(); });

/* ---------- Малювання ---------- */

const drawn = new WeakMap();
// Блок перебудовується лише тоді, коли змінились його дані, тож натискання й текст не губляться.
function patch(root, blocks, scope = '') {
  const old = new Map([...root.children].map((n) => [n.dataset.b, n])); let last = null;
  for (const b of blocks.filter(Boolean)) {
    const id = scope + b.id, sig = JSON.stringify(b.data === undefined ? null : b.data);
    let n = old.get(id); old.delete(id);
    const typing = n && n.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    if (!n || (drawn.get(n) !== sig && !typing)) { const m = b.build(); m.dataset.b = id; drawn.set(m, sig); if (n) n.replaceWith(m); n = m; }
    const at = last ? last.nextSibling : root.firstChild;
    if (at !== n) root.insertBefore(n, at);
    last = n;
  }
  old.forEach((n) => n.remove());
}

function paint(taken) {
  // Сторінки для гостей тримаємо лише для двох сцен: тієї, що на екрані, і тієї, що готується.
  for (const [id, r] of runs) if (r.ch) {
    const need = (id === live || id === prev) && r.showUrl && (r.state || id === live);
    if (need && !r.show) r.show = webview(id, 'show', r.showUrl);
    if (!need && r.show) { r.show.remove(); r.show = null; }
  }
  document.body.classList.toggle('is-black', black);
  document.body.classList.toggle('over', Boolean(over));
  $('title').textContent = splashes.splash.title || 'Event Space';
  $('pName').textContent = nameOf(prev); $('lName').textContent = live ? nameOf(live) : '';
  const r = runs.get(prev), setup = $('setup');
  setup.hidden = !r || prev === 'dj'; setup.textContent = 'Налаштувати гру';
  $('take').disabled = false;
  $('take').firstElementChild.textContent = isSplash(prev) || r ? 'Вивести' : prev === 'dj' ? 'Відкрити' : 'Запустити';
  $('take').lastElementChild.hidden = isGame(prev) && !r;
  $('fade').value = opts.ms; document.documentElement.style.setProperty('--fade', opts.ms + 'ms');
  $('black').setAttribute('aria-pressed', black); $('black').disabled = !live;
  $('splash').setAttribute('aria-pressed', isSplash(live)); $('mute').setAttribute('aria-pressed', mute);
  patch($('scenes'), scenes().map((id, i) => ({ id, data: [id === live, id === prev, runs.has(id), nameOf(id)], build: () => {
    const name = nameOf(id), digit = i <= Math.min(FIXED.length, 9) ? String((i + 1) % 10) : ''; // на десятій сцені клавіша 0, далі без клавіші
    const b = h('button', id === live ? 'is-live' : id === prev ? 'is-prev' : ''); b.type = 'button'; b.title = name;
    let pic; if (isSplash(id)) { pic = h('div', 'pic'); pic.append(h('div')); } else if (id === 'dj') pic = h('div', 'pic dj', 'DJ'); else { pic = h('img', 'pic'); pic.alt = ''; pic.src = cover(id); pic.onerror = () => pic.replaceWith(h('div', 'pic dj', name[0])); }
    if (digit) b.append(h('kbd', '', digit)); b.append(pic, h('p', '', SHORT[id] || name)); if (runs.has(id)) b.append(h('span', 'run', 'відкрито'));
    b.setAttribute('aria-label', name + (id === live ? ', на екрані' : id === prev ? ', готую' : '')); b.onclick = () => select(id); return b;
  } })));
  scenes().forEach((id, i) => isSplash(id) && Splash.draw($('scenes').children[i].querySelector('.pic > div'), { ...splashes[id], at: 0, clock: { ...splashes[id].clock, end: 0 } }, { thumb: true }));
  empty($('pEmpty'), prev, false); empty($('lEmpty'), live, true); Edit.paintSlots();
  $('over').hidden = !over;
  if (over) { $('oName').textContent = NAME[over]; $('oText').textContent = over === live ? 'Гості далі бачать гру без кнопок' : 'Гості цього не бачать'; }
  paintScreens(); place(); sounds(); paintGame();
  app.send('show', {
    live, black, mute, ms: opts.ms, splash: splashes[live], take: taken === true,
    want: [...runs].filter(([id, x]) => x.ch && x.showUrl && x.show && (id === live || id === prev)).map(([id, x]) => ({ id, url: x.showUrl })),
  });
}

// Що видно у віконці, поки там немає сторінки гри.
function empty(el, id, isLive) {
  const r = runs.get(id), sig = JSON.stringify([id, isLive, Boolean(r), r && Boolean(r.state)]);
  if (el.dataset.sig === sig) return; el.dataset.sig = sig;
  el.className = 'empty'; el.style.cssText = ''; el.replaceChildren();
  if (!id) { el.append(h('p', '', 'Гості ще нічого не бачать. Підготуйте сцену ліворуч і натисніть «Вивести».')); return; }
  if (isSplash(id)) { el.append(h('p', '', 'Додайте фото, відео чи слайд-шоу або впишіть напис для заставки.')); return; }
  if (isGame(id)) { el.classList.add('cover'); el.style.backgroundImage = `url("${cover(id)}")`; }
  if (!r) { if (id === 'dj') el.append(h('p', '', 'Фон, що рухається під музику, і QR-код для замовлення пісень.')); } else if (isGame(id) && !r.state) {
    const b = h('button', 'k go', 'Налаштувати гру'); b.type = 'button'; b.onclick = () => open(id, true);
    el.append(h('p', '', 'Гра чекає на ваші налаштування.'), b);
  }
}

// Ставить кожну сторінку у своє віконце. Самі сторінки не переносимо в інше місце документа: вони б перезавантажились.
function place() {
  const { width, height } = screens.size; document.documentElement.style.setProperty('--ar', width / height);
  const put = (v, slot, full) => {
    v.classList.toggle('seen', Boolean(slot)); v.classList.toggle('full', Boolean(full)); v.classList.toggle('in-live', slot === $('lSlot'));
    let w = width, hh = height, t = '';
    if (v.dataset.role === 'dj') { // не більший за вікно: те, що не вмістилось, на проєкторі було б обрізане
      const k = Math.min(1, innerWidth / w, innerHeight / hh); w = Math.floor(w * k); hh = Math.round(w * height / width);
    } else if (full || (!slot && v.dataset.role === 'host')) { w = Math.max(innerWidth, 1100); hh = Math.max(innerHeight - 46, 600); t = 'translate(0,46px)'; }
    else if (slot) { const r = slot.getBoundingClientRect(), s = r.width / w; t = `translate(${r.left}px,${r.top}px) scale(${s})`; }
    const css = { width: w + 'px', height: hh + 'px', transform: t }; for (const k in css) if (v.style[k] !== css[k]) v.style[k] = css[k];
  };
  const slotOf = (id) => (over ? null : id === live ? $('lSlot') : id === prev ? $('pSlot') : null);
  for (const [id, r] of runs) {
    if (r.ch) { put(r.host, null, over === id); if (r.show) put(r.show, r.state ? slotOf(id) : null); }
    else { put(r.host, null); r.host.classList.add('under'); }
  }
  const dj = runs.has('dj') ? slotOf('dj') : null, v = $('djView');
  v.classList.toggle('seen', Boolean(dj)); v.classList.toggle('in-live', dj === $('lSlot'));
  if (dj) { const r = dj.getBoundingClientRect(); Object.assign(v.style, { width: r.width + 'px', height: r.height + 'px', transform: `translate(${r.left}px,${r.top}px)` }); }
  if (Boolean(dj) !== Boolean(v.srcObject)) { if (dj) app.send('dj:mirror'); else { v.srcObject.getTracks().forEach((t) => t.stop()); v.srcObject = null; } }
}
// Картинка екрана діджея у віконці пульта. main.js викликає цю функцію як «дію користувача».
async function mirrorDj() {
  const v = $('djView'); if (v.srcObject || mirrorDj.busy) return;
  mirrorDj.busy = true;
  try { // розмір той самий, що просить проєктор: джерело спільне, і менший запит погіршив би картинку там
    const s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 60, width: 1920, height: 1080 }, audio: false });
    s.getVideoTracks()[0].onended = () => { v.srcObject = null; setTimeout(place, 500); };
    v.srcObject = s; await v.play();
  } catch { setTimeout(place, 1500); }
  mirrorDj.busy = false;
}
addEventListener('resize', place);
new ResizeObserver(place).observe($('pSlot'));

// Звук іде з одного місця: з вікна на проєкторі, а поки його немає, з «На екрані».
function sounds() {
  const set = (v, off) => { if (v && v.ready) try { v.setAudioMuted(off); } catch { /* сторінка ще відкривається */ } };
  for (const [id, r] of runs) {
    set(r.host, mute || !(id === live || over === id)); set(r.show, mute || screens.on || id !== live);
  }
}

/* ---------- Керування грою ---------- */

// Екрани керування спільні з пультом у Telegram, де ведучий тримає телефон. Тут замінюємо фрази, які для комп'ютера неправильні.
const WORDS = { 'Грає на ноутбуці. Якщо тихо, один раз клацніть мишкою на сторінці гри.': 'Чути там, де гру бачать гості.', 'Перемішування запитань і відповідей обирають на ноутбуці перед запуском вікторини.': 'Перемішування запитань і відповідей обирають перед запуском вікторини.', 'Картинка збережеться на ноутбуці.': 'Картинка збережеться на цьому комп’ютері.', 'Архів збережеться на ноутбуці.': 'Архів збережеться на цьому комп’ютері.', 'Можна зберегти всі фото на ноутбук.': 'Можна зберегти всі фото на цей комп’ютер.', 'Чекаємо на ноутбук': 'Церемонія відкривається', 'Відкрийте церемонію на ноутбуці.': '', 'Наступний слайд бачите лише ви, не показуйте телефон гостям.': 'Наступний слайд бачите лише ви.', 'Свої набори створюють на ноутбуці, у лобі гри.': 'Свої набори створюють у лобі гри: «Усі кнопки гри».' };
const here = (node) => { const w = document.createTreeWalker(node, NodeFilter.SHOW_TEXT); for (let t; (t = w.nextNode());) if (t.data in WORDS) t.data = WORDS[t.data]; else if (t.data.startsWith('Торкніться')) t.data = t.data.replace('Торкніться', 'Клацніть'); return node; };

const send = (r, m) => r.ch.postMessage({ k: 'do', m });
let busyUntil = 0, lastStep = '';
function paintTabs(id, r, v) {
  patch($('ptabs'), v.tabs.map((t) => ({ id: id + t.id, data: [t.name, t.n || 0, t.id === r.tab], build: () => { const b = h('button', '', t.name); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', t.id === r.tab); if (t.n) b.append(h('b', '', t.n)); b.onclick = () => { r.tab = t.id; paintGame(); }; return b; } })));
}
function paintGame(only) {
  const choice = [live, prev].filter(Boolean);
  const id = focusOn === 'prev' && choice.includes(prev) ? prev : choice.includes(live) ? live : choice[0];
  if (only && only !== id) return;
  patch($('which'), choice.map((g) => ({ id: g, data: [g === id, g === live, nameOf(g)], build: () => { const b = h('button', g === live ? 'l' : ''); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', g === id); b.append(h('i'), nameOf(g)); b.onclick = () => { focusOn = g === live ? 'live' : 'prev'; paintGame(); }; return b; } })));
  const r = runs.get(id), blank = (sig, text, ...buttons) => { patch($('ptabs'), []); patch($('pfoot'), []); patch($('pmain'), [{ id: 'blank' + sig, build: () => { const d = h('div', 'blank'); d.append(h('p', '', text), ...buttons); return d; } }]); };
  $('note').textContent = r && r.state && Date.now() - r.heard > 5000 ? 'Немає зв’язку з грою. Підключаюсь знову.' : r && r.state && typeof r.state.demoLeft === 'number' ? 'Демо: залишилось ' + Math.floor(r.state.demoLeft / 60) + ':' + String(r.state.demoLeft % 60).padStart(2, '0') : '';
  if (isSplash(id)) { splash = splashes[id]; Edit.paintWords(); return Edit.paintDock(id); }
  if (id === 'dj') return r ? paintDj(r) : blank('offdj', 'Відкрийте екран діджея, і тут з’являться стилі, кольори, логотип і джерело музики.', key('Відкрити', 'main', () => start('dj')));
  if (!r) return blank('off' + id, 'Гру ще не запущено. Клацніть «Запустити»: гості її не побачать, доки не натиснете «Вивести».');
  if (!r.state) return blank('set' + id, 'Гра чекає на ваші налаштування.', key('Налаштувати гру', 'main', () => open(id, true)));
  const x = { laptop: true, get s() { return r.state; },
    // Свою зміну налаштувань видно одразу: наступна дія бере її, а не чекає відповіді сервера (так само в tg/pult.js).
    send: (m) => { if (m.t === 'settings' && r.state?.settings) Object.assign(r.state.settings, m.settings); send(r, m); },
    cmd: (what, more) => send(r, { t: 'cmd', do: what, ...more }), page: (what) => { send(r, { t: 'cmd', do: what }); open(id); }, ask: async (text, fn) => { if (await ask(text)) fn(); }, paint: () => paintGame() };
  const look = () => PULT.games[id].view(r.state, r.ui || {}, x);
  let v; try { v = look(); } catch { return blank('own' + id, 'Керуйте цією грою на її сторінці.', key('Відкрити гру', 'main', () => open(id))); }
  if (!v.tabs.some((t) => t.id === r.tab)) r.tab = v.tabs[0].id;
  paintTabs(id, r, v);
  patch($('pmain'), v.tabs.find((t) => t.id === r.tab).blocks.filter(Boolean).map((b) => ({ ...b, build: () => here(b.build()) })), id + r.tab + ':');
  const side = (v.side || []).filter(Boolean);
  side.push({ text: 'Усі кнопки гри', go: () => open(id) }, { text: 'Закрити гру', off: id === live, go: async () => { if (await ask(id === 'random-number' ? 'Закрити генератор чисел?' : 'Закрити гру «' + NAME[id] + '»? Гостей у ній буде від’єднано.')) stop(id); } });
  patch($('pfoot'), [{ id: 'foot', data: [id, id === live, v.main && [v.main.text, v.main.off], side.map((b) => [b.text, b.off])], build: () => {
    const d = h('div');
    if (v.main) {
      const text = v.main.text, step = id + text.replace(/\d+/g, '');
      // Коли крок гри змінився, кнопка третину секунди мовчить: подвійне натискання не перескочить наступний крок.
      if (lastStep !== step) { if (lastStep) busyUntil = Date.now() + 350; lastStep = step; }
      const b = key(text, 'main', () => { if (Date.now() < busyUntil) return; busyUntil = Date.now() + 500; const cur = look().main; if (cur && !cur.off && cur.text === text) cur.go(); }, v.main.off);
      if (id === live && !v.main.skip) b.append(h('kbd', '', 'Пробіл')); // skip — дострокове завершення, пробіл і клікер його не роблять
      d.append(b);
    }
    side.forEach((b) => d.append(key(b.text, '', b.go, b.off))); return d;
  } }]);
}

// Екран діджея: ті самі налаштування, що на його сторінці, але гості їх не бачать.
function paintDj(r) {
  $('note').textContent = '';
  if (!r.look) { patch($('ptabs'), []); patch($('pfoot'), []); return patch($('pmain'), [{ id: 'djwait', build: () => h('p', 'blank', 'Відкриваю екран діджея…') }]); }
  const v = DJ.view(r.look, { run: async (code) => { try { await r.host.executeJavaScript(code, true); } catch { /* сторінка перезавантажується */ } lookAtDj(); }, site: (path) => app.send('site', path) });
  if (!v.tabs.some((t) => t.id === r.tab)) r.tab = v.tabs[0].id;
  paintTabs('dj', r, v);
  patch($('pmain'), v.tabs.find((t) => t.id === r.tab).blocks, 'dj' + r.tab + ':');
  patch($('pfoot'), live === 'dj' ? [] : [{ id: 'djfoot', build: () => { const d = h('div'); d.append(key('Закрити екран діджея', '', () => stop('dj'))); return d; } }]);
}
async function lookAtDj() {
  const r = runs.get('dj'); if (!r || !r.host.ready) return;
  let look = null; try { look = await r.host.executeJavaScript(DJ.LOOK); } catch { /* сторінка ще відкривається */ }
  r.look = look; paintGame('dj');
}
setInterval(() => { if (runs.has('dj') && !over) lookAtDj(); }, 700);

/* ---------- Верхня смуга ---------- */

function paintScreens() {
  const many = screens.screens.length > 1, sel = $('screens'), off = $('off');
  $('scr').className = 'lamp ' + (screens.on ? '' : many ? 'idle' : 'bad'); $('scr').firstElementChild.textContent = many ? '' : 'Другого екрана немає'; $('scr').title = many ? 'Екран для гостей' : 'Під’єднайте проєктор чи монітор. Якщо він уже під’єднаний, виберіть у налаштуваннях системи «розширити», а не «дублювати».';
  sel.hidden = !many;
  const sig = JSON.stringify([screens.screens, screens.target]); if (sel.dataset.sig !== sig) { sel.dataset.sig = sig; sel.replaceChildren(...screens.screens.map((s) => new Option(s.name, s.id, false, s.id === screens.target))); }
  off.hidden = !live || !many; off.textContent = screens.on ? 'Прибрати з проєктора' : 'Показати на проєкторі';
}
let sizeWas = '';
app.on('screens', (s) => { screens = s; paintScreens(); sounds(); Edit.paintSlots(); const now = JSON.stringify(s.size); if (now !== sizeWas) { sizeWas = now; place(); } });

async function signin() {
  let r; try { r = await fetch('/api/auth/me', { credentials: 'include', cache: 'no-store' }); } catch { return; }
  const b = $('site'); b.textContent = r.status === 401 ? 'Увійти' : 'Кабінет'; b.classList.toggle('go', r.status === 401);
}
app.on('signin', signin);
// Зв'язок із сервером: питаємо кожні 3 с, тож про слабкий Wi-Fi ведучий дізнається раніше, ніж завмре гра.
let asking = false, slow = 0;
async function net() {
  if (asking) return; asking = true;
  const from = performance.now(); let ok = false;
  try { ok = (await fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(5000) })).ok; } catch { /* немає зв'язку */ }
  asking = false; slow = ok && performance.now() - from > 1500 ? slow + 1 : 0;
  const was = $('net').dataset.ok, weak = slow > 1; $('net').dataset.ok = ok; $('net').className = 'lamp' + (!ok ? ' bad' : weak ? ' weak' : ''); $('net').textContent = !ok ? 'Немає інтернету' : weak ? 'Інтернет повільний' : 'Інтернет';
  $('net').title = ok && !weak ? '' : 'Перейдіть на інший інтернет, наприклад роздачу з телефона. Гра й гості збережуться.';
  if (ok && was !== 'true') { signin(); findNew(); }
}
const clock = () => { $('clock').textContent = new Date().toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' }); };

// Гра, яка вийшла на сайті після цієї збірки, з'являється в кінці списку сама. Відомі ігри лишаються зі збірки: саме їх
// перевірено з цим пультом. Немає інтернету чи файл зламаний — пульт працює, як працював.
let looked = false;
async function findNew() {
  if (looked) return; looked = true;
  const mine = window.PULT, get = async (url) => { const res = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(8000) }); if (!res.ok) throw new Error(url); return res.text(); };
  try {
    const code = h('script'); code.textContent = await get('/tg/games.js');
    let games; try { document.head.append(code); games = window.PULT.games; } finally { window.PULT = mine; code.remove(); }
    for (const [id, g] of Object.entries(games)) {
      if (mine.games[id] || !/^[a-z0-9-]+$/.test(id) || typeof g.view !== 'function' || !g.name) continue;
      if (!(await get('/games/' + id + '/host.html').catch(() => '')).includes('fh-show')) continue; // без екрана для гостей вони бачили б кнопки
      mine.games[id] = g; NAME[id] = g.name; fromSite.add(id); FIXED.push([id, g.name]);
    }
    if (fromSite.size) paint();
  } catch { looked = false; }
}

/* ---------- Запуск ---------- */

document.body.classList.add(app.platform === 'darwin' ? 'mac' : app.platform);
$('take').onclick = () => take(); $('black').onclick = toggleBlack; $('splash').onclick = toggleSplash; $('mute').onclick = toggleMute;
$('fade').replaceChildren(...FADES.map((ms) => new Option(ms ? 'Плавно, ' + String(ms / 1000).replace('.', ',') + ' с' : 'Перехід одразу', ms)));
$('fade').onchange = (e) => { opts.ms = Number(e.target.value); keep('opts', opts); e.target.blur(); paint(); };
$('add').onclick = Edit.addScene;
$('setup').onclick = () => open(prev); $('oDone').onclick = close;
$('off').onclick = () => app.send(screens.on ? 'output:off' : 'output:on');
$('screens').onchange = (e) => { app.send('screens:pick', Number(e.target.value)); e.target.blur(); };
$('site').onclick = () => app.send('site', $('site').textContent === 'Увійти' ? '/#account' : '/');
Edit.paintWords(); clock(); setInterval(clock, 1000); net(); setInterval(net, 3000); addEventListener('online', net); addEventListener('offline', net); setInterval(() => paintGame(), 2000);
paint(); app.send('hello'); Edit.migrate();
