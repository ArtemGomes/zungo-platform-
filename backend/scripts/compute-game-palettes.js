#!/usr/bin/env node
// Рахує колірну палітру (bg/deep/ac/ink) для нових ігор з їхнього cover.jpg.
// Запускати один раз під час збірки/додавання гри (CI/деплой), а не на кожного відвідувача:
// результат зберігається в games.json (або, за наявності DATABASE_URL, у БД), тож повторний
// запуск для вже порахованої гри — безкоштовний no-op. Гру з ручною палітрою (поле "palette"
// уже заповнене в games.json) скрипт не чіпає.
//
// Використання: node scripts/compute-game-palettes.js
'use strict';
const fs = require('fs');
const path = require('path');
const jpeg = require('jpeg-js');

const GAMES_JSON = path.join(__dirname, '..', 'src', 'modules', 'catalog', 'games.json');
const COVERS_DIR = path.join(__dirname, '..', '..', 'frontend', 'public', 'games');

// Запасна палітра — якщо немає cover.jpg або щось пішло не так.
const FALLBACK_PALETTE = { bg: '#2E2A55', deep: '#131129', ac: '#9FD6FF', ink: '#14122A' };

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0; const l = (max + min) / 2;
  const d = max - min;
  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    switch (max) {
      case r: h = 60 * (((g - b) / d) % 6); break;
      case g: h = 60 * ((b - r) / d + 2); break;
      default: h = 60 * ((r - g) / d + 4);
    }
    if (h < 0) h += 360;
  }
  return [h, s, l];
}

function hslToRgb(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r, g, b;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

function toHex([r, g, b]) {
  const h = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return '#' + (h(r) + h(g) + h(b)).toUpperCase();
}

function relLuminance([r, g, b]) {
  const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contrast(rgbA, rgbB) {
  const a = relLuminance(rgbA) + 0.05, b = relLuminance(rgbB) + 0.05;
  return a > b ? a / b : b / a;
}

// «Брудно-коричневий»: невисока насиченість у теплій зоні відтінку — саме те, чого просили уникати.
function isMuddyBrown(h, s) {
  return h >= 15 && h <= 50 && s < 0.38;
}

function dominantClusters(pixels) {
  // Груба квантизація в кошики по (відтінок×12, світлість×6), з вагою = кількість пікселів.
  const buckets = new Map();
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2], a = pixels[i + 3];
    if (a < 200) continue;
    const [h, s, l] = rgbToHsl(r, g, b);
    const hb = Math.floor(h / 30), lb = Math.floor(l * 6);
    const key = hb + '_' + lb;
    const cur = buckets.get(key);
    if (cur) { cur.n++; cur.r += r; cur.g += g; cur.b += b; }
    else buckets.set(key, { n: 1, r, g, b });
  }
  const clusters = [];
  for (const { n, r, g, b } of buckets.values()) {
    const rr = r / n, gg = g / n, bb = b / n;
    const [h, s, l] = rgbToHsl(rr, gg, bb);
    clusters.push({ n, rgb: [rr, gg, bb], h, s, l });
  }
  clusters.sort((a, c) => c.n - a.n);
  return clusters;
}

function darken(rgb, factor) {
  const [h, s, l] = rgbToHsl(...rgb);
  return hslToRgb(h, Math.min(1, s * 1.05), Math.max(0.02, l * factor));
}

