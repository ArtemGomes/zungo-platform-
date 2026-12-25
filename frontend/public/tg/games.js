// Екрани пульта для кожної гри. view(s, ui, x) повертає, що показати просто зараз:
//   s — стан ведучого з сервера (hostState гри), ui — те, що живе лише на сторінці на ноутбуці (звук, тема, слайд);
//   x.s — той самий стан, але на мить натискання: з нього беріть списки, які дія змінює лише частково (блок не перемальовується, поки в ньому набирають текст);
//   x.page(що) — лише в застосунку: відкрити сторінку гри на потрібному місці;
//   x.send — команда грі, x.cmd — команда сторінці на ноутбуці, x.ask — дія з підтвердженням, x.laptop — чи відкрито ту сторінку.
//   Результат: { main: велика кнопка внизу, side: кнопки над нею, tabs: [{ id, name, n, blocks: [{ id, data, build }] }] }.
//   Блок перемальовується лише тоді, коли змінились його data: кладіть туди все, що він показує, а лічильники часу тримайте окремо від кнопок.
// Тексти гостей вставляємо лише через textContent.
window.PULT = (function () {
  const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const PATHS = { back: 'M15 5l-7 7 7 7', go: 'M9 5l7 7-7 7', ok: 'M4 12.5l5.5 5.5L20 6.5', no: 'M6 6l12 12M18 6L6 18', edit: 'M4 20l1-4.5L16.5 4l3.5 3.5L8.5 19z', note: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z' };
  function icon(name) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', PATHS[name]); s.append(p); return s; }
  function key(text, cls, go, off) { const b = h('button', 'key ' + (cls || ''), text); b.type = 'button'; b.disabled = Boolean(off); b.onclick = go; return b; }
  function sq(name, label, go, cls) { const b = h('button', cls || 'ic'); b.type = 'button'; b.setAttribute('aria-label', label); b.title = label; b.append(icon(name)); b.onclick = go; return b; }

  /* ---- блоки ---- */
  const sec = (title, ...kids) => { const d = h('section', 'sec'); if (title) d.append(h('h2', '', title)); d.append(...kids.filter(Boolean)); return d; };
  const now = (big, text) => ({ id: 'now', data: [big, text], build: () => { const d = h('section', 'now'); d.append(h('p', 'big', big)); if (text) d.append(h('p', '', text)); return d; } });
  const hint = (id, text) => ({ id, data: text, build: () => h('p', 'hint', text) });
  const toggle = (id, label, on, set, off, small) => ({ id, data: [label, on, off, small], build: () => {
    const b = h('button', 'sw'), t = h('span', '', label); b.type = 'button'; b.disabled = Boolean(off); b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', String(Boolean(on)));
    if (small) t.append(h('small', '', small)); b.append(t, h('i')); b.onclick = () => set(!on); return b;
  } });
  const pick = (id, title, list, cur, set, off, cls) => ({ id, data: [title, list, cur, off], build: () => {
    const g = h('div', 'pick ' + (cls || '')); g.setAttribute('role', 'radiogroup'); g.setAttribute('aria-label', title);
    list.forEach(([v, text]) => { const b = h('button'); b.type = 'button'; b.disabled = Boolean(off); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(v === cur)); b.append(h('span', '', text), icon('ok')); b.onclick = () => set(v); g.append(b); });
    return sec(title, g);
  } });
  const field = (label, input) => { const l = h('label', 'fld', label); l.append(input); return l; };
  const number = (id, label, value, min, max, set) => ({ id, data: [label, value], build: () => {
    const i = h('input'); i.type = 'number'; i.inputMode = 'numeric'; i.min = min; i.max = max; i.value = value;
    i.onchange = () => { const n = Math.round(Number(i.value)); if (n >= min && n <= max) set(n); else i.value = value; };
    i.onkeydown = (e) => { if (e.key === 'Enter') i.blur(); };
    return field(label, i);
  } });
  const danger = (id, text, x, question, go, off) => ({ id, data: [text, off], build: () => key(text, 'no', () => x.ask(question, go), off) });
  const button = (id, text, go, off) => ({ id, data: [text, off], build: () => key(text, '', go, off) });
  const LAPTOP = 'Працює, коли гру відкрито на ноутбуці.';
  const sound = (ui, x) => toggle('sound', 'Звук гри', ui.sound !== false, () => x.cmd('sound'), !x.laptop, x.laptop ? 'Грає на ноутбуці. Якщо тихо, один раз клацніть мишкою на сторінці гри.' : LAPTOP);
  function photo(src, name, cls) {
    const none = () => h('span', 'av', (String(name || '').trim()[0] || '?').toUpperCase());
    if (!src) return none();
    const i = h('img', cls === undefined ? 'av' : cls); i.alt = ''; i.src = src; i.onerror = () => i.replaceWith(none()); return i;
  }
  // Список гостей із кнопкою «прибрати».
  const people = (list, kick, empty) => ({ id: 'people', data: list, build: () => {
    if (!list.length) return h('p', 'hint', empty || 'Поки нікого. Гості заходять за QR-кодом на екрані.');
    const ul = h('ul', 'rows');
    list.forEach((p) => { const li = h('li'); if (p.photo !== undefined) li.append(photo(p.photo, p.name)); else { const d = h('i', 'dot'); d.style.background = 'hsl(' + p.hue + ' 80% 62%)'; li.append(d); } li.append(h('span', 't' + (p.on === false ? ' off' : ''), p.name + (p.on === false ? ', не в мережі' : ''))); if (kick) li.append(sq('no', 'Прибрати ' + p.name, () => kick(p))); ul.append(li); });
    return ul;
  } });
  const REMOVE = (name) => 'Прибрати «' + name + '» з гри?';

  /* ======== Гучні перегони ======== */
  const races = (s, ui, x) => {
    const byId = new Map(s.players.map((p) => [p.id, p])), lobby = s.phase === 'lobby';
    const order = s.phase === 'done' ? s.ranking.map((id) => byId.get(id)).filter(Boolean) : s.players.slice().sort((a, b) => b.pos - a.pos);
    const top = { lobby: s.players.length ? ['Гонщиків: ' + s.players.length, 'Коли всі зайдуть, натисніть «Старт».'] : ['Чекаємо гонщиків', 'Гості сканують QR-код на екрані.'], countdown: ['Старт за ' + s.cd, ''], race: ['Гонка триває', 'Хто голосніше кричить, той швидше їде.'], done: ['Перше місце: ' + ((byId.get(s.winner) || {}).name || ''), 'Гонка тривала ' + Math.floor(s.sec / 60) + ':' + String(s.sec % 60).padStart(2, '0') + '.'] }[s.phase];
    return {
      main: lobby ? { text: 'Старт', off: !s.players.length, go: () => x.send({ t: 'start' }) } : s.phase === 'done' ? { text: 'Ще раз', go: () => x.send({ t: 'reset' }) } : null,
      side: [!lobby && s.phase !== 'done' && { text: 'Скинути гонку', go: () => x.ask('Зупинити гонку й повернути всіх на старт?', () => x.send({ t: 'reset' })) }],
      tabs: [
        { id: 'game', name: 'Гра', blocks: [now(top[0], top[1]), !lobby && { id: 'order', data: order.slice(0, 10).map((p) => [p.name, Math.round(p.pos * 100)]), build: () => {
          const ol = h('ol', 'rows'); order.slice(0, 10).forEach((p, i) => { const li = h('li'), b = h('span', 'bar'), f = h('b'); f.style.transform = 'scaleX(' + p.pos + ')'; b.append(f); li.append(h('span', 'place', i + 1), h('span', 't', p.name), b); ol.append(li); }); return sec(s.phase === 'done' ? 'Результати' : 'Зараз попереду', ol);
        } }] },
        { id: 'people', name: 'Гонщики', n: s.players.length, blocks: [
          people(s.players.map((p) => ({ id: p.id, name: p.name, hue: p.hue, on: p.on })), (p) => x.ask(REMOVE(p.name), () => x.send({ t: 'kick', pid: p.id }))),
          button('bot', 'Додати тестового гонщика', () => x.send({ t: 'bot' })),
          s.players.length > 0 && danger('clear', 'Прибрати всіх', x, 'Прибрати всіх гонщиків із гри?', () => x.send({ t: 'clear' }))] },
        { id: 'set', name: 'Налаштування', blocks: [pick('theme', 'Тема', [['default', 'Звичайна, машинки'], ['newyear', 'Новорічна, олені й сани']], ui.theme || 'default', (v) => x.cmd('theme', { v }), !x.laptop), !x.laptop && hint('lap', LAPTOP)] },
      ],
    };
  };

  /* ======== Вікторина вечора ======== */
  const quiz = (s, ui, x) => {
    const lobby = s.phase === 'lobby', q = s.question, L = ['А', 'Б', 'В', 'Г'], step = 'Питання ' + (s.qi + 1) + ' з ' + s.total;
    const top = { lobby: s.players.length ? ['Гравців: ' + s.players.length, 'Вікторина «' + s.title + '», запитань: ' + s.total + '.'] : ['Чекаємо гравців', 'Гості сканують QR-код на екрані. Вікторина «' + s.title + '».'], countdown: ['Починаємо за ' + s.cdLeft, step],
      question: [s.timeLeft + ' с', step + '. Відповіли ' + s.answered + ' з ' + s.players.length + '.'], reveal: ['Відповідь на екрані', step + '. Відповіли ' + s.answered + ' з ' + s.players.length + '.'], standings: ['Рейтинг на екрані', 'Після питання ' + (s.qi + 1) + ' з ' + s.total], podium: ['Переможці на екрані', 'Третє, друге й перше місця відкриваються по черзі.'] }[s.phase];
    const main = { lobby: { text: 'Старт', off: !s.players.length, go: () => x.send({ t: 'start' }) }, question: { text: 'Показати відповідь', go: () => x.send({ t: 'skip' }) }, reveal: { text: s.qi + 1 >= s.total ? 'Показати переможців' : 'Показати рейтинг', go: () => x.send({ t: 'next' }) }, standings: { text: 'Наступне питання', go: () => x.send({ t: 'next' }) }, podium: { text: 'Зіграти ще раз', go: () => x.send({ t: 'reset' }) } }[s.phase];
    return {
      main,
      tabs: [
        { id: 'game', name: 'Гра', blocks: [now(top[0], top[1]),
          q && { id: 'q', data: [q, s.correct, s.counts], build: () => { const ul = h('ul', 'opts'); q.options.forEach((o, i) => { const li = h('li', s.correct && s.correct.includes(i) ? 'yes' : ''); li.append(h('b', '', L[i]), h('span', 't', o)); if (s.counts) li.append(h('b', '', s.counts[i])); ul.append(li); }); return sec(q.text, ul); } },
          s.top && { id: 'top', data: s.top.map((p) => [p.name, p.score]), build: () => { const ol = h('ol', 'rows'); s.top.forEach((p) => { const li = h('li'); li.append(h('span', 'place', p.place), h('span', 't', p.name), h('span', 'num', p.score)); ol.append(li); }); return sec('Рейтинг', ol); } }] },
        { id: 'people', name: 'Гравці', n: s.players.length, blocks: [
          people(s.players.map((p) => ({ id: p.id, name: p.name, hue: p.hue, on: p.on })), (p) => x.ask(REMOVE(p.name), () => x.send({ t: 'kick', pid: p.id }))),
          button('bot', 'Додати тестового гравця', () => x.send({ t: 'bot' })),
          s.players.length > 0 && danger('clear', 'Прибрати всіх', x, 'Прибрати всіх гравців із гри?', () => x.send({ t: 'clear' }))] },
        { id: 'set', name: 'Налаштування', blocks: [
          toggle('show', 'Запитання на телефонах', s.settings.showQuestion, (v) => x.send({ t: 'settings', settings: { showQuestion: v } }), !lobby, 'Гравці бачать текст запитання над кнопками.'),
          toggle('av', 'Персонажі', s.settings.avatars, (v) => x.send({ t: 'settings', settings: { avatars: v } }), !lobby, 'Гравці обирають смайлик.'),
          hint('lock', lobby ? 'Перемішування запитань і відповідей обирають на ноутбуці перед запуском вікторини.' : 'Ці налаштування можна змінити до старту або після «Почати спочатку».'),
          !lobby && danger('reset', 'Почати спочатку', x, 'Зупинити вікторину, обнулити бали й почати спочатку?', () => x.send({ t: 'reset' }))] },
      ],
    };
  };

  /* ======== Стіна вітань ======== */
  let editing = null; // привітання, яке ведучий виправляє перед показом
  const wall = (s, ui, x) => {
    const card = (m, ...keys) => { const c = h('article', 'msg'), w = h('div', 'who'), a = m.photo ? photo('/api/wall-photo/' + s.room + '/' + m.photo, m.name) : h('span', 'av', m.emoji || ''); w.append(a, h('span', '', m.name)); c.append(w, h('p', 'txt', m.text)); if (keys.length) { const r = h('div', 'keys'); r.append(...keys); c.append(r); } return c; };
    const remove = (m) => key('Прибрати', '', () => x.send({ t: 'remove', id: m.id }));
    const set = (o) => x.send({ t: 'settings', settings: o }), st = s.settings;
    const item = (m) => ({ id: 'p' + m.id, data: [m.text, editing === m.id], build: () => {
      if (editing !== m.id) return card(m, key('Показати', 'main', () => x.send({ t: 'approve', id: m.id })), sq('edit', 'Виправити текст', () => { editing = m.id; x.paint(); }, 'key sq'), sq('no', 'Відхилити', () => x.send({ t: 'reject', id: m.id }), 'key no sq'));
      const c = h('article', 'msg'), t = h('textarea'), r = h('div', 'keys'); t.value = m.text; t.maxLength = 100; t.rows = 3;
      r.append(key('Показати', 'main', () => { const text = t.value; editing = null; x.send({ t: 'approve', id: m.id, text }); x.paint(); }), key('Скасувати', '', () => { editing = null; t.blur(); x.paint(); }));
      c.append(field('Привітання від ' + m.name, t), r); setTimeout(() => t.focus(), 0); return c;
    } });
    const list = (id, title, arr, ...f) => arr.length > 0 && { id, data: arr.map((m) => [m.id, m.status]), build: () => sec(title, ...arr.map((m) => card(m, ...f.map((g) => g(m)).filter(Boolean)))) };
    const WAS = { rejected: 'Відхилено', removed: 'Прибрано', done: 'Було на екрані' };
    return {
      tabs: [
        { id: 'check', name: 'Перевірка', n: s.pending.length, blocks: [
          !s.pending.length && now(st.moderation ? 'Нових привітань немає' : 'Перевірку вимкнено', st.moderation ? 'Гостей у мережі: ' + s.guests + '. Нові привітання з’являться тут.' : 'Привітання йдуть на екран одразу.'),
          ...s.pending.map(item)] },
        { id: 'screen', name: 'На екрані', n: s.shown.length + s.queued.length, blocks: [
          !s.shown.length && !s.queued.length && now('Екран порожній', 'Схвалені привітання з’являться тут.'),
          s.shown.length > 1 && danger('clr', 'Прибрати все з екрана', x, 'Прибрати всі привітання з екрана? Їх можна буде показати ще раз.', () => x.send({ t: 'clearscreen' })),
          list('queued', 'У черзі', s.queued, remove), list('shown', 'Зараз показано', s.shown.slice().reverse(), remove),
          s.recent.length > 0 && { id: 'recent', data: s.recent.map((m) => [m.id, m.status]), build: () => sec('Історія', ...s.recent.map((m) => { const c = card(m); c.append(h('p', 'hint', WAS[m.status] || '')); if (m.status !== 'rejected') c.append(key('Показати ще раз', '', () => x.send({ t: 'again', id: m.id }))); return c; })) }] },
        { id: 'set', name: 'Налаштування', blocks: [
          toggle('mod', 'Спершу перевіряти', st.moderation, (v) => (v ? set({ moderation: true }) : x.ask('Вимкнути перевірку? Усе, що напишуть гості, одразу з’явиться на екрані.', () => set({ moderation: false }))), false, 'Привітання чекають на ваше схвалення.'),
          pick('theme', 'Оформлення', [['classic', 'Звичайне'], ['newyear', 'Новорічне'], ['custom', 'Свої кольори']], st.theme, (v) => set({ theme: v })),
          st.theme === 'custom' && { id: 'colors', data: st.custom, build: () => { const d = h('div', 'cols'); [['bg', 'Фон'], ['accent', 'Акцент'], ['text', 'Текст']].forEach(([k, label]) => { const i = h('input'); i.type = 'color'; i.value = st.custom[k]; i.onchange = () => set({ custom: Object.assign({}, x.s.settings.custom, { [k]: i.value }) }); d.append(field(label, i)); }); return d; } },
          pick('ttl', 'Привітання зникають', [[0, 'Коли підуть угору за край екрана'], [10, 'Через 10 секунд'], [20, 'Через 20 секунд'], [40, 'Через 40 секунд'], [90, 'Через півтори хвилини']], st.ttl, (v) => set({ ttl: v })),
          danger('all', 'Очистити стіну', x, 'Видалити всі привітання, разом із чергою та історією? Повернути їх не вийде.', () => x.send({ t: 'clearall' }))] },
      ],
    };
  };

  /* ======== Ялинка гостей ======== */
  const tree = (s, ui, x) => {
    const st = s.settings, src = (id) => '/api/tree-photo/' + s.room + '/' + id, set = (o) => x.send({ t: 'settings', settings: o });
    const shot = (o) => { const d = h('div', 'shot sq'); d.append(photo(src(o.photo), o.name, ''), h('span', '', o.name)); return d; };
    return {
      main: s.pending.length > 1 ? { text: 'Схвалити всі: ' + s.pending.length, off: s.free === 0, go: () => x.send({ t: 'approveall' }) } : null,
      tabs: [
        { id: 'check', name: 'Перевірка', n: s.pending.length, blocks: [
          s.free === 0 && hint('full', 'Ялинка заповнена. Звільніть місце або збільште кількість прикрас у налаштуваннях.'),
          !s.pending.length && now(st.moderation ? 'Нових фото немає' : 'Перевірку вимкнено', (st.moderation ? 'Нові фото з’являться тут.' : 'Фото висять на ялинці одразу.') + ' На ялинці ' + s.orns.length + ' з ' + st.maxOrn + ', гостей у мережі: ' + s.guests + '.'),
          s.pending.length > 0 && { id: 'pend', data: [s.pending.map((o) => [o.id, o.photo]), s.free === 0], build: () => { const g = h('div', 'grid'); s.pending.forEach((o) => { const d = shot(o), r = h('div', 'keys'), ok = sq('ok', 'Повісити фото, ' + o.name, () => x.send({ t: 'approve', id: o.id }), 'key main'); ok.disabled = s.free === 0; r.append(ok, sq('no', 'Відхилити фото, ' + o.name, () => x.send({ t: 'reject', id: o.id }), 'key no')); d.append(r); g.append(d); }); return g; } }] },
        { id: 'hung', name: 'На ялинці', n: s.orns.length, blocks: [
          !s.orns.length && now('Ялинка порожня', 'Схвалені фото з’являться тут.'),
          s.orns.length > 0 && { id: 'hung', data: s.orns.map((o) => o.id), build: () => { const g = h('div', 'grid small'); s.orns.forEach((o) => { const d = shot(o); d.append(key('Зняти', '', () => x.ask('Зняти фото «' + o.name + '» з ялинки? Його буде видалено.', () => x.send({ t: 'remove', id: o.id })))); g.append(d); }); return g; } }] },
        { id: 'set', name: 'Налаштування', blocks: [
          pick('theme', 'Тема', [['room', 'Вітальня'], ['forest', 'Зимова ніч'], ['hall', 'Золота зала']], st.theme, (v) => x.send({ t: 'theme', theme: v })),
          toggle('mod', 'Перевіряти фото', st.moderation, (v) => (v ? set({ moderation: true }) : x.ask('Вимкнути перевірку? Фото гостей одразу з’являтимуться на екрані.', () => set({ moderation: false }))), false, 'Фото чекають на ваше схвалення.'),
          toggle('names', 'Імена під фото', st.names, (v) => set({ names: v })),
          number('max', 'Скільки прикрас, від 6 до 100', st.maxOrn, 6, 100, (v) => set({ maxOrn: v })), hint('maxh', 'Що менше місць, то більші фото.'),
          sound(ui, x),
          button('save', 'Зберегти ялинку картинкою', () => x.cmd('save'), !x.laptop || !s.orns.length), hint('saveh', 'Картинка збережеться на ноутбуці.'),
          danger('clear', 'Очистити ялинку', x, 'Прибрати всі прикраси з ялинки? Фото буде видалено.', () => x.send({ t: 'clear' }))] },
      ],
    };
  };

  /* ======== Церемонія нагородження ======== */
  const SLIDE = { cover: ['Заставка', (v) => v.text], title: ['Номінація', (v) => v.nom], nominee: ['Номінант', (v) => v.text], drum: ['Барабанний дріб', (v) => v.nom], winner: ['Переможець', (v) => v.text], all: ['Усі переможці', () => ''] };
  const ceremony = (s, ui, x) => {
    const has = Boolean(ui.now), name = (v) => { const [a, f] = SLIDE[v.k]; return [a, f(v)]; };
    const cur = has ? name(ui.now) : ['Чекаємо на ноутбук', 'Відкрийте церемонію на ноутбуці.'], nxt = ui.next && name(ui.next);
    return {
      main: { text: has && !ui.next ? 'Це останній слайд' : 'Далі', off: !x.laptop || !ui.next, go: () => x.cmd('next') },
      side: [{ text: 'Назад', off: !x.laptop || !(ui.i > 1), go: () => x.cmd('prev') }],
      tabs: [
        { id: 'game', name: 'Показ', blocks: [
          now(cur[1] || cur[0], has ? (cur[1] ? cur[0] + '. ' : '') + 'Слайд ' + ui.i + ' з ' + ui.n : ''),
          nxt && { id: 'next', data: nxt, build: () => { const d = h('section', 'next'); d.append(h('span', 'hint', 'Далі: ' + nxt[0].toLowerCase()), h('b', '', nxt[1] || nxt[0])); return d; } },
          nxt && hint('secret', 'Наступний слайд бачите лише ви, не показуйте телефон гостям.')] },
        { id: 'set', name: 'Налаштування', blocks: [sound(ui, x), hint('edit', 'Номінації, фото й оформлення змінюють на сайті до запуску.')] },
      ],
    };
  };

  /* ======== Лови мить: «Повтори фото» ======== */
  const MODES = [['song', 'З пісні, слово приховано'], ['emoji', 'Смайлик на екрані й телефонах'], ['text', 'Текст на екрані й телефонах'], ['photo', 'Повтори фото: гості знімають за прикладом']];
  const setMode = (v, st, x, n) => {
    const D = window.MOMENT_DEFAULTS, triggers = D.triggers[v] && Array.from({ length: n }, (_, i) => Object.assign({}, D.triggers[v][i % D.triggers[v].length]));
    x.send({ t: 'settings', settings: triggers ? { mode: v, triggers } : { mode: v } }); x.send({ t: 'trig', i: null });
  };
  const repeat = (s, ui, x) => {
    const st = s.settings, set = (o) => x.send({ t: 'settings', settings: o }), src = (p) => '/api/moment-photo/' + s.room + '/' + p.id, ex = (id) => '/api/moment-example/' + s.room + '/' + id;
    const no = (id) => 'Приклад ' + (s.list.indexOf(id) + 1), time = s.left == null ? '' : ' Лишилось ' + Math.floor(s.left / 60) + ':' + String(s.left % 60).padStart(2, '0') + '.';
    const top = { lobby: s.list.length ? ['Гостей: ' + s.count, 'Коли готові, покажіть перше фото.'] : ['Немає фото-прикладів', x.page ? 'Додайте свої фото, які повторюватимуть гості.' : 'Додайте їх на ноутбуці, у налаштуваннях гри.'], round: ['Знімаємо', no(s.cur) + ' з ' + s.list.length + '. Фото на екрані: ' + s.shots.length + '.' + time],
      pick: ['Оберіть найкраще', 'Торкніться фото, і зал побачить його великим.'], final: ['Галерея на екрані', 'Можна зберегти всі фото на ноутбук.'] }[s.phase];
    const show = (id) => x.send(id ? { t: 'show', ex: id } : { t: 'show' }), finish = () => x.send({ t: 'finish' });
    const main = { lobby: { text: 'Показати перше фото', off: !s.list.length, go: () => show() }, round: { text: 'Закінчити зйомку', go: () => x.send({ t: 'stop' }) }, pick: s.next ? { text: 'Наступне фото', go: () => show() } : { text: 'Показати галерею', go: finish },
      final: { text: 'Грати ще раз', skip: true, go: () => x.ask('Почати спочатку? Фото гостей буде видалено, ваші приклади лишаться.', () => x.send({ t: 'restart' })) } }[s.phase];
    const drop = (p) => key('Прибрати', '', () => x.ask('Прибрати фото «' + p.name + '» з гри?', () => x.send({ t: 'remove', id: p.id })));
    const tile = (p, best) => { const d = h('div', 'shot'), b = h('button', 'shot fav'); b.type = 'button'; b.setAttribute('aria-pressed', String(best)); b.append(photo(src(p), p.name, ''), h('span', '', p.name), h('small', '', best ? 'Найкраще' : 'Обрати')); b.onclick = () => x.send({ t: 'best', id: p.id }); d.append(b); if (x.laptop) d.append(key('Збільшити', '', () => x.cmd('pair', { v: p.id }))); d.append(drop(p)); return d; };
    const shots = s.gallery ? s.gallery.flatMap((g) => g.shots) : s.shots;
    return {
      main,
      side: [x.laptop && ui.pair && shots.some((p) => p.id === ui.pair) && { text: 'Закрити велике фото', go: () => x.cmd('pair', { v: null }) }, s.phase === 'pick' && s.cur && { text: 'Зняти ще', go: () => x.send({ t: 'more' }) }, (s.phase === 'round' || (s.phase === 'pick' && s.next)) && { text: 'Завершити гру', go: () => x.ask('Завершити гру й показати галерею?', finish) }],
      tabs: [
        { id: 'game', name: 'Гра', blocks: [now(top[0], top[1]),
          s.phase === 'final' && button('save', 'Зберегти всі фото', () => x.cmd('save'), !x.laptop || !shots.length), s.phase === 'final' && hint('saveh', 'Архів збережеться на ноутбуці.'),
          shots.length > 0 && { id: 'shots', data: [shots.map((p) => [p.id, p.name]), s.best, x.laptop], build: () => { const g = h('div', 'grid'); shots.forEach((p) => g.append(tile(p, s.best[p.ex] === p.id))); return sec('Фото гостей', g); } },
          s.phase !== 'final' && s.list.length > 0 && { id: 'ex', data: [s.list, s.opened, s.cur, s.phase], build: () => { const g = h('div', 'grid small'); s.list.forEach((id, i) => { const b = h('button', 'shot fav'), on = id === s.cur && s.phase === 'round'; b.type = 'button'; b.disabled = on; b.setAttribute('aria-pressed', String(on)); b.append(photo(ex(id), String(i + 1), ''), h('small', '', on ? 'На екрані' : s.opened.includes(id) ? 'Ще раз' : 'Показати')); b.onclick = () => show(id); g.append(b); }); return sec('Ваші приклади', g); } },
          s.phase !== 'final' && s.list.length > 0 && hint('exh', 'Торкніться прикладу, щоб показати його не за чергою.' + (x.page ? '' : ' Додавати й переставляти фото можна на ноутбуці.')),
          x.page && s.phase !== 'final' && button('exset', s.list.length ? 'Додати чи переставити приклади' : 'Додати фото-приклади', () => x.page('examples'))] },
        { id: 'check', name: 'Перевірка', n: s.pending.length, blocks: [
          !s.pending.length && now(st.check ? 'Нових фото немає' : 'Перевірку вимкнено', st.check ? 'Нові фото з’являться тут.' : 'Фото гостей одразу йдуть на екран.'),
          s.pending.length > 1 && button('all', 'Показати всі: ' + s.pending.length, () => x.send({ t: 'approveall' })),
          s.pending.length > 0 && { id: 'pend', data: s.pending.map((p) => p.id), build: () => { const g = h('div', 'grid'); s.pending.forEach((p) => { const d = h('div', 'shot'), r = h('div', 'keys'); r.append(sq('ok', 'Показати фото, ' + p.name, () => x.send({ t: 'approve', id: p.id }), 'key main'), sq('no', 'Відхилити фото, ' + p.name, () => x.send({ t: 'remove', id: p.id }), 'key no')); d.append(photo(src(p), p.name, ''), h('span', '', p.name), r); g.append(d); }); return g; } }] },
        { id: 'people', name: 'Гості', n: s.guests.length, blocks: [people(s.guests, (p) => x.ask('Прибрати «' + p.name + '» з гри разом із фото?', () => x.send({ t: 'kick', pid: p.id })))] },
        { id: 'set', name: 'Налаштування', blocks: [
          (s.phase === 'lobby' || s.phase === 'final') && pick('mode', 'Як гості дізнаються завдання', MODES, st.mode, (v) => { if (v !== st.mode) x.ask('Змінити режим гри?' + (s.phase === 'final' ? ' Фото гостей буде видалено.' : ''), () => setMode(v, st, x, st.triggers.length || 6)); }),
          { id: 'title', data: st.title, build: () => { const i = h('input'); i.value = st.title; i.maxLength = 40; i.placeholder = 'Повтори фото'; i.onchange = () => set({ title: i.value.trim() }); i.onkeydown = (e) => { if (e.key === 'Enter') i.blur(); }; return field('Назва на екрані', i); } },
          toggle('check', 'Спершу перевіряти фото', st.check, (v) => (v ? set({ check: true }) : x.ask('Вимкнути перевірку? Нові фото гостей одразу з’являтимуться на екрані.', () => set({ check: false }))), false, 'Фото чекають на ваше схвалення.'),
          pick('time', 'Час на одне фото', [[0, 'Без таймера'], [30, '30 секунд'], [60, '1 хвилина'], [90, 'Півтори хвилини'], [120, '2 хвилини'], [180, '3 хвилини']], st.photoSecs, (v) => set({ photoSecs: v })), hint('timeh', 'Новий час діє з наступного фото.'),
          number('max', 'Скільки гостей може зайти, від 2 до 200', st.maxPlayers, 2, 200, (v) => set({ maxPlayers: v })),
          sound(ui, x)] },
      ],
    };
  };

  /* ======== Лови мить ======== */
  let emojiFor = -1;
  const moment = (s, ui, x) => {
    if (s.mode === 'photo') return repeat(s, ui, x);
    const st = s.settings, D = window.MOMENT_DEFAULTS, set = (o) => x.send({ t: 'settings', settings: o }), src = (p) => '/api/moment-photo/' + s.room + '/' + p.id;
    const tname = (t) => (st.mode === 'text' ? t.task || t.word : st.mode === 'emoji' ? [t.emoji, t.task || t.word].filter(Boolean).join(' ') : t.emoji + ' ' + [t.word, t.task].filter(Boolean).join(': '));
    const on = (s.lobby || []).filter((p) => p.on).length, task = s.trigInfo ? tname(s.trigInfo) : '';
    const top = { lobby: on ? ['Гравців: ' + on, on < 2 ? 'Потрібно щонайменше двоє.' : 'Можна починати.'] : ['Чекаємо гравців', 'Гості сканують QR-код на екрані.'],
      listen: ['Раунд ' + s.round, st.mode === 'song' ? 'Увімкніть пісню. Щойно прозвучить слово, натисніть «Знімаємо!».' : 'Гості бачать завдання. Коли готові, натисніть «Знімаємо!».'],
      shoot: [s.left + ' с', 'Надіслали ' + (s.slots || []).filter(Boolean).length + ' з ' + (s.slots || []).length + (task ? '. ' + task : '')], judge: ['Хто пройшов?', task ? 'Потрібно було: ' + task : ''],
      wait: ['Раунд ' + s.round + ' завершено', (s.lastOut.length ? 'Вибувають: ' + s.lastOut.join(', ') : 'Ніхто не вибув') + '. У грі лишилось: ' + s.alive.length + '.'], final: [(s.winners || []).length === 1 ? 'Перше місце: ' + s.winners[0].name : 'Фіналістів: ' + (s.winners || []).length, 'Торкніться найкращого фото, щоб дати йому приз глядацьких симпатій.'] }[s.phase];
    const round = () => x.send(Object.assign({ t: 'newround' }, s.trig != null ? { i: s.trig } : {}));
    const main = { lobby: { text: 'Почати гру', off: on < 2, go: round }, listen: { text: 'Знімаємо!', go: () => x.send({ t: 'go' }) }, shoot: { text: 'Завершити зйомку', go: () => x.send({ t: 'endshoot' }) }, judge: { text: 'Підтвердити', go: () => x.send({ t: 'confirm' }) }, wait: { text: 'Наступний раунд', go: round }, final: { text: 'Грати ще раз', go: () => x.ask('Почати нову гру? Фото цієї гри буде видалено.', () => x.send({ t: 'restart' })) } }[s.phase];
    const rows = st.triggers, fresh = () => x.s.settings.triggers, put = (i, o) => set({ triggers: fresh().map((t, k) => (k === i ? Object.assign({}, t, o) : t)) });
    const text = (t, i, f, ph, max, wide) => { const a = h('input'); a.value = t[f]; a.placeholder = ph; a.maxLength = max; a.setAttribute('aria-label', ph + ', раунд ' + (i + 1)); a.onchange = () => { const v = a.value.trim(), c = fresh()[i] || t; if (v || (st.mode === 'song' && (f === 'word' ? c.task : c.word))) put(i, { [f]: v }); else a.value = c[f]; }; a.onkeydown = (e) => { if (e.key === 'Enter') a.blur(); }; const w = h('div', 'fld' + (wide ? ' wide' : '')); w.append(a); return w; };
    const people2 = s.lobby || s.alive;
    return {
      main,
      side: [(s.phase === 'listen' || s.phase === 'wait') && { text: 'Завершити гру', go: () => x.ask('Завершити гру й показати фіналістів?', () => x.send({ t: 'finish' })) }],
      tabs: [
        { id: 'game', name: 'Гра', blocks: [now(top[0], top[1]),
          ['lobby', 'listen', 'wait'].includes(s.phase) && pick('trig', st.mode === 'song' ? 'Слово в пісні' : 'Завдання раунду', [[null, 'Без підказки'], ...rows.map((t, i) => [i, tname(t)])], s.trig, (v) => x.send({ t: 'trig', i: v })),
          s.phase === 'shoot' && s.waiting.length > 0 && hint('wait', 'Ще ловлять: ' + s.waiting.join(', ')),
          s.phase === 'judge' && hint('jh', 'Торкніться фото, щоб гравець вибув або лишився.'),
          s.phase === 'judge' && { id: 'judge', data: s.judge.map((j) => [j.pid, j.out, j.shot && j.shot.id]), build: () => { const g = h('div', 'grid'); s.judge.forEach((j) => { const b = h('button', 'shot'); b.type = 'button'; b.setAttribute('aria-pressed', String(j.out)); b.append(j.shot ? photo(src(j.shot), j.name, '') : h('span', 'none', 'Фото немає'), h('span', '', j.name), h('small', '', j.out ? 'Вибуває' : 'Проходить')); b.onclick = () => x.send({ t: 'toggle', pid: j.pid }); g.append(b); }); return g; } },
          s.phase === 'final' && s.gallery.length > 0 && { id: 'gal', data: [s.gallery.map((p) => p.id), s.fav], build: () => { const g = h('div', 'grid'); s.gallery.forEach((p) => { const b = h('button', 'shot fav'); b.type = 'button'; b.setAttribute('aria-pressed', String(s.fav === p.id)); b.append(photo(src(p), p.name, ''), h('span', '', p.name), h('small', '', s.fav === p.id ? 'Приз симпатій' : 'Обрати')); b.onclick = () => x.send({ t: 'fav', id: s.fav === p.id ? null : p.id }); g.append(b); }); return g; } }] },
        { id: 'people', name: 'Гравці', n: people2.length, blocks: [people(people2.map((p) => ({ id: p.id, name: p.name, hue: p.hue, on: p.on })), s.phase === 'lobby' ? (p) => x.ask(REMOVE(p.name), () => x.send({ t: 'kick', pid: p.id })) : null)] },
        { id: 'set', name: 'Налаштування', blocks: [
          pick('mode', 'Як гості дізнаються завдання', s.phase === 'lobby' || s.phase === 'final' ? MODES : MODES.slice(0, 3), st.mode, (v) => { if (v !== st.mode) x.ask(v === 'photo' ? 'Перейти на «Повтори фото»?' + (s.phase === 'final' ? ' Фото цієї гри буде видалено.' : '') : 'Змінити режим? Ваші слова заміняться стандартними.', () => { emojiFor = -1; setMode(v, st, x, rows.length); }); }),
          { id: 'words', data: [rows, st.mode, emojiFor], build: () => sec(st.mode === 'song' ? 'Слова' : 'Завдання', ...rows.map((t, i) => {
            const d = h('div', 'word'), e = h('button', 'emo', st.mode === 'text' ? String(i + 1) : t.emoji); e.type = 'button'; e.disabled = st.mode === 'text'; e.setAttribute('aria-label', 'Смайлик, раунд ' + (i + 1)); e.onclick = () => { emojiFor = emojiFor === i ? -1 : i; x.paint(); }; d.append(e);
            if (st.mode === 'song') d.append(text(t, i, 'word', 'Слово в пісні', 30), text(t, i, 'task', 'Що зняти', 60, true)); else if (st.mode === 'text') d.append(text(t, i, 'task', 'Текст для гостей', 60));
            if (emojiFor === i) { const g = h('div', 'emos'); D.emoji.forEach((m) => { const b = h('button', '', m); b.type = 'button'; b.onclick = () => { emojiFor = -1; put(i, { emoji: m }); x.paint(); }; g.append(b); }); d.append(g); }
            return d;
          })) },
          { id: 'count', data: [rows.length, st.mode], build: () => { const r = h('div', 'keys'); r.append(key('Додати ще', '', () => set({ triggers: fresh().concat(Object.assign({}, D.triggers[st.mode][rows.length % 6])) }), rows.length >= 6), key('Прибрати останнє', '', () => set({ triggers: fresh().slice(0, -1) }), rows.length <= 1)); return r; } },
          button('std', 'Повернути стандартні', () => x.ask('Замінити всі слова стандартними?', () => { emojiFor = -1; set({ triggers: D.triggers[st.mode].map((t) => Object.assign({}, t)) }); })),
          pick('elim', 'Хто вибуває', [['last', 'Останній, хто надіслав фото'], ['manual', 'Лише ті, кого я відмічу, і хто не встиг']], st.elim, (v) => set({ elim: v })),
          { id: 'secs', data: st.secs, build: () => { const sl = h('select'); [3, 5, 10, 15, 20, 30, 45, 60].forEach((n) => { const o = h('option', '', n + ' с'); o.value = n; o.selected = n === st.secs; sl.append(o); }); sl.onchange = () => { set({ secs: Number(sl.value) }); sl.blur(); }; return field('Час на селфі', sl); } },
          number('cap', 'Скільки гравців може зайти, від 2 до 200', st.maxPlayers, 2, 200, (v) => set({ maxPlayers: v })),
          sound(ui, x)] },
      ],
    };
  };

  /* ======== Хто серед нас ======== */
  const who = (s, ui, x) => {
    const alive = s.wall.filter((w) => w.on).length, left = (ui.questions || []).filter((q) => !s.done.includes(q)), src = (p) => (p ? '/api/event-guests/photo/' + p : null), lobby = s.phase === 'lobby';
    const top = { lobby: ['У грі: ' + s.online, s.note || (s.online < 3 ? 'Потрібно щонайменше троє гостей.' : 'Можна загадувати.')], fact: [s.asked ? 'Під підозрою: ' + alive : 'Раунд ' + s.round, s.note || (s.stat ? '«Так» відповіли ' + s.stat.yes + '%. ' : '') + 'Факт: «' + s.fact + '»'], question: [s.left + ' с', 'Відповіли ' + s.answered + ' з ' + s.online + '. ' + s.q],
      dim: [s.stat && s.stat.out ? 'Згасло облич: ' + s.stat.out : 'Усі лишаються', '«Так» відповіли ' + (s.stat ? s.stat.yes : 0) + '%'], final: ['Фінал, ' + s.left + ' с', 'Гості голосують на телефонах.'], drum: ['І це…', 'Зараз екран розкриє відповідь.'], reveal: [s.result ? 'Це ' + s.result.name : '', s.result ? (s.result.count ? 'Вгадали: ' + s.result.count + ' із ' + s.result.bets : 'Ніхто не вгадав') : ''], board: ['Рейтинг на екрані', ''] }[s.phase];
    const toFinal = alive <= s.finalists && s.asked > 0;
    const main = { lobby: { text: 'Загадати гостя', off: s.online < 3, go: () => x.send({ t: 'round' }) }, fact: toFinal ? { text: 'Фінал', go: () => x.send({ t: 'final' }) } : { text: 'Наступне запитання', off: !left.length, go: () => x.send({ t: 'ask', q: left[0] }) }, question: { text: 'Завершити відповіді', go: () => x.send({ t: 'close' }) }, final: { text: 'Розкрити', go: () => x.send({ t: 'closefinal' }) }, reveal: { text: 'Показати рейтинг', go: () => x.send({ t: 'board' }) }, board: { text: 'Загадати наступного', go: () => x.send({ t: 'round' }) } }[s.phase] || null;
    const kick = (p) => x.ask(REMOVE(p.name), () => (x.laptop ? x.cmd('kick', { key: p.key }) : x.send({ t: 'kick', key: p.key })));
    return {
      main,
      side: [s.phase === 'fact' && s.asked > 0 && !toFinal && { text: 'Одразу фінал', go: () => x.send({ t: 'final' }) }, s.phase === 'reveal' && { text: 'Загадати наступного', go: () => x.send({ t: 'round' }) },
        ['fact', 'question', 'final'].includes(s.phase) && { text: 'Скасувати раунд', go: () => x.ask('Скасувати цей раунд?', () => x.send({ t: 'cancel' })) }],
      tabs: [
        { id: 'game', name: 'Гра', blocks: [now(top[0], top[1]),
          s.phase === 'fact' && { id: 'own', build: () => { const f = h('form', 'line'), i = h('input'), b = key('Поставити'); b.type = 'submit'; i.maxLength = 120; i.placeholder = 'Своє запитання'; i.setAttribute('aria-label', 'Своє запитання'); f.append(i, b); f.onsubmit = (e) => { e.preventDefault(); const q = i.value.trim(); if (q) { x.send({ t: 'ask', q }); i.value = ''; i.blur(); } }; return f; } },
          s.phase === 'fact' && { id: 'qs', data: left, build: () => { const g = h('div', 'pick ask'); left.forEach((q) => { const b = h('button'); b.type = 'button'; b.append(h('span', '', q)); b.onclick = () => x.send({ t: 'ask', q }); g.append(b); }); return left.length ? sec('Або оберіть запитання', g) : h('p', 'hint', 'Запитання цього набору закінчились. Оберіть інший набір у налаштуваннях або напишіть своє.'); } },
          s.phase === 'board' && s.top && { id: 'top', data: s.top, build: () => { const ol = h('ol', 'rows'); s.top.forEach((p, i) => { const li = h('li'); li.append(h('span', 'place', i + 1), photo(src(p.photo), p.name), h('span', 't', p.name), h('span', 'num', p.score)); ol.append(li); }); return sec('Найуважніші гості', ol); } }] },
        { id: 'people', name: 'Гості', n: s.wall.length, blocks: [
          people(s.wall.map((w) => ({ key: w.key, name: w.name, photo: src(w.photo) })), lobby ? kick : null),
          !lobby && hint('ph', 'Прибрати гостя можна між раундами.'),
          lobby && !s.event && button('bot', 'Додати тестових гостей', () => x.send({ t: 'bot', n: 12 })), lobby && !s.event && button('nobots', 'Прибрати тестових', () => x.send({ t: 'nobots' }))] },
        { id: 'set', name: 'Налаштування', blocks: [
          (ui.sets || []).length > 0 && { id: 'sets', data: [ui.sets, ui.set, x.laptop], build: () => { const sl = h('select'); sl.disabled = !x.laptop; ui.sets.forEach((p) => { const o = h('option', '', p.title); o.value = p.id; o.selected = p.id === ui.set; sl.append(o); }); sl.onchange = () => { x.cmd('set', { v: sl.value }); sl.blur(); }; return field('Набір запитань', sl); } },
          hint('seth', 'Свої набори створюють на ноутбуці, у лобі гри.'), sound(ui, x),
          lobby && s.round > 0 && danger('reset', 'Почати спочатку', x, 'Обнулити бали й почати спочатку?', () => x.send({ t: 'reset' }))] },
      ],
    };
  };

  /* ======== Ялинкобуд ======== */
  const builders = (s, ui, x) => {
    const lobby = s.phase === 'lobby', n = s.count, clock = (v) => Math.floor(v / 60) + ':' + String(v % 60).padStart(2, '0');
    const EV = { cat: ['Кіт на ялинці', 'Гості трусять телефони.'], toys: ['Падають іграшки', 'Гості ловлять їх на телефонах.'], snow: ['Хуртовина', 'Гості змітають сніг з екранів.'] };
    const top = { lobby: n ? ['Гостей: ' + n, 'Коли всі зайдуть, натисніть «Почати гру».'] : ['Чекаємо гостей', 'Гості сканують QR-код на екрані.'], intro: ['Старт за ' + s.left, ''],
      build: ['Ялинка ' + Math.floor(s.pct) + '%', 'Лишилося приблизно ' + clock(s.left) + ' будівництва.'], event: s.ev ? EV[s.ev.id] : ['', ''], garland: ['Гірлянда ' + Math.floor(s.garland * 100) + '%', 'Гості засвічують лампочки.'], final: ['Ялинка готова', 'Разом набрали ' + s.total + ' балів.'] }[s.phase];
    const main = { lobby: { text: 'Почати гру', off: !n, go: () => x.send({ t: 'start' }) }, final: { text: 'Зіграти ще раз', go: () => x.send({ t: 'reset' }) }, garland: { text: 'Показати фінал', skip: true, go: () => x.ask('Завершити гірлянду й показати фінал?', () => x.send({ t: 'next' })) } }[s.phase]
      || (s.phase === 'intro' ? null : { text: 'Одразу до гірлянди', skip: true, go: () => x.ask('Добудувати ялинку й перейти до гірлянди?', () => x.send({ t: 'next' })) });
    const best = s.players.filter((p) => p.n > 0).sort((a, b) => b.n - a.n).slice(0, 5).map((p) => [p.name, p.n]);
    return {
      main,
      side: [!lobby && s.phase !== 'final' && { text: 'Почати спочатку', go: () => x.ask('Зупинити гру й почати спочатку? Гості залишаться.', () => x.send({ t: 'reset' })) }],
      tabs: [
        { id: 'game', name: 'Гра', blocks: [now(top[0], top[1]),
          lobby && pick('len', 'Скільки триває гра', s.lengths.map((v) => [v, v + ' хв']), s.min, (v) => x.send({ t: 'len', min: v })),
          best.length > 0 && { id: 'best', data: best, build: () => { const ul = h('ul', 'rows'); best.forEach(([a, b]) => { const li = h('li'); li.append(h('span', 't', a), h('span', 'num', b)); ul.append(li); }); return sec('Найкращі майстри', ul); } }] },
        { id: 'people', name: 'Гості', n: s.players.length, blocks: [
          people(s.players.map((p) => ({ id: p.id, name: p.name, hue: p.look * 36, on: p.on })), (p) => x.ask(REMOVE(p.name), () => x.send({ t: 'kick', pid: p.id }))),
          button('bot', 'Додати 10 тестових гостей', () => x.send({ t: 'bot', n: 10 })),
          lobby && s.players.some((p) => p.bot) && button('nobots', 'Прибрати тестових', () => x.send({ t: 'nobots' })),
          s.players.length > 0 && danger('clear', 'Прибрати всіх', x, 'Прибрати всіх гостей із гри?', () => x.send({ t: 'clear' }))] },
      ],
    };
  };

  /* ======== Генератор чисел ======== */
  const NUM_PALS = [['melon', 'Кавун'], ['pool', 'Басейн'], ['orange', 'Апельсин'], ['mint', 'М’ята'], ['disco', 'Дискотека'], ['newyear', 'Новий рік']];
  const numbers = (s, ui, x) => {
    const set = (o) => x.send({ t: 'settings', settings: o }), busy = Boolean(ui.busy), recent = busy ? s.recent.slice(1) : s.recent;
    const top = !x.laptop ? ['Чекаємо на ноутбук', 'Відкрийте генератор на ноутбуці.'] : busy ? ['Обираємо число', 'Дивіться на екран.'] : s.last === null ? ['Готово до старту', 'Числа від ' + s.min + ' до ' + s.max + '.'] : [String(s.last), s.left ? (s.unique ? 'Лишилося чисел: ' + s.left + '.' : '') : 'Усі числа вже випали.'];
    return {
      main: s.left ? { text: 'Обрати число', off: !x.laptop || busy, go: () => x.cmd('draw') } : { text: 'Почати спочатку', off: busy, go: () => x.send({ t: 'reset' }) },
      tabs: [
        { id: 'game', name: 'Числа', blocks: [now(top[0], top[1]),
          recent.length > 0 && { id: 'recent', data: recent, build: () => sec('Вже випали', h('p', 'hint', recent.join(', '))) },
          recent.length > 0 && danger('reset', 'Почати спочатку', x, 'Забути числа, які вже випали?', () => x.send({ t: 'reset' }), busy)] },
        { id: 'set', name: 'Налаштування', blocks: [
          number('min', 'Від', s.min, 0, s.max - 1, (v) => set({ min: v })), number('max', 'До', s.max, s.min + 1, 9999, (v) => set({ max: v })),
          toggle('uniq', 'Без повторів', s.unique, (v) => set({ unique: v }), false, 'Число, яке вже випало, більше не випаде.'),
          pick('look', 'Вигляд', [['rubber', 'Гумові цифри'], ['claw', 'Автомат із клешнею']], s.look, (v) => set({ look: v }), busy),
          pick('pal', 'Кольори', NUM_PALS, s.pal, (v) => set({ pal: v })),
          button('rnd', 'Випадкові кольори', () => x.cmd('colors'), !x.laptop), !x.laptop && hint('lap', 'Працює, коли генератор відкрито на ноутбуці.')] },
      ],
    };
  };

  return { h, icon, key, ui: { sec, now, hint, pick, danger }, games: {
    'loud-races': { name: 'Гучні перегони', view: races }, 'evening-quiz': { name: 'Вікторина вечора', view: quiz }, 'greetings-wall': { name: 'Стіна вітань', view: wall }, 'photo-tree': { name: 'Ялинка гостей', view: tree },
    ceremony: { name: 'Церемонія нагородження', view: ceremony }, 'catch-moment': { name: 'Лови мить', view: moment }, 'who-among-us': { name: 'Хто серед нас', view: who }, yalynkobud: { name: 'Ялинкобуд', view: builders }, 'random-number': { name: 'Генератор чисел', view: numbers },
  } };
})();
