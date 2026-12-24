// Пульт Event Space у Telegram (Mini App). Вхід: підписані дані Telegram -> ключ пульта -> вебсокет гри в ролі «remote»
// (backend/src/games/engine.js). Самі екрани ігор описано в games.js, тут спільне: вхід, список ігор, зв'язок, оновлення сторінки.
// Розділи діджея «Пісні» (songs.js) і «Анкети» (forms.js) відкриваються так само, але дані беруть звичайними запитами, як сторінка діджея на сайті.
(function () {
  const $ = (id) => document.getElementById(id);
  const { h, icon, key } = PULT;
  const wa = () => (window.Telegram && window.Telegram.WebApp) || null;
  // Якщо скрипт Telegram не завантажився, ті самі дані є в адресі сторінки.
  const hashData = new URLSearchParams(location.hash.slice(1)).get('tgWebAppData') || '';
  const initData = () => (wa() && wa().initData) || hashData;

  let token = '', ws = null, room = null, S = null, tab = '', lastMsg = 0, retry = 0, listTimer = 0, busyUntil = 0, wanted = new URLSearchParams(location.search).get('room');
  // Розділи діджея: web означає «без вебсокета».
  const SONGS = { web: true, game: 'songs', room: '', offline: 'Немає зв’язку. Підключаюсь знову, замовлення гостей зберігаються.', poll: () => pollSongs() };
  const FORMS = { web: true, game: 'forms', room: '', offline: 'Немає зв’язку. Підключаюсь знову.', poll: () => pollForms() };
  let go = new URLSearchParams(location.search).get('go'), goForm = new URLSearchParams(location.search).get('id') || '';

  /* ---- Telegram ---- */
  function setupTelegram() {
    const t = wa(); if (!t || setupTelegram.done || !t.initData) return; setupTelegram.done = true;
    const safe = (f) => { try { f(); } catch (e) { /* стара версія Telegram */ } };
    safe(() => t.ready()); safe(() => t.expand());
    safe(() => t.setHeaderColor('#3a1e6a')); safe(() => t.setBackgroundColor('#3a1e6a')); safe(() => t.setBottomBarColor('#2a1450'));
    safe(() => t.disableVerticalSwipes()); // щоб гортання списку не закривало пульт
    safe(() => t.BackButton.onClick(goBack)); safe(() => t.onEvent('activated', wake));
    paintBack();
  }
  const backInTelegram = () => { const t = wa(); return Boolean(t && t.initData && t.isVersionAtLeast && t.isVersionAtLeast('6.1')); };
  function paintBack() { if (backInTelegram()) try { wa().BackButton[room ? 'show' : 'hide'](); } catch (e) { /* немає кнопки */ } }
  const buzz = () => { try { wa().HapticFeedback.impactOccurred('light'); } catch (e) { /* немає вібрації */ } };
  const confirmed = (text) => new Promise((ok) => {
    const t = wa();
    if (t && t.initData && t.isVersionAtLeast && t.isVersionAtLeast('6.2')) try { return t.showConfirm(text, ok); } catch (e) { /* нижче звичайне вікно */ }
    ok(window.confirm(text));
  });
  // Екран телефона не гасне, поки відкрито пульт (якщо телефон це дозволяє).
  let lock = null;
  function awake() { if (!document.hidden && room && navigator.wakeLock && (!lock || lock.released)) navigator.wakeLock.request('screen').then((l) => { lock = l; }).catch(() => {}); }

  /* ---- малювання: блок перебудовується лише тоді, коли змінились його дані, тож натискання й текст не губляться ---- */
  const drawn = new WeakMap();
  function patch(root, blocks) {
    const old = new Map([...root.children].map((n) => [n.dataset.b, n])); let prev = null;
    for (const b of blocks.filter(Boolean)) {
      const id = (root === $('main') ? tab + ':' : '') + b.id, sig = JSON.stringify(b.data === undefined ? null : b.data);
      let n = old.get(id); old.delete(id);
      const typing = n && n.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
      if (!n || (drawn.get(n) !== sig && !typing)) { const m = b.build(); m.dataset.b = id; drawn.set(m, sig); if (n) n.replaceWith(m); n = m; }
      const at = prev ? prev.nextSibling : root.firstChild;
      if (at !== n) root.insertBefore(n, at);
      prev = n;
    }
    old.forEach((n) => n.remove());
  }
  addEventListener('focusin', (e) => { if (/INPUT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'color') document.body.classList.add('typing'); });
  // Панель унизу повертається із затримкою: інакше вона зрушить між дотиком до кнопки й самим натисканням.
  addEventListener('focusout', () => setTimeout(() => { const a = document.activeElement; if (!a || !/INPUT|TEXTAREA/.test(a.tagName)) document.body.classList.remove('typing'); paint(); }, 200));
  new ResizeObserver(() => document.body.style.setProperty('--foot', $('foot').offsetHeight + 'px')).observe($('foot'));

  /* ---- дії ---- */
  const online = () => Boolean(S && (room && room.web ? webLive : ws && ws.readyState === 1));
  function send(o) { if (online()) { buzz(); ws.send(JSON.stringify(o)); } }
  const ctx = {
    // Свою зміну налаштувань видно одразу: наступна дія бере її, а не чекає відповіді сервера.
    send: (o) => { if (o.t === 'settings' && online() && S.s.settings) Object.assign(S.s.settings, o.settings); send(o); },
    get s() { return S.s; }, // стан гри просто зараз
    cmd: (what, more) => send(Object.assign({ t: 'cmd', do: what }, more)),   // те, що виконує сторінка на ноутбуці
    ask: async (text, fn) => { if (await confirmed(text)) fn(); },
    paint: () => paint(),
    get laptop() { return Boolean(S && S.laptop); },
  };

  function paint() {
    if (!room) return;
    const web = room.web, def = web ? PULT[room.game] : PULT.games[room.game], title = (S && def.title && def.title(S.s)) || def.name;
    patch($('head'), [
      !backInTelegram() && { id: 'back', build: () => { const b = h('button', 'back'); b.type = 'button'; b.setAttribute('aria-label', 'Назад'); b.append(icon('back')); b.onclick = goBack; return b; } },
      { id: 'name', data: title, build: () => h('h1', '', title) },
      !web && { id: 'code', data: room.room, build: () => h('span', 'code', 'Код ' + room.room.replace(/(\d{3})(\d{3})/, '$1 $2')) },
    ]);
    const live = online(), notes = [];
    if (S && !live) notes.push(['bad', web ? room.offline : 'Немає зв’язку. Підключаюсь знову, гра тим часом триває.']);
    if (web && flashText) notes.push(['', flashText]);
    if (!web && live && !S.laptop) notes.push(['bad', 'Сторінку гри на ноутбуці закрито або вона без інтернету. Відкрийте її, щоб гості бачили гру.']);
    if (live && typeof S.demoLeft === 'number') notes.push(['', 'Демо: залишилось ' + Math.floor(S.demoLeft / 60) + ':' + String(S.demoLeft % 60).padStart(2, '0')]);
    patch($('notes'), notes.map(([c, t], i) => ({ id: 'n' + i, data: [c, t], build: () => h('p', 'note ' + c, t) })));
    $('main').inert = $('foot').inert = Boolean(S && !live);
    if (!S) { patch($('main'), [{ id: 'load', build: loading }]); return; }
    const look = () => (web ? (room === SONGS ? def.view(S.s, songsStart, songsCtx) : def.view(S.s, formsCtx)) : def.view(S.s, S.ui || {}, ctx)), v = look();
    if (!v.tabs.some((t) => t.id === tab)) tab = v.tabs[0].id;
    patch($('tabs'), v.tabs.length < 2 ? [] : v.tabs.map((t) => ({ id: 't-' + t.id, data: [t.name, t.n || 0, t.id === tab], build: () => {
      const b = h('button', '', t.name); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(t.id === tab));
      if (t.n) b.append(h('i', '', t.n)); b.onclick = () => { tab = t.id; paint(); scrollTo(0, 0); }; return b;
    } })));
    patch($('main'), v.tabs.find((t) => t.id === tab).blocks);
    const side = (v.side || []).filter(Boolean);
    if (!v.main) paint.last = '';
    patch($('foot'), v.main || side.length ? [{ id: 'foot', data: [v.main && [v.main.text, v.main.off], side.map((x) => [x.text, x.off])], build: () => {
      const d = h('div');
      if (side.length) { const r = h('div', 'keys'); side.forEach((x) => r.append(key(x.text, '', x.go, x.off))); d.append(r); }
      // Коли крок гри змінився, кнопка третину секунди мовчить: запізніле або подвійне натискання не перескочить наступний крок.
      if (v.main) { const text = v.main.text; const step = text.replace(/\d+/g, ''); if (paint.last !== step) { if (paint.last) busyUntil = Date.now() + 350; paint.last = step; } d.append(key(text, 'main', () => { if (Date.now() < busyUntil) return; busyUntil = Date.now() + 500; const cur = look().main; if (cur && !cur.off && cur.text === text) cur.go(); }, v.main.off)); }
      return d;
    } }] : []);
  }
  const loading = () => { const d = h('div', 'sec'); d.setAttribute('aria-label', 'Завантаження'); d.append(h('div', 'skel'), h('div', 'skel')); return d; };
  function clear() { for (const id of ['head', 'notes', 'tabs', 'main', 'foot']) $(id).textContent = ''; $('main').inert = $('foot').inert = false; }

  /* ---- список ігор ---- */
  async function session() {
    try {
      const r = await fetch('/api/telegram/app/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ initData: initData() }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) { token = j.token; return j; }
      return { code: j.code || 'net', error: j.error || 'Сервер не відповідає. Спробуйте ще раз.' };
    } catch (e) { return { code: 'net', error: 'Немає зв’язку із сервером. Перевірте інтернет на телефоні.' }; }
  }
  function message(title, text, buttons) {
    clear(); patch($('head'), [{ id: 'h', build: () => h('h1', '', 'Пульт Event Space') }]);
    patch($('main'), [{ id: 'msg' + title, build: () => { const d = h('section', 'sec'), n = h('div', 'now'); n.append(h('p', 'big', title), h('p', '', text)); d.append(n, ...(buttons || [])); return d; } }]);
  }
  async function openList() {
    closeSocket(); closeSongs(); room = null; S = null; tab = ''; paint.last = ''; paintBack(); clear();
    patch($('head'), [{ id: 'h', build: () => h('h1', '', 'Пульт Event Space') }]); patch($('main'), [{ id: 'load', build: loading }]);
    await refreshList();
  }
  async function refreshList(notice) {
    clearTimeout(listTimer);
    if (!initData()) return message('Відкрийте пульт у Telegram', 'Ця сторінка працює лише всередині бота Event Space.');
    const j = await session(); if (room) return;
    if (j.code === 'unlinked') return message('Привʼяжіть акаунт', 'На сайті відкрийте «Акаунт», потім «Telegram», і натисніть «Привʼязати Telegram». Після цього поверніться сюди.', [link('Відкрити сайт', '/#cabinet'), key('Я вже привʼязав акаунт', '', openList)]);
    if (j.code) return message(j.code === 'net' ? 'Немає зв’язку' : 'Пульт не відкрився', j.error, j.code === 'net' ? [key('Спробувати ще раз', '', openList)] : []);
    if (go) { const to = go; go = ''; if (to === 'songs') return openRoom(SONGS); if (to === 'form') { formId = goForm; return openRoom(FORMS); } }
    if (wanted) { const r = j.rooms.find((x) => x.room === wanted); wanted = null; if (r) return openRoom(r); notice = 'Гру, яку ви відкривали, вже закрито.'; }
    $('notes').textContent = '';
    patch($('head'), [{ id: 'h', build: () => h('h1', '', 'Пульт Event Space') }]);
    if (notice) patch($('notes'), [{ id: 'gone', data: notice, build: () => h('p', 'note', notice) }]);
    const rooms = j.rooms.filter((r) => PULT.games[r.game]);
    const plan = j.access;
    patch($('main'), [plan && { id: 'plan', data: plan, build: () => { const d = h('section', plan.soon ? 'plan soon' : 'plan'); d.append(h('b', '', plan.title)); if (plan.note) d.append(h('p', '', plan.note)); if (plan.link) d.append(link(plan.link, '/#tariffs')); return d; } }, { id: 'list', data: rooms, build: () => {
      const d = h('section', 'sec');
      if (!rooms.length) { const n = h('div', 'now'); n.append(h('p', 'big', 'Запустіть гру на ноутбуці'), h('p', '', 'Щойно ви відкриєте гру на сайті, вона з’явиться тут.')); d.append(n); return d; }
      d.append(h('h2', '', 'Ваші ігри'));
      rooms.forEach((r) => { const b = h('button', 'room'), s = h('span'); b.type = 'button'; s.append(h('b', '', r.name), h('small', '', 'Код ' + r.room.replace(/(\d{3})(\d{3})/, '$1 $2') + (r.laptop ? '' : ', сторінку на ноутбуці закрито'))); b.append(s, icon('go')); b.onclick = () => openRoom(r); d.append(b); });
      return d;
    } }, { id: 'dj', build: () => {
      const d = h('section', 'sec'); d.append(h('h2', '', 'Для діджея'));
      [['Замовлення пісень', 'Черга гостей, відгуки й заявки', SONGS], ['Анкети замовників', 'Пісні й побажання до свята', FORMS]].forEach(([name, about, to]) => { const b = h('button', 'room'), s = h('span'); b.type = 'button'; s.append(h('b', '', name), h('small', '', about)); b.append(s, icon('go')); b.onclick = () => openRoom(to); d.append(b); });
      return d;
    } }]);
    listTimer = setTimeout(() => { if (!room) document.hidden ? (listTimer = 0) : refreshList(); }, 4000);
  }
  function link(text, href) { const a = h('a', 'key', text); a.href = href; a.target = '_blank'; a.rel = 'noopener'; a.onclick = (e) => { const t = wa(); if (t && t.initData && t.openLink) { e.preventDefault(); t.openLink(new URL(href, location.href).href); } }; return a; }

  /* ---- гра ---- */
  function openRoom(r) { clearTimeout(listTimer); clear(); room = r; S = null; tab = ''; retry = 0; paintBack(); awake(); paint(); connect(); }
  function closeSocket() { if (ws) { const w = ws; ws = null; w.onclose = w.onmessage = null; w.close(); } }
  function connect() {
    closeSocket(); if (!room) return;
    if (room.web) return room.poll();
    const w = ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws/' + room.game), mine = room;
    lastMsg = Date.now();
    w.onopen = () => w.send(JSON.stringify({ t: 'remote', room: mine.room, token }));
    w.onmessage = (e) => {
      lastMsg = Date.now(); const m = JSON.parse(e.data);
      if (m.t === 'state') { retry = 0; S = m; paint(); }
      if (m.t === 'err') {
        if (m.code === 'auth' && retry < 3) { retry++; closeSocket(); session().then((j) => { if (room !== mine) return; if (j.token) connect(); else if (j.code === 'net') setTimeout(() => { if (room === mine) connect(); }, 1500); else openList(); }); return; }
        closeSocket(); const text = m.msg; openList().then(() => { if (!room) patch($('notes'), [{ id: 'gone', data: text, build: () => h('p', 'note', text) }]); });
      }
    };
    w.onclose = () => { if (ws !== w) return; ws = null; paint(); retry++; setTimeout(() => { if (room === mine && !ws) connect(); }, Math.min(5000, 700 * retry)); };
  }

  /* ---- розділи діджея ---- */
  // Назад з анкети веде до списку анкет, а не всього пульта.
  function goBack() { if (room === FORMS && formId && !acting) formsCtx.open(''); else openList(); }

  /* ---- пісні: стан раз на 3 секунди, дії окремими запитами ---- */
  let webLive = false, songsStart = null, songsTimer = 0, turn = 0, acting = false, quietUntil = 0, known = null, order = '', flashText = '', flashTimer = 0, formId = '';
  function closeSongs() { clearTimeout(songsTimer); clearTimeout(flashTimer); turn++; webLive = acting = false; formId = ''; songsStart = known = null; order = flashText = ''; }
  function flash(text) { clearTimeout(flashTimer); flashText = text; paint(); flashTimer = setTimeout(() => { flashText = ''; paint(); }, 5000); }
  // Повертає { ok, data }; застарілий ключ оновлює сам. data.code === 'net' означає, що сервер не відповів.
  async function djApi(path, opt, again) {
    const o = opt || {};
    try {
      const r = await fetch('/api/dj/mine' + path, { method: o.method || 'GET', headers: Object.assign({ authorization: 'Bearer ' + token }, o.body && { 'content-type': 'application/json' }), body: o.body && JSON.stringify(o.body), signal: AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined });
      const data = await r.json().catch(() => ({ code: 'net' }));
      if (r.status === 401 && !again) { const j = await session(); if (j.token) return djApi(path, opt, true); return { ok: false, data: j }; }
      return { ok: r.ok, data: r.status >= 500 ? { code: 'net' } : data };
    } catch (e) { return { ok: false, data: { code: 'net' } }; }
  }
  // Нова пісня чи відгук: телефон вібрує. Коли черга переставилась, кнопки третину секунди мовчать, щоб палець не влучив у чужу пісню.
  function takeState(s) {
    const ids = [...s.songs, ...s.feedback].map((x) => x.id), next = s.songs.map((x) => x.id).join();
    if (known && ids.some((id) => !known.has(id))) try { wa().HapticFeedback.notificationOccurred('success'); } catch (e) { /* немає вібрації */ }
    known = new Set([...(known || []), ...ids, ...s.closed.map((x) => x.id)]);
    if (S && order !== next) quietUntil = Date.now() + 350;
    order = next; S = { s }; webLive = true;
  }
  async function pollSongs() {
    clearTimeout(songsTimer); const mine = ++turn, on = S && S.s.on;
    const r = await djApi('/state'); if (mine !== turn || room !== SONGS) return;
    if (r.ok) {
      takeState(r.data.state);
      if (!S.s.on && (!songsStart || on)) djApi('/start').then((x) => { if (x.ok && room === SONGS) { songsStart = x.data; paint(); } });
      paint();
    } else if (refused(r.data)) return;
    songsTimer = setTimeout(() => { if (!document.hidden) pollSongs(); }, 3000);
  }
  // Сервер не віддав розділ. true означає, що ми вже вийшли з нього (немає тарифу, вхід застарів).
  function refused(data) {
    if (data.code === 'net') {
      webLive = false; if (S) paint(); else if (!$('main').querySelector('.big')) { patch($('notes'), [{ id: 'net', build: () => h('p', 'note bad', 'Немає зв’язку. Підключаюсь…') }]); }
      return false;
    }
    if (data.code === 'payment' || data.code === 'unverified') { closeSongs(); room = null; S = null; paintBack(); message('Розділ поки закритий', data.error, [key('До списку ігор', '', openList)]); } else openList();
    return true;
  }
  const songsCtx = {
    paint: () => paint(), flash, ask: ctx.ask,
    // guess змінює стан одразу, не чекаючи відповіді; якщо сервер відмовить, повертаємо справжній.
    api: async (path, opt, guess) => {
      if (acting || !online() || Date.now() < quietUntil) return false;
      acting = true; clearTimeout(songsTimer); const mine = ++turn; buzz();
      if (guess) { const s = JSON.parse(JSON.stringify(S.s)); guess(s); takeState(s); paint(); }
      const r = await djApi(path, opt); if (mine !== turn) return false;
      acting = false;
      if (r.ok && r.data.state) { takeState(r.data.state); if (!S.s.on) songsStart = null; paint(); }
      if (!r.ok) flash(r.data.code === 'net' ? 'Не вийшло: немає зв’язку. Спробуйте ще раз.' : r.data.error);
      if (!r.ok || !S.s.on) pollSongs(); else songsTimer = setTimeout(pollSongs, 3000);
      return r.ok;
    },
  };

  /* ---- анкети: список або одна анкета, раз на 15 секунд ---- */
  const openUrl = (url) => { const t = wa(); if (t && t.initData && t.openLink) t.openLink(url); else window.open(url, '_blank', 'noopener'); };
  async function pollForms() {
    clearTimeout(songsTimer); const mine = ++turn, id = formId;
    const r = await djApi('/forms' + (id && id !== 'new' ? '/' + encodeURIComponent(id) : '')); if (mine !== turn || room !== FORMS) return;
    if (r.ok) { showForm(r.data.form, r.data.forms); paint(); }
    else if (!r.data.code && id) { formId = ''; flash(r.data.error); return pollForms(); } // анкету видалили на сайті
    else if (refused(r.data)) return;
    songsTimer = setTimeout(() => { if (!document.hidden) pollForms(); }, webLive ? 15000 : 3000);
  }
  function showForm(form, forms) { webLive = true; const old = S ? S.s : {}; S = { s: { id: formId, form: form || null, forms: forms || old.forms || null } }; }
  async function formAct(path, opt, done) {
    if (acting || !online()) return;
    acting = true; clearTimeout(songsTimer); const mine = ++turn; buzz();
    const r = await djApi('/forms' + path, opt); if (mine !== turn) return;
    acting = false;
    if (r.ok) done(r.data); else flash(r.data.code === 'net' ? 'Не вийшло: немає зв’язку. Спробуйте ще раз.' : r.data.error);
    clearTimeout(songsTimer); songsTimer = setTimeout(pollForms, r.ok ? 15000 : 3000);
  }
  const formsCtx = {
    paint: () => paint(), loading, link,
    open: (id) => { if (acting) return; formId = id; tab = ''; flashText = ''; S = { s: { id, form: null, forms: S && S.s.forms } }; paint(); scrollTo(0, 0); if (id !== 'new') pollForms(); else { clearTimeout(songsTimer); turn++; } },
    create: (draft, done) => formAct('', { method: 'POST', body: draft }, (d) => { done(); formId = d.form.id; tab = ''; showForm(d.form); paint(); scrollTo(0, 0); }),
    seen: (f) => formAct('/' + f.id + '/seen', { method: 'POST', body: { version: f.version } }, (d) => { showForm(d.form); paint(); }),
    file: (f, s) => formAct('/' + f.id + '/file/' + s.id + '/link', null, (d) => openUrl(d.url)),
    share: (f) => {
      const t = wa(), url = 'https://t.me/share/url?url=' + encodeURIComponent(location.origin + '/a/' + f.code) + '&text=' + encodeURIComponent('Оберіть, будь ласка, пісні для свята. Змінювати можна до самого свята.');
      if (t && t.initData && t.openTelegramLink) t.openTelegramLink(url); else openUrl(url);
    },
    copy: async (f) => { const url = location.origin + '/a/' + f.code; try { await navigator.clipboard.writeText(url); flash('Посилання скопійовано.'); } catch (e) { flash('Скопіюйте посилання: ' + url); } },
  };

  // Телефон прокинувся або повернувся з іншого застосунку: старе з'єднання може лише здаватися живим.
  function wake() {
    if (document.hidden) return;
    awake();
    if (room && room.web) { if (!acting && formId !== 'new') room.poll(); } else if (room) { if (!ws || ws.readyState > 1 || Date.now() - lastMsg > 6000) connect(); } else if (!listTimer) refreshList();
  }
  document.addEventListener('visibilitychange', wake); addEventListener('online', wake); addEventListener('pageshow', wake);
  setInterval(() => {
    if (!room || room.web || !ws || document.hidden) return;
    if (Date.now() - lastMsg > 10000) return connect();
    if (ws.readyState === 1) ws.send('{"t":"ping"}');
  }, 3000);

  const tgScript = document.querySelector('script[src*="telegram-web-app"]');
  tgScript.addEventListener('load', () => { setupTelegram(); if (!hashData) openList(); });
  setupTelegram(); openList();
})();
