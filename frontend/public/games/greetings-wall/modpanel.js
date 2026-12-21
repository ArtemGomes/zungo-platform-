// Панель модерації «Стіни вітань»: використовується і на екрані ведучого, і на пульті (телефон діджея).
//   var panel = ModPanel.mount(container, send); panel.update(state)
// state: { pending:[], shown:[], recent:[], settings:{moderation} }. Увесь текст гостей вставляється лише через textContent.
(function () {
  function h(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function btn(cls, text, fn) {
    var b = h('button', 'mp-b ' + cls, text);
    b.type = 'button'; b.onclick = fn;
    return b;
  }

  function mount(root, send) {
    var editing = null;            // { id, text }
    var last = '';
    var state = { room: '', pending: [], shown: [], queued: [], recent: [], settings: { moderation: true } };
    root.classList.add('mp');

    function avatar(m) {
      var a = h('span', 'mp-av');
      if (m.photo && state.room) {
        var im = document.createElement('img'); im.alt = ''; im.src = '/api/wall-photo/' + state.room + '/' + m.photo;
        im.onerror = function () { a.textContent = m.emoji || '🙂'; im.remove(); };
        a.append(im);
      } else a.textContent = m.emoji || '🙂';
      return a;
    }
    function card(m, kind) {
      var c = h('div', 'mp-card ' + kind);
      var who = h('div', 'mp-who'); who.append(avatar(m), h('span', null, m.name));
      var isEdit = editing && editing.id === m.id && kind === 'pending';
      if (isEdit) {
        var ta = h('textarea', 'mp-edit');
        ta.value = editing.text; ta.maxLength = 100; ta.rows = 3;
        ta.oninput = function () { editing.text = ta.value; };
        c.append(who, ta);
        c.append(h('div', 'mp-row', null));
        var row = c.lastChild;
        row.append(
          btn('ok', '✓ Показати', function () { var t = editing.text; editing = null; send({ t: 'approve', id: m.id, text: t }); }),
          btn('', 'Скасувати', function () { editing = null; draw(true); })
        );
        return c;
      }
      c.append(who, h('div', 'mp-text', m.text));
      var r = h('div', 'mp-row');
      if (kind === 'pending') {
        r.append(
          btn('ok', '✓ Показати', function () { send({ t: 'approve', id: m.id }); }),
          btn('', '✎', function () { editing = { id: m.id, text: m.text }; draw(true); }),
          btn('no', '✕', function () { send({ t: 'reject', id: m.id }); })
        );
      } else if (kind === 'queued') {
        r.append(h('span', 'mp-tag', 'чекає в черзі на екран'), btn('no', 'Прибрати', function () { send({ t: 'remove', id: m.id }); }));
      } else if (kind === 'shown') {
        r.append(btn('no', 'Прибрати з екрана', function () { send({ t: 'remove', id: m.id }); }));
      } else {
        var tag = { rejected: 'відхилено', removed: 'прибрано', done: 'було на екрані' }[m.status] || '';
        r.append(h('span', 'mp-tag', tag));
        if (m.status !== 'rejected') r.append(btn('', 'Показати ще раз', function () { send({ t: 'again', id: m.id }); }));
      }
      c.append(r);
      return c;
    }

    function section(title, count, cls) {
      var s = h('section', 'mp-sec ' + (cls || ''));
      var hd = h('h3', null, title);
      if (count != null) { var n = h('span', 'mp-n', String(count)); hd.append(n); }
      s.append(hd);
      return s;
    }

    function draw(force) {
      var sig = JSON.stringify([state.pending, state.shown.map(function (x) { return x.id; }), state.queued.map(function (x) { return x.id; }), state.recent.map(function (x) { return x.id + x.status; }), state.settings.moderation]);
      if (!force && sig === last && !editing) return;
      if (!force && editing && sig === last) return;
      last = sig;
      var keep = editing && document.activeElement && document.activeElement.className === 'mp-edit';
      var pos = keep ? document.activeElement.selectionStart : 0;
      root.textContent = '';

      var top = h('label', 'mp-switch');
      var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = state.settings.moderation !== false;
      cb.onchange = function () { send({ t: 'settings', settings: { moderation: cb.checked } }); };
      top.append(cb, h('span', null, 'Спершу перевіряти привітання'));
      root.append(top);

      var p = section('Очікують перевірки', state.pending.length, 'pend');
      if (!state.pending.length) p.append(h('p', 'mp-empty', state.settings.moderation === false ? 'Перевірку вимкнено: привітання одразу йдуть на екран.' : 'Нових привітань немає.'));
      state.pending.forEach(function (m) { p.append(card(m, 'pending')); });
      root.append(p);

      if (state.queued.length) {
        var qs = section('У черзі на екран', state.queued.length);
        state.queued.forEach(function (m) { qs.append(card(m, 'queued')); });
        root.append(qs);
      }
      var s = section('Зараз на екрані', state.shown.length);
      if (!state.shown.length) s.append(h('p', 'mp-empty', 'Екран порожній.'));
      state.shown.forEach(function (m) { s.append(card(m, 'shown')); });
      if (state.shown.length > 1) s.append(btn('no wide', 'Прибрати все з екрана', function () { send({ t: 'clearscreen' }); }));
      root.append(s);

      if (state.recent.length) {
        var rcs = section('Історія', null);
        state.recent.forEach(function (m) { rcs.append(card(m, 'recent')); });
        root.append(rcs);
      }
      if (keep) { var ta = root.querySelector('.mp-edit'); if (ta) { ta.focus(); try { ta.setSelectionRange(pos, pos); } catch (e) { /* ignore */ } } }
    }

    return {
      update: function (s) {
        state = { room: s.room || '', pending: s.pending || [], shown: s.shown || [], queued: s.queued || [], recent: s.recent || [], settings: s.settings || { moderation: true } };
        draw(false);
      },
    };
  }

  window.ModPanel = { mount: mount };
})();
