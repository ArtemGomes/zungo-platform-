// Спільна клієнтська частина ігор Event Space (підключається на сторінках ведучого й гравця).
//   FunHost.host({ game, onState, onRoom, hello, setupLink, manual }) — екран ведучого: вебсокет, кімната, QR, екран-заглушка
//     (немає входу / немає доступу), таймер демо, статус зв'язку. hello — об'єкт або функція з додатковими полями для повідомлення «host» (напр. { quiz }); manual: true — не підключатись само, викликайте connect().
//     setupLink { href, text } — кнопка на екрані помилки налаштування. Повертає { send, connect, ui }.
//     Пульт у телефоні (Telegram): ui({ sound, … }) передає йому те, що живе лише на цій сторінці; onCmd(m) отримує його команди (m.do).
//     m.rset у стані зростає, коли налаштування змінив пульт: тоді сторінка бере m.settings замість своїх.
//   FunHost.player({ game, room, onJoined, onMe, onError }) — телефон гравця: вебсокет, перепідключення.
//     Повертає { join(name), send(obj), get joined() }.
// Потрібні на сторінці ведучого елементи #qr і #link (для QR-коду) — решту елементів додає цей скрипт.
// Демо для замовника: ?demo=<адреса сторінки ведучого>. Акаунт не потрібен, усі виходи ведуть назад на сторінку /p/<адреса>.
//   FunHost.demo — адреса сторінки або '', FunHost.home — куди веде кнопка «вийти».
// Екран для гостей: та сама сторінка ведучого з ?show=1, відкрита другим вікном на проєкторі. Вона нічого не вирішує:
// показує стан, який їй передає вікно ведучого (BroadcastChannel, у межах цього браузера), а кнопок не має.
//   FunHost.show — це екран для гостей; FunHost.showing() — екран для гостей відкрито (тоді звук грає там, а тут мовчить).
//   FunHost.share({ … }) — передати на екран для гостей те, чого немає у стані гри (тема, звук, слайд); там це приходить в onShare(усе разом).
//   Таких екранів може бути кілька (проєктор і перегляд у пульті застосунку), стан отримують усі.
// Пульт застосунку (desktop/src/pult) слухає той самий канал: бере звідти стан гри та ui, а команди надсилає так само, як пульт у Telegram.
//   Що сховати на екрані для гостей, кожна гра описує у своєму CSS через клас .fh-show.
(function () {
  var demoSlug = (new URLSearchParams(location.search).get('demo') || '').replace(/[^a-z0-9-]/g, '');
  var home = demoSlug ? '/p/' + demoSlug : '/';
  var show = new URLSearchParams(location.search).has('show');
  var WS = function (game) { return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws/' + game; };
  var el = function (html) { var d = document.createElement('div'); d.innerHTML = html; return d.firstElementChild; };
  var link = showLink(/\/games\/([^/]+)\/host\.html$/.exec(location.pathname));
  var css = '#fh-gate{position:fixed;inset:0;z-index:50;background:var(--asphalt,#0e1016);color:var(--text,#f2f0ea);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3vh;text-align:center;padding:5vw;font-family:var(--body,system-ui,Arial,sans-serif)}' +
    '#fh-gate[hidden]{display:none}#fh-gate p{font-size:clamp(18px,2.4vw,36px);max-width:28em;line-height:1.5}' +
    '#fh-gate .row{display:flex;gap:12px;flex-wrap:wrap;justify-content:center}' +
    '#fh-gate a{font:700 18px var(--body,system-ui,Arial,sans-serif);padding:14px 22px;border-radius:12px;border:1px solid var(--line,#2b3040);background:var(--lane,#171a23);color:inherit;text-decoration:none}' +
    '#fh-gate a.go{background:var(--yellow,#ffc933);border-color:var(--yellow,#ffc933);color:#17140a;font-weight:800}' +
    '#fh-demo{position:fixed;right:14px;top:14px;z-index:40;background:#2b2244;border:1px solid #6b52b3;color:#e6dfff;padding:8px 16px;border-radius:99px;font:700 15px system-ui,Arial,sans-serif}' +
    '#fh-demo.low{background:#5a1f2a;border-color:#ff6b7f;color:#fff}#fh-demo[hidden]{display:none}' +
    '#fh-status{position:fixed;right:1vw;bottom:.8vh;z-index:5;font:12px system-ui,Arial,sans-serif;color:var(--muted,#8e93a6)}';

  // Інтернет може зникнути мовчки: браузер ще хвилинами вважає з'єднання живим. Сервер під час гри шле стан кілька разів на секунду,
  // тож тиша означає обрив, і чекати далі немає чого. busy() — чи маємо зараз щось чути; again() — відкрити нове з'єднання.
  function watch(busy, again) {
    var last = Date.now(), quiet = 10000;
    setInterval(function () { if (!busy()) last = Date.now(); else if (Date.now() - last > quiet) { api.wait(); again(); } }, 1000);
    var api = { heard: function () { last = Date.now(); quiet = 5000; }, wait: function () { last = Date.now(); quiet = 10000; } };
    // Комп'ютер щойно перейшов на іншу мережу: старе з'єднання вже не оживе.
    addEventListener('online', function () { if (busy() && Date.now() - last > 1500) { api.wait(); again(); } });
    return api;
  }

  // Зв'язок між вікном ведучого і екраном для гостей.
  function showLink(page) {
    var none = { post: function () {}, share: function () {}, ui: function () {}, showing: function () { return false; } };
    if (!page || !window.BroadcastChannel) return none;
    var ch = new BroadcastChannel('fh_show_' + page[1] + (demoSlug ? '_demo' : '')), KEYS = [' ', 'Enter', 'ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'PageDown', 'PageUp'];
    var style = function (css) { var s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); };
    if (show) {
      document.documentElement.classList.add('fh-show', 'fh-wait');
      style('.fh-show body{pointer-events:none;cursor:none}.fh-show{cursor:none}.fh-show #fhBarTog,.fh-show #fh-status{display:none!important}' +
        '#fh-soon{position:fixed;inset:0;z-index:70;display:none;place-items:center;text-align:center;padding:5vw;background:#171626;color:#fff;font:800 clamp(30px,6vw,110px)/1.1 var(--display,system-ui,sans-serif)}.fh-wait #fh-soon{display:grid}');
      document.body.appendChild(el('<div id="fh-soon">Зараз почнемо</div>'));
      var hello = function (first) { ch.postMessage({ k: 'show', first: first === true }); };
      hello(true); setInterval(hello, 1000);
      addEventListener('pagehide', function () { ch.postMessage({ k: 'gone' }); });
      // Клавіші та клікер працюють, навіть якщо активне вікно на проєкторі: передаємо їх ведучому.
      addEventListener('keydown', function (e) {
        e.stopImmediatePropagation();
        if (/^[fFаА]$/.test(e.key)) { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(function () { /* не дозволено */ }); }
        else if (KEYS.indexOf(e.key) >= 0) { e.preventDefault(); if (!e.repeat) ch.postMessage({ k: 'key', key: e.key }); }
      }, true);
      return { post: none.post, share: none.share, ui: none.ui, showing: none.showing, listen: function (opts) {
        ch.onmessage = function (e) {
          var m = e.data;
          if (m.k === 'wait') document.documentElement.classList.add('fh-wait');
          if (m.k === 'share' && opts.onShare) opts.onShare(m.data);
          if (m.k === 'room') opts.room(m.room);
          if (m.k === 'state') { document.documentElement.classList.remove('fh-wait'); opts.state(m.state); }
        };
        hello(true);
      } };
    }
    var seen = 0, panel = 0, room = null, state = null, shared = null, uiLast = null, pill = null;
    style('#fh-pill{position:fixed;left:8px;top:8px;z-index:40;pointer-events:none;background:#12352a;border:1px solid #2f8f6b;color:#d5ffee;padding:4px 11px;border-radius:99px;font:600 13px/1.3 system-ui,Arial,sans-serif}');
    var paint = function () { var on = api.showing(); if (on && !pill) document.body.appendChild(pill = el('<div id="fh-pill" role="status">Гра на проєкторі</div>')); if (pill) pill.hidden = !on; };
    var api = {
      showing: function () { return Date.now() - seen < 3500; },
      heard: function () { return api.showing() || Date.now() - panel < 3500; },
      onDo: null, // команда з пульта застосунку
      post: function (k, data) { var m = { k: k }; m[k] = data; if (k === 'room') room = m; else state = k === 'state' ? m : null; if (api.heard()) ch.postMessage(m); },
      ui: function (data) { uiLast = { k: 'ui', ui: data }; if (api.heard()) ch.postMessage(uiLast); },
      share: function (data) { shared = Object.assign(shared || {}, data); if (api.heard()) ch.postMessage({ k: 'share', data: shared }); },
    };
    ch.onmessage = function (e) {
      var m = e.data;
      if (m.k === 'gone') seen = Math.min(seen, Date.now() - 2300); // якщо відкрито ще один екран, він озветься за секунду
      if (m.k === 'do' && api.onDo) api.onDo(m.m);
      if (m.k === 'key') document.body.dispatchEvent(new KeyboardEvent('keydown', { key: m.key, bubbles: true, cancelable: true }));
      if (m.k === 'show' || m.k === 'panel') { var first = m.first || !api.heard(); if (m.k === 'show') seen = Date.now(); else panel = Date.now(); if (first) { if (shared) ch.postMessage({ k: 'share', data: shared }); if (room) ch.postMessage(room); if (uiLast) ch.postMessage(uiLast); if (state) ch.postMessage(state); } }
      paint();
    };
    ch.postMessage({ k: 'wait' }); // сторінку ведучого щойно відкрили: на проєкторі ще нічого показувати
    addEventListener('pagehide', function () { ch.postMessage({ k: 'wait' }); });
    setInterval(paint, 1000);
    return api;
  }

  // Великий екран не гасне, доки відкрита сторінка ведучого (браузер знімає блокування, коли вкладку сховали).
  function keepAwake() {
    var ask = function () { if (!document.hidden && navigator.wakeLock) navigator.wakeLock.request('screen').catch(function () { /* не дозволено */ }); };
    ask(); document.addEventListener('visibilitychange', ask); document.addEventListener('pointerdown', ask, { once: true });
  }

  function host(opts) {
    keepAwake();
    var game = opts.game, ws, noReconnect = false, takeover = false, uiNow = null, changed = 0, saveKey = 'funhost_host_' + game + (demoSlug ? '_demo' : '');
    var helloNow = function () { return Object.assign({}, typeof opts.hello === 'function' ? opts.hello() : opts.hello); };
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    var gate = el('<div id="fh-gate" hidden role="alert"><h1 id="fh-gate-title"></h1><p id="fh-gate-msg"></p><div class="row">' +
      '<a class="go" id="fh-login" href="/#account">Увійти в Event Space</a><a class="go" id="fh-pricing" href="/#tariffs" hidden>Відкрити доступ</a><a class="go" id="fh-setup" href="/" hidden></a><a class="go" id="fh-take" href="#" hidden></a><a href="/">← На головну</a></div></div>');
    if (demoSlug) document.addEventListener('click', function (e) { // жодних виходів на сайт Event Space: замовник бачить послугу ведучого
      var a = e.target.closest && e.target.closest('a[href="/"]'); if (a) a.href = home;
    }, true);
    // Гра йде на іншому комп'ютері: перенести її сюди можна лише свідомим натисканням.
    gate.querySelector('#fh-take').addEventListener('click', function (e) { e.preventDefault(); gate.hidden = true; noReconnect = false; takeover = true; connect(); });
    var demo = el('<div id="fh-demo" hidden></div>'), status = el('<div id="fh-status"></div>');
    document.body.append(gate, demo, status);
    var homeBtn = document.getElementById('bHome'); if (demoSlug && homeBtn) homeBtn.textContent = '← До всіх ігор';
    if (demoSlug) document.querySelectorAll('a[href="/"]').forEach(function (a) { if (a.id !== 'fh-setup') { a.href = home; a.textContent = '← До всіх ігор'; } });
    document.getElementById('fh-gate-title').textContent = opts.title || '';
    function paintRoom(m) {
      var url = location.origin + '/games/' + game + '/play.html?r=' + m.id;
      if (window.qrcode && document.getElementById('qr')) {
        var q = window.qrcode(0, 'M'); q.addData(url); q.make();
        document.getElementById('qr').innerHTML = q.createSvgTag({ cellSize: 8, margin: 0, scalable: true });
      }
      if (document.getElementById('link')) document.getElementById('link').textContent = url.replace(/^https?:\/\//, '');
      if (opts.onRoom) opts.onRoom(m, url);
    }
    function paintState(m) {
      if (typeof m.demoLeft === 'number') {
        demo.hidden = false;
        demo.textContent = 'Демо: залишилось ' + Math.floor(m.demoLeft / 60) + ':' + String(m.demoLeft % 60).padStart(2, '0');
        demo.classList.toggle('low', m.demoLeft <= 60);
      } else demo.hidden = true;
      if (opts.onState) opts.onState(m);
    }
    if (show) {
      link.listen({ room: paintRoom, state: paintState, onShare: opts.onShare });
      return { send: function () {}, connect: function () {}, ui: function () {} };
    }

    function showGate(m) {
      noReconnect = true;
      document.getElementById('fh-gate-msg').textContent = m.msg || 'Запуск гри недоступний.';
      document.getElementById('fh-login').style.display = m.code === 'auth' ? '' : 'none';
      document.getElementById('fh-pricing').hidden = !!demoSlug || !(m.code === 'forbidden' || m.code === 'demo_end');
      var take = document.getElementById('fh-take');
      take.hidden = m.code !== 'busy' && m.code !== 'moved';
      take.textContent = m.code === 'moved' ? 'Продовжити тут' : 'Вести гру тут';
      var setup = document.getElementById('fh-setup');
      setup.hidden = !(m.code === 'setup' && opts.setupLink);
      if (!setup.hidden) { setup.href = opts.setupLink.href; setup.textContent = opts.setupLink.text; }
      demo.hidden = true; gate.hidden = false; status.textContent = '';
      try { ws.close(); } catch (e) { /* ignore */ }
    }
    var alive = watch(function () { return ws && !noReconnect; }, function () { status.textContent = 'зв’язок втрачено, підключаюсь…'; connect(); });
    function connect() {
      var old = ws, me = ws = new WebSocket(WS(game));
      alive.wait();
      if (!status.textContent) status.textContent = 'з’єднання…'; // manual: поки гру не обрали, з'єднуватись нема з чим
      if (old) try { old.close(); } catch (e) { /* ignore */ }
      ws.onopen = function () {
        if (me !== ws) return;
        status.textContent = 'підключено';
        var hello = helloNow(); if (demoSlug) hello.guestDemo = true; else saveKey = 'funhost_host_' + game + (hello.quiz ? '_' + hello.quiz : '');
        var saved = {}; try { saved = JSON.parse(localStorage.getItem(saveKey) || '{}'); } catch (e) { /* ignore */ }
        ws.send(JSON.stringify(Object.assign({ t: 'host', room: saved.id, key: saved.key, takeover: takeover }, hello)));
      };
      ws.onmessage = function (e) {
        if (me !== ws) return;
        alive.heard();
        var m = JSON.parse(e.data);
        if (m.t === 'room') {
          takeover = false;
          try { localStorage.setItem(saveKey, JSON.stringify({ id: m.id, key: m.key })); } catch (err) { /* ignore */ }
          link.post('room', { id: m.id });
          paintRoom(m);
          if (uiNow) send({ t: 'ui', ui: uiNow });
        }
        if (m.t === 'cmd' && opts.onCmd) opts.onCmd(m);
        if (m.t === 'state') {
          m.rset = (m.rset || 0) + changed;
          link.post('state', m);
          paintState(m);
        }
        if (m.t === 'err') { link.post('wait'); showGate(m); }
      };
      ws.onclose = function () { if (noReconnect || me !== ws) return; status.textContent = 'зв’язок втрачено, підключаюсь…'; setTimeout(function () { if (me === ws && !noReconnect) connect(); }, 1000); };
    }
    var send = function (o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
    var ui = function (o) { uiNow = Object.assign({}, uiNow, o); link.ui(uiNow); send({ t: 'ui', ui: uiNow }); };
    link.onDo = function (m) {
      if (m.t === 'cmd') { if (opts.onCmd) opts.onCmd(m); return; }
      send(m);
      // Сторінка має взяти нові налаштування зі стану, коли сервер їх уже прийняв. Другий раз на випадок повільного інтернету.
      if (['settings', 'theme', 'trig'].indexOf(m.t) >= 0) [400, 1800].forEach(function (ms) { setTimeout(function () { changed++; }, ms); });
    };
    if (!opts.manual) connect();
    setInterval(function () { send({ t: 'ping' }); }, 30000); // щоб хостинг не «засинав»
    return { send: send, connect: connect, ui: ui };
  }

  function player(opts) {
    var game = opts.game, room = (opts.room || '').toUpperCase(), ws, pid = null, joined = false, name = '', extra = null;
    try { pid = localStorage.getItem('funhost_pid_' + game + '_' + room); } catch (e) { /* ignore */ }
    function sendJoin() { var m = { t: 'join', room: room, name: name, pid: pid }; if (extra) for (var k in extra) m[k] = extra[k]; ws.send(JSON.stringify(m)); }
    var alive = watch(function () { return joined; }, function () { connect(); });
    function connect() {
      var old = ws, me = ws = new WebSocket(WS(game));
      alive.wait();
      if (old) try { old.close(); } catch (e) { /* ignore */ }
      ws.onopen = function () { if (joined && me === ws) sendJoin(); };
      ws.onmessage = function (e) {
        if (me !== ws) return;
        alive.heard();
        var m = JSON.parse(e.data);
        if (m.t === 'err') { joined = false; if (opts.onError) opts.onError(m.msg); }
        if (m.t === 'joined') {
          pid = m.pid;
          try { localStorage.setItem('funhost_pid_' + game + '_' + room, pid); } catch (err) { /* ignore */ }
          if (opts.onJoined) opts.onJoined(m);
        }
        if (m.t === 'me' && opts.onMe) opts.onMe(m);
      };
      ws.onclose = function () { if (me === ws) setTimeout(function () { if (me === ws) connect(); }, 800 + Math.random() * 1200); }; // не всі телефони в одну мить
    }
    connect();
    setInterval(function () { if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'ping' })); }, 30000);
    return {
      join: function (n, more) { name = n; extra = more || null; joined = true; if (ws.readyState === 1) sendJoin(); },
      send: function (o) { if (joined && ws.readyState === 1) ws.send(JSON.stringify(o)); },
      get joined() { return joined; },
    };
  }

  window.FunHost = { host: host, player: player, demo: demoSlug, home: home, show: show, showing: link.showing, share: link.share };
})();
