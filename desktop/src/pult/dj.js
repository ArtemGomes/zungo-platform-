// Налаштування екрана діджея в пульті. Самі вони живуть на сторінці /dj/screen.html: тут читаємо, що там вибрано,
// і натискаємо ті самі кнопки. Так логотип, тариф, пробний режим і збереження працюють однаково на сайті й у застосунку.
window.DJ = (function () {
  const { h } = PULT;
  // Що зараз на сторінці. Виконується в ній, тому лише прості дані.
  const LOOK = `(() => {
    const q = (s) => document.querySelector(s), on = (b) => b.getAttribute('aria-pressed') === 'true';
    const list = (s) => [...document.querySelectorAll(s)].map((b) => ({ t: b.textContent.trim(), on: on(b), bg: b.style.backgroundImage || b.querySelector('i')?.style.backgroundImage || '' }));
    if (!q('#panel')) return null;
    const a = q('#note a');
    return { presets: list('#presets button'), scenes: list('#scenes button'), pals: list('#pals button'), pos: list('#pos button'), look: list('#look button'), src: list('[data-src]'), mode: list('#hideqr,#big,#final').map((b) => (/ QR$/.test(b.t) && b.t !== 'Великий QR' ? { ...b, t: 'Сховати QR (Q)' } : b)),
      own: [1, 2, 3].map((i) => q('#own' + i).value), logo: !q('#haslogo').hidden, size: Number(q('#size').value), msg: q('#msg').textContent,
      note: q('#note').hidden ? '' : q('#note span').textContent, link: q('#note').hidden || !a.textContent ? null : [a.textContent, a.getAttribute('href')], trial: document.body.classList.contains('trial'), over: !q('#end').hidden };
  })()`;
  // Власне меню сторінки ховаємо: його видно на проєкторі, а всі кнопки є в пульті.
  function tidy(view) {
    view.insertCSS('#tog,#panel{display:none!important}').catch(() => {});
    view.executeJavaScript("document.body.classList.add('closed');0").catch(() => {});
  }

  // Повідомлення сторінки, які для застосунку неправильні.
  const say = (msg) => (/вкладці «Музика»/.test(msg) ? 'Виберіть, звідки брати музику.'
    : /^Звук вкладки/.test(msg) ? 'Не вдалося взяти звук комп’ютера. ' + (app.platform === 'darwin' ? 'Дозвольте його для Event Space у системних налаштуваннях: «Приватність і безпека», розділ про запис екрана й системного звуку. Потім перезапустіть застосунок.' : 'Перевірте, чи працюють колонки, і спробуйте ще раз.')
      : /^Немає доступу до мікрофона/.test(msg) ? 'Немає доступу до мікрофона. Дозвольте його для Event Space у системних налаштуваннях.' : msg);
  const sec = (title, node) => { const d = h('section', 'sec'); d.append(h('h2', '', title), node); return d; };
  function view(s, x) {
    const click = (sel, i = 0) => x.run(`document.querySelectorAll(${JSON.stringify(sel)})[${i}]?.click();0`);
    const put = (sel, value) => x.run(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.value = ${JSON.stringify(String(value))}; e.dispatchEvent(new Event('input')); })();0`);
    const chip = (text, on, go) => { const b = h('button', 'k', text); b.type = 'button'; if (on !== null) b.setAttribute('aria-pressed', on); b.onclick = go; return b; };
    const row = (...kids) => { const d = h('div', 'chips'); d.append(...kids); return d; };
    const chips = (id, title, list, sel) => ({ id, data: list, build: () => sec(title, row(...list.map((b, i) => chip(b.t, b.on, () => click(sel, i))))) });
    const looks = (id, title, list, sel, low) => ({ id, data: list, build: () => {
      const g = h('div', 'looks' + (low ? ' low' : ''));
      list.forEach((o, i) => { const b = h('button'), c = h('i'); b.type = 'button'; b.setAttribute('aria-pressed', o.on); c.style.background = o.bg || 'linear-gradient(90deg,#7b2cff,#1deaea,#ffc45e,#ff4fa3)'; b.append(c, h('span', '', o.t)); b.onclick = () => click(sel, i); g.append(b); });
      return sec(title, g);
    } });
    const about = [
      s.over && { id: 'end', build: () => h('p', 'hint', 'Пробний час на сьогодні закінчився. З будь-яким тарифом екран працює весь вечір.') },
      s.note && { id: 'note', data: [s.note, s.link], build: () => { const d = row(h('span', '', s.note)); if (s.link) d.append(chip(s.link[0], null, () => x.site(s.link[1]))); return d; } },
    ];
    return { tabs: [
      { id: 'style', name: 'Стилі', blocks: [...about, looks('presets', 'Готові стилі', s.presets, '#presets button'), { id: 'any', build: () => row(chip('Випадковий стиль', null, () => click('#any'))) }] },
      { id: 'pic', name: 'Фон і кольори', blocks: [...about, chips('scenes', 'Фон', s.scenes, '#scenes button'), looks('pals', 'Кольори', s.pals, '#pals button', true),
        { id: 'own', data: s.own, build: () => sec('Свої кольори', row(...s.own.map((c, i) => { const e = h('input'); e.type = 'color'; e.value = c; e.setAttribute('aria-label', ['Перший', 'Другий', 'Третій'][i] + ' колір'); e.oninput = () => put('#own' + (i + 1), e.value); e.onchange = () => e.blur(); return e; }), chip('Випадкові кольори', null, () => click('#rnd')))) }] },
      { id: 'logo', name: 'Логотип', blocks: [...about,
        { id: 'up', data: s.logo, build: () => { const r = row(chip(s.logo ? 'Замінити логотип' : 'Завантажити логотип (PNG)', null, () => click('#up'))); if (s.logo) r.append(chip('Прибрати логотип', null, () => click('#del'))); return r; } },
        !s.logo && { id: 'uph', build: () => h('p', 'hint', 'Найкраще PNG з прозорим тлом.') },
        s.logo && { id: 'size', data: s.size, build: () => { const e = h('input'); e.type = 'range'; e.min = 10; e.max = 100; e.value = s.size; e.setAttribute('aria-label', 'Розмір логотипа'); e.oninput = () => put('#size', e.value); e.onchange = () => e.blur(); return sec('Розмір', row(e)); } },
        s.logo && chips('pos', 'Де стоїть', s.pos, '#pos button'), s.logo && chips('look', 'Вигляд', s.look, '#look button'),
        /логотип|файл/i.test(s.msg) && { id: 'msg', data: s.msg, build: () => h('p', 'hint', s.msg) }] },
      { id: 'snd', name: 'Музика й QR', blocks: [...about, chips('src', 'Під яку музику рухається фон', s.src, '[data-src]'),
        { id: 'msg', data: s.msg, build: () => h('p', 'hint', say(s.msg)) }, chips('mode', 'QR-код для гостей', s.mode, '#hideqr,#big,#final')] },
    ] };
  }
  return { LOOK, tidy, view };
})();
