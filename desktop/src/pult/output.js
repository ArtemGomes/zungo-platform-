// Вікно на проєкторі. Показує те, що просить пульт, і плавно переходить між сценами. Кнопок тут немає.
const $ = (id) => document.getElementById(id);
const games = new Map(); // сцена → { view, url, ready }
let top_ = 1, live = null, asked = null, mute = false, djOn = false, words = null;
const splashes = new Map(); // заставка → її шар: дві заставки можуть плавно змінювати одна одну
const isSplash = (id) => /^splash/.test(id || '');

function makeView(scene, url) {
  const view = document.createElement('webview'), g = { view, url, ready: null };
  view.className = 'layer'; view.setAttribute('src', 'about:blank');
  g.ready = new Promise((done) => {
    let placed = false;
    view.addEventListener('dom-ready', () => {
      view.setAudioMuted(mute || live !== scene);
      if (!placed) { placed = true; app.send('web', { id: view.getWebContentsId(), url, scene, role: 'show' }); }
    });
    view.addEventListener('did-finish-load', () => { if (view.getURL() !== 'about:blank') setTimeout(done, 350); }); // мить, щоб прийшов стан гри
  });
  document.body.append(view); games.set(scene, g);
  return g;
}

// Картинка екрана діджея з пульта. main.js викликає цю функцію як «дію користувача».
async function mirrorDj() {
  const v = $('dj');
  try {
    const s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 60, width: 1920, height: 1080 }, audio: false });
    s.getVideoTracks()[0].onended = () => { djOn = false; if (live === 'dj') askDj(); };
    v.srcObject = s; await v.play(); djOn = true;
  } catch { djOn = false; setTimeout(() => { if (asked === 'dj') askDj(); }, 1500); }
}
window.mirrorDj = mirrorDj;
const askDj = () => app.send('dj:mirror');
const waitFor = async (test, ms) => { for (const end = Date.now() + ms; !test() && Date.now() < end;) await new Promise((r) => setTimeout(r, 50)); };
const stopDj = () => { const v = $('dj'); if (v.srcObject) v.srcObject.getTracks().forEach((t) => t.stop()); v.srcObject = null; djOn = false; };
// Заставка на екрані: перша картинка з'являється одразу, далі заміни плавні.
const drawSplash = (id, ms) => {
  if (!splashes.has(id)) { const l = document.createElement('div'); l.className = 'layer'; l.id = id; l.append(document.createElement('div')); document.body.append(l); splashes.set(id, l); }
  return words ? Splash.draw(splashes.get(id).firstElementChild, words, { ms, play: true, loud: !mute }) : null;
};
const layerOf = (scene) => (isSplash(scene) ? splashes.get(scene) : scene === 'dj' ? $('dj') : scene && games.get(scene)?.view);

async function go(scene, ms) {
  asked = scene;
  if (scene === 'dj' && !djOn) { askDj(); await waitFor(() => djOn, 4000); }
  else if (isSplash(scene)) await Promise.race([drawSplash(scene, 0), new Promise((r) => setTimeout(r, 4000))]);
  else if (games.has(scene)) await Promise.race([games.get(scene).ready, new Promise((r) => setTimeout(r, 5000))]);
  if (asked !== scene) return; // тим часом вивели іншу сцену
  const layer = layerOf(scene), old = live;
  if (!layer) return;
  live = scene;
  layer.style.transitionDuration = '0ms'; layer.classList.remove('on'); layer.style.zIndex = ++top_;
  void layer.offsetWidth;
  layer.style.transitionDuration = ms + 'ms'; layer.classList.add('on');
  sound();
  app.send('shown', scene);
  setTimeout(() => {
    if (live !== scene) return;
    for (const el of document.querySelectorAll('.layer.on')) if (el !== layer && el.id !== 'black') { el.style.transitionDuration = '0ms'; el.classList.remove('on'); }
    for (const [id, l] of splashes) if (id !== scene && id !== asked) Splash.clear(l.firstElementChild);
    if (old === 'dj' && scene !== 'dj' && asked !== 'dj') stopDj();
  }, ms + 60);
}
function sound() { for (const [scene, g] of games) try { g.view.setAudioMuted(mute || scene !== live); } catch { /* сторінка ще відкривається */ } }

app.on('show', (s) => {
  if (!s) return;
  mute = Boolean(s.mute);
  if (s.splash) words = s.splash;
  if (isSplash(s.live) && asked === s.live) drawSplash(s.live, live === s.live ? s.ms || 0 : 0);
  const want = new Map((s.want || []).map((w) => [w.id, w.url]));
  for (const [scene, g] of games) if (want.get(scene) !== g.url && !(scene === live && s.live !== scene)) { g.view.remove(); games.delete(scene); if (scene === live) live = null; }
  for (const [scene, url] of want) if (!games.has(scene)) makeView(scene, url);
  const black = $('black'); black.style.transitionDuration = (s.ms || 0) + 'ms'; black.classList.toggle('on', Boolean(s.black));
  if (s.live && s.live !== live && s.live !== asked || (s.live && !live)) go(s.live, s.ms || 0);
  sound();
});
app.send('hello');
