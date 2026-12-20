// Список ігор платформи. Щоб додати гру: створіть модуль і додайте його сюди (див. docs/new-game.md).
const { attachGame } = require("./engine");

const games = [require("./loud-races/game"), require("./evening-quiz/game")];

// Підключає всі ігри до HTTP-сервера. onEvent отримує { game, type, userId, ... } для статистики.
function attachGames(server, opts) {
  const handles = games.map((game) => attachGame(server, { game, ...opts }));
  return { close() { handles.forEach((h) => h.close()); } };
}

module.exports = { games, attachGames };
