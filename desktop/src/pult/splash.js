// Заставка: імена, підпис і фон. Однаково малюється у пульті та на проєкторі, розміри в частках ширини екрана.
window.Splash = (function () {
  const THEMES = { night: ['Ніч', '#171626', '#ffffff'], wine: ['Вино', '#4a0f24', '#ffe3d6'], pine: ['Хвоя', '#0f3a2e', '#f4efdc'], milk: ['Молоко', '#f3ece2', '#2d2230'] };
  const css = document.createElement('style');
  css.textContent = `.splash{position:absolute;inset:0;container-type:size;overflow:hidden;background-size:cover;background-position:center}
  .splash div{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:6cqw}
  .splash.photo div{background:rgb(0 0 0/.42)}
  .splash b{font:800 min(13cqw,24cqh)/1 'Fira Sans Extra Condensed',sans-serif;text-wrap:balance;overflow-wrap:anywhere;max-width:100%}
  .splash b.long{font-size:min(9cqw,17cqh)}
  .splash span{font:400 min(3.6cqw,7cqh)/1.3 'Fira Sans',sans-serif;margin-top:3cqh;max-width:90cqw;overflow-wrap:anywhere}`;
  document.head.append(css);
  function draw(el, s) {
    const [, bg, ink] = THEMES[s.theme] || THEMES.night, box = document.createElement('div'), b = document.createElement('b'), t = document.createElement('span');
    el.className = 'splash' + (s.photo ? ' photo' : '');
    el.style.backgroundColor = bg; el.style.color = s.photo ? '#fff' : ink; el.style.backgroundImage = s.photo ? `url("${s.photo}")` : 'none';
    b.textContent = s.title; b.className = s.title.length > 18 ? 'long' : ''; t.textContent = s.text;
    if (s.title) box.append(b); if (s.text) box.append(t); el.replaceChildren(box);
  }
  return { draw, THEMES };
})();