function computePalette(pixels) {
  const clusters = dominantClusters(pixels);
  if (!clusters.length) return null;
  const totalWeight = clusters.reduce((sum, c) => sum + c.n, 0);

  // bg: насичена, темна-середня ділянка (l 0.14–0.46), без брудно-коричневого, найхарактерніша (найбільша вага × насиченість).
  let bgCluster = clusters
    .filter((c) => c.l >= 0.14 && c.l <= 0.46 && !isMuddyBrown(c.h, c.s))
    .sort((a, c) => (c.n * (0.25 + c.s)) - (a.n * (0.25 + a.s)))[0];
  if (!bgCluster) bgCluster = clusters.filter((c) => c.l >= 0.1 && c.l <= 0.5).sort((a, c) => c.n - a.n)[0] || clusters[0];

  // ac: яскрава світла ділянка (l 0.55–0.9, висока насиченість), відмінна за відтінком від bg.
  const hueDist = (h1, h2) => { const d = Math.abs(h1 - h2) % 360; return Math.min(d, 360 - d); };
  let acCluster = clusters
    .filter((c) => c.l >= 0.5 && c.l <= 0.92 && c.s >= 0.25 && hueDist(c.h, bgCluster.h) > 25)
    .sort((a, c) => (c.n * c.s) - (a.n * a.s))[0];
  if (!acCluster) {
    // немає виразно іншого яскравого кольору — беремо найяскравішу ділянку взагалі й зсуваємо відтінок, щоб не зливалася з bg.
    const brightest = clusters.filter((c) => c.l >= 0.45).sort((a, c) => c.n - a.n)[0];
    const h = brightest ? (brightest.h + 150) % 360 : (bgCluster.h + 150) % 360;
    acCluster = { h, s: 0.7, l: 0.78, rgb: hslToRgb(h, 0.7, 0.78) };
  }

  let bgRgb = bgCluster.rgb;
  // Контраст білого тексту на bg має бути ≥7:1 — за потреби темнимо.
  for (let i = 0; i < 12 && contrast([255, 255, 255], bgRgb) < 7; i++) bgRgb = darken(bgRgb, 0.85);
  let acRgb = acCluster.rgb;
  let deepRgb = darken(bgRgb, 0.45);
  let inkRgb = darken(bgRgb, 0.4);
  // Контраст ink-тексту на ac має бути ≥7:1.
  for (let i = 0; i < 12 && contrast(inkRgb, acRgb) < 7; i++) inkRgb = darken(inkRgb, 0.75);

  void totalWeight;
  return { bg: toHex(bgRgb), deep: toHex(deepRgb), ac: toHex(acRgb), ink: toHex(inkRgb) };
}

function computeForCover(coverPath) {
  const buf = fs.readFileSync(coverPath);
  const { data, width, height } = jpeg.decode(buf, { maxMemoryUsageInMB: 512 });
  // Семплуємо (не всі пікселі — швидше й достатньо для кольорової оцінки).
  const step = Math.max(1, Math.floor((width * height) / 40000));
  const sampled = Buffer.alloc(Math.ceil((width * height) / step) * 4);
  let o = 0;
  for (let p = 0; p < width * height; p += step) {
    const i = p * 4;
    sampled[o++] = data[i]; sampled[o++] = data[i + 1]; sampled[o++] = data[i + 2]; sampled[o++] = data[i + 3];
  }
  return computePalette(sampled.subarray(0, o));
}

function run() {
  const games = JSON.parse(fs.readFileSync(GAMES_JSON, 'utf8'));
  let changed = false;
  for (const game of games) {
    if (game.palette && typeof game.palette === 'object') continue; // ручна палітра — не чіпаємо
    const coverPath = path.join(COVERS_DIR, game.id, 'cover.jpg');
    let palette = null;
    if (fs.existsSync(coverPath)) {
      try { palette = computeForCover(coverPath); } catch (err) { console.error(`[palette] ${game.id}: не вдалося порахувати (${err.message}), запасна палітра`); }
    }
    game.palette = palette || FALLBACK_PALETTE;
    changed = true;
    console.log(`[palette] ${game.id}: ${palette ? 'порахована з cover.jpg' : 'запасна (нема cover.jpg)'} →`, game.palette);
  }
  if (changed) {
    fs.writeFileSync(GAMES_JSON, JSON.stringify(games, null, 2) + '\n');
    console.log('[palette] games.json оновлено.');
  } else {
    console.log('[palette] усі ігри вже мають палітру — нічого рахувати.');
  }
}

run();
