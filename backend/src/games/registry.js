// Список ігор платформи. Щоб додати гру: створіть модуль і додайте його сюди (див. docs/new-game.md).
const { attachGame } = require("./engine");
const { createHandoff } = require("./handoff");

const games = [require("./loud-races/game"), require("./evening-quiz/game"), require("./greetings-wall/game"), require("./ceremony/game"), require("./catch-moment/game"), require("./photo-tree/game"), require("./who-among-us/game"), require("./yalynkobud/game"), require("./random-number/game")];

// Підключає всі ігри до HTTP-сервера. onEvent отримує { game, type, userId, ... } для статистики.
function attachGames(server, opts) {
  const handles = [];
  // Код кімнати унікальний серед усіх ігор, щоб за кодом можна було знайти гру.
  const codeTaken = (code) => handles.some((h) => h.hasRoom(code));
  // Сторінки ведучого цього акаунта на інших компʼютерах, у будь-якій грі: вести можна лише з одного.
  const elsewhere = (userId, login) => handles.flatMap((h) => h.elsewhere(userId, login));
  // Переїзд кімнат зі старого сервера на новий під час оновлення сайту.
  const prisma = opts.services && opts.services.prisma;
  const handoff = prisma && prisma.gameTransfer ? createHandoff({ prisma, handles, secret: opts.jwtSecret }) : null;
  const awaitRoom = handoff ? handoff.awaitRoom : undefined;
  for (const game of games) handles.push(attachGame(server, { game, codeTaken, elsewhere, awaitRoom, ...opts }));
  return {
    handoff,
    close() { if (handoff) handoff.stop(); handles.forEach((h) => h.close()); },
    // Лічильники по іграх і разом (для моніторингу в адмінці).
    stats() {
      const byGame = {}, total = { rooms: 0, hosts: 0, players: 0, sockets: 0 };
      for (const h of handles) { const x = h.stats(); byGame[h.gameId] = x; total.rooms += x.rooms; total.hosts += x.hosts; total.players += x.players; total.sockets += x.hosts + x.players; }
      return { total, byGame };
    },
    openReports: () => handles.flatMap((h) => h.openReports()),
    sampleReports(s, stepSec) { handles.forEach((h) => h.sampleReports(s, stepSec)); },
    // Повертає id гри, у якої зараз відкрита кімната з таким кодом (або null). Помічники без гостей (noGuests) не рахуємо.
    findRoom(code) { const h = handles.find((x) => x.hasRoom(code) && !games.find((g) => g.id === x.gameId).noGuests); return h ? h.gameId : null; },
    // Усі кімнати акаунта для пульта: спершу ті, де відкрито сторінку ведучого, потім найсвіжіші.
    roomsOf(userId) { return handles.flatMap((h) => h.roomsOf(userId)).sort((a, b) => b.laptop - a.laptop || b.touched - a.touched); },
    dropRemotes(userId) { handles.forEach((h) => h.dropRemotes(userId)); },
    // Пульт модератора з Telegram: handle конкретної гри за її id (undefined, якщо такої немає).
    get(gameId) { return handles.find((h) => h.gameId === gameId); },
  };
}

module.exports = { games, attachGames };
