// «Лови мить», режим «Повтори фото»: телефон гостя. Бере з play.html $, box, client, me, joined, roomId.
window.Repeat = (function () {
  const exUrl = (id) => '/api/moment-example/' + roomId + '/' + id, shotUrl = (id) => '/api/moment-photo/' + roomId + '/' + id;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  // Камера ввімкнена від входу й до фіналу: приклад з'явився, гість одразу знімає, і знімок сам летить на екран.
  // step: '' — камера або вже надіслане фото, 'cam' — гість перезнімає, 'check' — знімок надсилається
  let step = '', shot = '', sending = false, timer = 0, sentOver = null, ex = null, sig = '', stream = null, facing = 'environment', camErr = false, err = '', slow = false, opening = 0, busy = false, big = 0;

  function login(msg, title) {
    box('<h1>' + esc((title || 'Повтори фото').toUpperCase()) + '</h1><p class="lead">Дивись на фото-приклад, збери компанію і зніміть таке саме. Найкраще побачить увесь зал!</p>' +
      '<label class="rlabel" for="name">Як тебе підписати?</label><input id="name" maxlength="24" placeholder="Ім’я, стіл або що завгодно" autocomplete="off"><button id="go">Увімкнути камеру й грати</button><p class="err" id="err" role="alert"></p><p class="lead rsmall">Пишеш один раз, далі всі фото підпишуться самі. Фото бачить зал на великому екрані, із сервера вони зникають за добу.</p>');
    $('err').textContent = msg || '';
    try { $('name').value = localStorage.getItem('gp_name') || ''; } catch (e) { /* без збереженого імені */ }
    if (!roomId) { $('err').textContent = 'Немає коду кімнати. Скануй QR-код з екрана.'; $('go').disabled = true; }
    const go = async () => { if ($('go').disabled) return; const n = $('name').value.trim(); if (!n) { $('err').textContent = 'Напиши, як підписати твої фото.'; return; } try { localStorage.setItem('gp_name', n); } catch (e) { /* не страшно */ } sig = ''; $('go').disabled = true; $('go').textContent = 'Дозволь камеру…'; await openStream(); awake(); client.join(n); };
    $('go').onclick = go; $('name').onkeydown = (e) => { if (e.key === 'Enter') go(); };
  }

  /* ---- камера ---- */
  function stopStream() { opening++; busy = false; if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; } }
  async function openStream() {
    stopStream(); const my = opening; camErr = false; busy = true;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
      if (my !== opening) return s.getTracks().forEach((t) => t.stop());   // поки камера вмикалася, гість пішов далі
      stream = s; busy = false; const v = $('rvid'); if (v) { v.srcObject = s; v.classList.toggle('mirror', facing === 'user'); await v.play().catch(() => {}); }
    } catch (e) { if (my === opening) { busy = false; camErr = true; paint(); } }
  }
  // Телефон згорнули: камеру вимикаємо, повернулись: вмикаємо знову.
  document.addEventListener('visibilitychange', () => { if (!joined || !me || me.mode !== 'photo') return; if (document.hidden) stopStream(); else { camErr = false; awake(); paint(); } });
  function toJpeg(src, sx, sy, sw, sh, mirror) {
    const top = slow ? 800 : 1200;
    for (let side = top; ; side = Math.round(side * .8)) {
      const k = Math.min(1, side / Math.max(sw, sh)), c = document.createElement('canvas'); c.width = Math.round(sw * k); c.height = Math.round(sh * k);
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; if (mirror) { x.translate(c.width, 0); x.scale(-1, 1); }
      x.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
      for (let q = .84; q > .45; q -= .1) { const d = c.toDataURL('image/jpeg', q); if (d.length < (slow ? 90000 : 190000)) return d; }
    }
  }
  function snap() {
    const v = $('rvid'); if (!stream || !v || !v.videoWidth) return;
    // Зберігаємо рівно те, що гість бачить у рамці.
    const r = v.clientWidth / v.clientHeight, w = v.videoWidth, h = v.videoHeight, sw = Math.min(w, h * r), sh = Math.min(h, w / r);
    shot = toJpeg(v, (w - sw) / 2, (h - sh) / 2, sw, sh, facing === 'user'); send();
  }
  async function fromFile(f) {
    if (!f) return;
    try {
      let src;
      if (window.createImageBitmap) src = await createImageBitmap(f); else { src = new Image(); src.src = URL.createObjectURL(f); await src.decode(); }
      if (!ex) return;
      shot = toJpeg(src, 0, 0, src.width, src.height, false); send();
    } catch (e) { err = 'Не вдалося відкрити це фото. Спробуй інше.'; paint(); }
  }

  /* ---- надсилання ---- */
  function send() {
    if (sending) return; step = 'check'; sending = true; err = ''; sentOver = me.mine; push(); paint();
  }
  function push() {
    client.send({ t: 'shot', ex, photo: shot }); clearTimeout(timer);
    timer = setTimeout(() => { if (!sending) return; sending = false; slow = true; err = 'Інтернет повільний. Натисни «Надіслати» ще раз.'; paint(); }, 15000);
  }
  const joined_ = () => { if (sending) push(); };   // зв'язок обірвався під час надсилання: повторюємо
  const paint = () => { sig = ''; if (me && me.mode === 'photo') render(me); };
  function stop() { stopStream(); camErr = false; reset(); }
  function reset() { clearTimeout(timer); step = ''; shot = ''; sending = false; ex = null; sig = ''; err = ''; }

  function render(m) {
    if (m.ex !== ex) { reset(); ex = m.ex; clearTimeout(big); big = ex ? setTimeout(() => { big = 0; const h = $('rhint'); if (h) h.classList.remove('big'); }, 2500) : 0; }
    if (m.phase === 'final') stopStream(); else if (!stream && !busy && !camErr && !document.hidden) openStream();
    if (sending && m.mine && m.mine !== sentOver) { sending = false; slow = false; clearTimeout(timer); step = ''; shot = ''; err = ''; }
    if (sending && m.note) { sending = false; clearTimeout(timer); }
    const open = m.phase === 'round';
    if (!open && step === 'cam') step = '';
    const t = $('rt'); if (t) t.textContent = m.left == null ? '' : Math.floor(m.left / 60) + ':' + String(m.left % 60).padStart(2, '0');
    const k = JSON.stringify([m.phase, m.ex, m.mine, m.wait, m.best, m.note, m.title, step, sending, camErr, err]); if (k === sig) return; sig = k;
    const time = '<b class="rt" id="rt"></b>', bad = m.note || err, note = '<p class="err" role="alert">' + esc(bad) + '</p>', file = '<input type="file" id="rfile" accept="image/*" hidden>';
    const wire = () => { const f = $('rfile'); if (f) f.onchange = () => { const x = f.files[0]; f.value = ''; fromFile(x); }; if (m.left != null && $('rt')) $('rt').textContent = Math.floor(m.left / 60) + ':' + String(m.left % 60).padStart(2, '0'); };
    const cam = () => { step = 'cam'; err = ''; paint(); };
    const show = () => { const v = $('rvid'); if (v && stream) { v.srcObject = stream; v.classList.toggle('mirror', facing === 'user'); v.play().catch(() => {}); } };
    const wait = (h, p) => box(camErr ? '<h1>' + h + '</h1><p class="lead">' + p + '</p><p class="lead">Камера не ввімкнулась. Нічого страшного: фото можна зробити звичайною камерою телефона.</p>' : '<div class="rcam"><div class="rview"><video id="rvid" playsinline muted autoplay></video><div class="rsay"><h1>' + h + '</h1><p>' + p + '</p></div></div></div>');

    if (m.phase === 'lobby') { wait('ТИ З НАМИ!', 'Чекай на перше фото. З’явиться, і одразу знімай таке саме!'); return show(); }
    if (m.phase === 'final') return box(m.best ? '<h1>ТВОЄ ФОТО НАЙКРАЩЕ!</h1><p class="lead">Дивись на великий екран: там усі фото вечора.</p>' : '<h1>ДЯКУЄМО!</h1><p class="lead">Дивись на великий екран: там усі фото вечора.</p>');
    if (!m.ex) { wait('ЩЕ МИТЬ', 'Зараз з’явиться наступне фото.'); return show(); }

    if (open && (step === 'cam' || (!m.mine && step !== 'check'))) {
      const redo = Boolean(m.mine);
      box('<div class="rcam"><div class="rview"><video id="rvid" playsinline muted autoplay></video><img class="rhint' + (big ? ' big' : '') + '" id="rhint" alt="Приклад" src="' + exUrl(m.ex) + '">' + time + '</div>' + (bad ? note : '') +
        (camErr ? '<button id="ralt">Відкрити камеру телефона</button>' + (redo ? '<button class="sec" id="rback">Назад</button>' : '')
          : '<div class="rctl">' + (redo ? '<button class="sec" id="rback">Назад</button>' : '<span></span>') + '<button id="rsnap" aria-label="Зробити фото"></button><button class="sec" id="rflip">Інша камера</button></div><button class="rlink" id="ralt">Вибрати готове фото</button>') + file + '</div>');
      wire(); $('ralt').onclick = () => $('rfile').click(); if (redo) $('rback').onclick = () => { step = ''; paint(); };
      $('rhint').onclick = () => $('rhint').classList.toggle('big');
      if ($('rsnap')) { $('rsnap').onclick = snap; $('rflip').onclick = () => { facing = facing === 'user' ? 'environment' : 'user'; openStream(); }; }
      return show();
    }
    const two = (src, cap) => '<div class="rduo"><figure><img alt="Приклад" src="' + exUrl(m.ex) + '"><figcaption>Приклад</figcaption></figure><figure><img alt="Твоє фото" src="' + src + '"><figcaption>' + cap + '</figcaption></figure></div>';
    if (step === 'check') {
      box('<h1>' + (sending ? 'НАДСИЛАЮ…' : 'НЕ НАДІСЛАНО') + '</h1>' + two(shot, 'Твоє фото') + (sending ? '' : note + '<button id="rsend">Надіслати ще раз</button>' + (open ? '<button class="sec" id="ragain">Зняти ще раз</button>' : '')));
      if (!sending) { $('rsend').onclick = send; if (open) $('ragain').onclick = () => { step = m.mine ? 'cam' : ''; err = ''; paint(); }; } return;
    }
    if (m.mine) {
      box('<h1>' + (m.best ? 'ТВОЄ ФОТО НАЙКРАЩЕ!' : m.wait ? 'ВЕДУЧИЙ ПЕРЕВІРЯЄ' : 'НА ЕКРАНІ!') + '</h1>' + two(shotUrl(m.mine), 'Твоє фото') + '<p class="lead">' + (open ? 'Можна зняти краще: нове фото замінить це.' : 'Дивись на великий екран.') + '</p>' + note + (open ? '<button class="sec" id="rcamgo">Перезняти</button>' : ''));
    } else box('<h1>ЗЙОМКУ ЗАКІНЧЕНО</h1><p class="lead">Дивись на великий екран: ведучий обирає найкраще фото.</p>' + note);
    if ($('rcamgo')) $('rcamgo').onclick = cam;
  }
  return { login, render, stop, joined: joined_ };
})();
