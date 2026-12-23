// Приклад анкети без акаунта (/a/pryklad). У кожного відвідувача своя копія: сервер нічого не зберігає,
// а стан ходить між ним і браузером підписаним рядком, тож правила ті самі, що й у справжній анкеті.
const jwt = require("jsonwebtoken");
const F = require("./djForm");

const CODE = "pryklad", MAX_STATE = 20000;
const DAY = 24 * 60 * 60 * 1000;

function seed(now = Date.now()) {
  let d = new Date(now + 60 * DAY); while (d.getUTCDay() !== 6) d = new Date(+d + DAY);
  const s = (id, title, artist) => ({ id, title, artist });
  let f = { type: "wedding", names: "Олена й Тарас", date: d.toISOString().slice(0, 10), version: 0, changes: [], notifyAt: null, data: { ...F.emptyData(),
    place: "Ресторан «Сад», Київ", style: "Українські хіти 2000-х, диско, трохи джазу на початку.", text: "Багато гостей старшого віку, перша година спокійніша.",
    want: [s("a1", "Обійми", "Океан Ельзи"), s("a2", "Dancing Queen", "ABBA"), s("a3", "Uptown Funk", "Mark Ronson, Bruno Mars")],
    stop: [s("b1", "Macarena", "Los Del Rio")],
    mom: { groom: { song: s("c1", "Viva la Vida", "Coldplay") }, bride: { song: s("c2", "A Thousand Years", "Christina Perri"), note: "Почати з приспіву", at: ["cer"] }, cake: { song: { ...s("c3", "Наша нарізка", ""), file: { ext: "mp3", size: 6710886 } } } } } };
  // Кілька свіжих змін, щоб одразу було видно, як вони виглядають у діджея.
  const act = (op, file) => { const r = F.apply(f, op, { file, now }); f = { ...f, ...r.data }; };
  act({ op: "song", mom: "first", song: {} }, { title: "Perfect", artist: "Ed Sheeran" });
  act({ op: "off", mom: "fire", off: true });
  return f;
}
const pack = ({ type, names, date, data, changes, version }, secret) => jwt.sign({ typ: "dj-sample", f: { type, names, date, data, changes, version } }, secret, { expiresIn: "1d" });
function unpack(token, secret) {
  try { const t = jwt.verify(String(token), secret); if (t.typ === "dj-sample") return { ...t.f, notifyAt: null }; } catch { /* застарілий або чужий стан — починаємо спочатку */ }
  return seed();
}

module.exports = { CODE, MAX_STATE, seed, pack, unpack };
