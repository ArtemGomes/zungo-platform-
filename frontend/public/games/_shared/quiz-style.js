// Спільне оформлення «Вікторини вечора»: тема + власні кольори/шрифт і аватарки.
// Ті самі правила є в frontend/src/quizStyle.js (для живого прикладу в редакторі): змінюючи тут, змініть і там.
(function () {
  var FONTS = {
    modern: { display: '"Unbounded","Arial Black",Impact,sans-serif', body: '"Onest",system-ui,Arial,sans-serif' },
    classic: { display: '"Playfair Display",Georgia,serif', body: '"Onest",system-ui,Arial,sans-serif' },
    fun: { display: '"Fredoka","Arial Rounded MT Bold",sans-serif', body: '"Fredoka","Arial Rounded MT Bold",sans-serif' },
  };
  var AVATARS = ['🦊', '🐼', '🐸', '🦁', '🐯', '🐵', '🐙', '🦄', '🐧', '🐶', '🐱', '🐰', '🐨', '🦉', '🐢', '🐝', '🦖', '🐳', '🦋', '🐞', '🦩', '🐷', '🦔', '🤖'];
  function lum(hex) {
    var n = parseInt(hex.slice(1), 16), c = [n >> 16 & 255, n >> 8 & 255, n & 255].map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  var HEX = /^#[0-9a-fA-F]{6}$/;
  function apply(root, theme, style) {
    style = style || {};
    root.dataset.theme = theme || 'club';
    var vars = ['--bg', '--text', '--card', '--line', '--muted', '--accent', '--accent-text', '--glow', '--display', '--body'];
    vars.forEach(function (v) { root.style.removeProperty(v); });
    var f = FONTS[style.font]; if (f) { root.style.setProperty('--display', f.display); root.style.setProperty('--body', f.body); }
    if (HEX.test(style.bg || '')) {
      var dark = lum(style.bg) < 0.4;
      root.style.setProperty('--bg', style.bg);
      root.style.setProperty('--text', dark ? '#f4efff' : '#2b2118');
      root.style.setProperty('--card', 'color-mix(in srgb,var(--text) 9%,var(--bg))');
      root.style.setProperty('--line', 'color-mix(in srgb,var(--text) 20%,var(--bg))');
      root.style.setProperty('--muted', 'color-mix(in srgb,var(--text) 62%,var(--bg))');
    }
    if (HEX.test(style.accent || '')) {
      root.style.setProperty('--accent', style.accent);
      root.style.setProperty('--accent-text', lum(style.accent) > 0.45 ? '#1a1a1a' : '#ffffff');
      root.style.setProperty('--glow', '0 0 40px ' + style.accent + '55');
    }
  }
  // Аватарка: кружечок із кольором і смайликом. av = { e: номер смайлика, c: відтінок 0–359 }.
  function avatar(av, cls) {
    var d = document.createElement('span'); d.className = 'av' + (cls ? ' ' + cls : '');
    av = av || { e: 0, c: 0 };
    d.style.background = 'hsl(' + av.c + ' 70% 45%)'; d.textContent = AVATARS[av.e] || AVATARS[0];
    return d;
  }
  window.QuizStyle = { apply: apply, avatar: avatar, AVATARS: AVATARS };
})();
