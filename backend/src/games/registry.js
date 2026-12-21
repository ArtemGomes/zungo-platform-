// Список ігор платформи. Щоб додати гру: створіть модуль і додайте його сюди (див. docs/new-game.md).
const { attachGame } = require("./engine");

const games = [require("./loud-races/game"), require("./evening-quiz/game"), require("./greetings-wall/game"), require("./ceremony/game"), require("./catch-moment/game")];

// Підключає всі ігри до HTTP-сервера. onEvent отримує { game, type, userId, ... } для статистики.
function attachGames(server, opts) {
  const handles = [];
  // Код кімнати унікальний серед усіх ігор, щоб за кодом можна було знайти гру.
  const codeTaken = (code) => handles.some((h) => h.hasRoom(code));
  for (const game of games) handles.push(attachGame(server, { game, codeTaken, ...opts }));
  return {
    close() { handles.forEach((h) => h.close()); },
    // Повертає id гри, у якої зараз відкрита кімната з таким кодом (або null).
    findRoom(code) { const h = handles.find((x) => x.hasRoom(code)); return h ? h.gameId : null; },
  };
}

module.exports = { games, attachGames };
