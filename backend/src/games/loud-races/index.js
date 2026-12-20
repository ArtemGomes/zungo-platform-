// «Гучні перегони»: підключення гри до спільного рушія.
const { attachGame } = require("../engine");
const game = require("./game");

const WS_PATH = `/ws/${game.id}`;

function attachLoudRaces(server, opts) {
  return attachGame(server, { game, ...opts });
}

module.exports = { attachLoudRaces, WS_PATH };
