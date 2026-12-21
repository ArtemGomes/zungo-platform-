/* Стрілочка ▼/▲, що ховає і показує нижнє меню ведучого. Клавіша B. Стан памʼятається в браузері.
   Використання: FunHostBar({ el: '.tools', game: 'quiz' }) */
(function () {
  window.FunHostBar = function (o) {
    const el = typeof o.el === 'string' ? document.querySelector(o.el) : o.el;
    if (!el) return;
    const key = 'fh_bar_' + (o.game || 'game');
    if (!document.getElementById('fh-bar-css')) {
      const st = document.createElement('style'); st.id = 'fh-bar-css';
      st.textContent = '.fh-bar-el{transition:translate .25s,opacity .25s}body.fh-nobar .fh-bar-el{translate:0 160%;opacity:0!important;pointer-events:none}' +
        '#fhBarTog{position:fixed;left:50%;bottom:0;transform:translateX(-50%);z-index:60;width:64px;height:22px;border-radius:12px 12px 0 0;border:1px solid rgba(255,255,255,.2);border-bottom:0;background:rgba(8,10,20,.78);color:#cfd5ea;font:13px/1 sans-serif;cursor:pointer;padding:0;opacity:.5;transition:opacity .2s,bottom .25s}' +
        '#fhBarTog:hover{opacity:1}body.fh-nobar #fhBarTog{opacity:.35}' + (o.css || '');
      document.head.appendChild(st);
    }
    el.classList.add('fh-bar-el');
    const b = document.createElement('button'); b.id = 'fhBarTog'; b.type = 'button'; b.title = 'Сховати / показати меню (B)';
    document.body.appendChild(b);
    const place = () => { if (document.body.classList.contains('fh-nobar')) { b.style.bottom = '0'; return; } const r = el.getBoundingClientRect(); b.style.bottom = (r.height ? Math.max(0, innerHeight - r.top) : 0) + 'px'; };
    addEventListener('resize', place); new MutationObserver(place).observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class', 'hidden'] }); setInterval(place, 1500);
    const set = (hide) => { document.body.classList.toggle('fh-nobar', hide); b.textContent = hide ? '▲' : '▼'; try { localStorage.setItem(key, hide ? '1' : ''); } catch (e) {} place(); if (o.onChange) o.onChange(hide); };
    b.onclick = (e) => { e.stopPropagation(); set(!document.body.classList.contains('fh-nobar')); };
    addEventListener('keydown', (e) => {
      if (/INPUT|SELECT|TEXTAREA/.test((e.target || {}).tagName || '') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'b' || e.key === 'B' || e.key === 'и' || e.key === 'И') b.click();
    });
    let h = false; try { h = !!localStorage.getItem(key); } catch (e) {}
    set(h);
  };
})();
