// Кольори генератора чисел: готові набори (id збігаються з PALS у backend/src/games/random-number/game.js) і випадкові.
window.NumberColors = (() => {
  const PALS = [
    { id: 'melon', name: 'Кавун', bg: '#f2545b', c: ['#17603f', '#ffdfd2', '#3a1424', '#ffc940'] },
    { id: 'pool', name: 'Басейн', bg: '#1ba6c6', c: ['#ffe45c', '#d92f63', '#ffffff', '#0b3557'] },
    { id: 'orange', name: 'Апельсин', bg: '#ff8f1f', c: ['#54178a', '#fff0d2', '#b3123f', '#1c3fae'] },
    { id: 'mint', name: 'М’ята', bg: '#a4e3cb', c: ['#e8336d', '#2b3488', '#ff8a1c', '#0e5a52'] },
    { id: 'disco', name: 'Дискотека', bg: '#2d1560', c: ['#ff5aa8', '#ffb52e', '#3dd6be', '#f4ebff'] },
    { id: 'newyear', name: 'Новий рік', bg: '#0d5140', c: ['#e2b23c', '#f0563f', '#f6f1e4', '#8fd4b5'] },
  ];
  // OKLCH: світлість фону й фігур задаємо окремо, тому число видно за будь-якого випадкового відтінку.
  function lch(L, C, h) {
    const conv = c => {
      const a = c * Math.cos(h), b = c * Math.sin(h);
      const l = (L + .3963 * a + .2158 * b) ** 3, m = (L - .1056 * a - .0639 * b) ** 3, s = (L - .0894 * a - 1.2915 * b) ** 3;
      return [4.0767 * l - 3.3077 * m + .231 * s, -1.2685 * l + 2.6098 * m - .3413 * s, -.0042 * l - .7034 * m + 1.7076 * s];
    };
    let rgb = conv(C);
    while (C > 0 && rgb.some(v => v < -.001 || v > 1.001)) rgb = conv(C -= .008);
    return '#' + rgb.map(v => { v = Math.min(1, Math.max(0, v)); v = v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055; return Math.round(v * 255).toString(16).padStart(2, '0'); }).join('');
  }
  function random() {
    const h = Math.random() * 6.283, r = (a, b) => a + Math.random() * (b - a);
    const steps = [[0, 2.1, 4.2, 3.1], [0, 1.2, 3.1, 4.7], [0, 2.6, 3.7, .6]][Math.random() * 3 | 0];
    const dark = Math.random() < .4, Ls = dark ? [.72, .82, .67, .95] : [.35, .97, .43, .3];
    return { bg: lch(dark ? r(.27, .36) : r(.66, .8), r(.11, .2), h), c: Ls.map((l, i) => lch(l, i === (dark ? 3 : 1) ? .03 : r(.13, .22), h + steps[i])) };
  }
  const lum = hex => { const v = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(x => x <= .04 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  return { PALS, random, contrast };
})();
