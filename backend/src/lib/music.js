// Пошук пісень для сторінки гостя. Каталог легко замінити: провайдер — це функція (запит) => [{ id, title, artist, cover }].
// Spotify не підходить: без окремого дозволу його API обмежений п'ятьма користувачами.
const TTL_MS = 6 * 60 * 60 * 1000;
const MAX_QUERIES = 2000, MAX_TRACKS = 8000, LIMIT = 8;
const COVER = /^https:\/\/([a-z0-9-]+\.)*(dzcdn\.net|mzstatic\.com)\//;

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(4000), headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
const clip = (s, n) => String(s || "").trim().slice(0, n);
const track = (id, title, artist, cover) => ({ id, title: clip(title, 120), artist: clip(artist, 120), cover: COVER.test(cover || "") ? cover : "" });

async function deezer(q) {
  const d = await getJson(`https://api.deezer.com/search?limit=${LIMIT}&q=${encodeURIComponent(q)}`);
  if (d.error) throw new Error(d.error.message || "deezer"); // перевищений ліміт теж приходить із кодом 200
  return (d.data || []).map((t) => track(`d${t.id}`, t.title_short || t.title, t.artist?.name, t.album?.cover_medium));
}
async function itunes(q) {
  const d = await getJson(`https://itunes.apple.com/search?entity=song&country=UA&limit=${LIMIT}&term=${encodeURIComponent(q)}`);
  return (d.results || []).map((t) => track(`i${t.trackId}`, t.trackName, t.artistName, String(t.artworkUrl100 || "").replace("100x100", "250x250")));
}

const norm = (s) => String(s || "").toLowerCase().normalize("NFC").replace(/[’'`ʼ"«»!.,?()&-]/g, " ").replace(/\s+/g, " ").trim();
const trackKey = (t) => `${norm(t.title)}|${norm(t.artist)}`;

function createMusic({ providers = [deezer, itunes], perWindow = 40, windowMs = 5000 } = {}) {
  const queries = new Map(), tracks = new Map(), pending = new Map();
  let hits = [];
  const put = (map, k, v, max) => { map.delete(k); map.set(k, v); if (map.size > max) map.delete(map.keys().next().value); };

  async function load(key) {
    const now = Date.now();
    hits = hits.filter((t) => t > now - windowMs);
    // Ліміт каталогу (близько 50 запитів за 5 секунд) — спільний для всього сервера.
    const list = hits.length < perWindow ? providers : providers.slice(1);
    for (const p of list) {
      try {
        if (p === providers[0]) hits.push(now);
        const seen = new Set();
        const found = (await p(key)).filter((t) => t.title && t.artist && !seen.has(trackKey(t)) && seen.add(trackKey(t)));
        for (const t of found) put(tracks, t.id, t, MAX_TRACKS);
        put(queries, key, { at: now, tracks: found }, MAX_QUERIES);
        return found;
      } catch (e) { console.error("Пошук музики:", e.message); }
    }
    return null;
  }
  return {
    // Масив пісень або null, якщо каталоги недоступні (тоді гість вписує пісню сам).
    async search(q) {
      const key = norm(q);
      if (key.length < 2) return [];
      const c = queries.get(key);
      if (c && c.at > Date.now() - TTL_MS) return c.tracks;
      if (!pending.has(key)) pending.set(key, load(key).finally(() => pending.delete(key)));
      return pending.get(key);
    },
    get: (id) => tracks.get(String(id)) || null,
  };
}

module.exports = { createMusic, norm, trackKey };
