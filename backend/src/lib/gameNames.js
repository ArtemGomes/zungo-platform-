// Людські назви ігор (для листів, аудиту, Telegram-бота) і список ігор, у яких є
// пульт модератора (гравець зі спеціальним ключем rk — див. engine.js modState/modAction).
const GAME_NAMES = {
  "loud-races": "Гучні перегони",
  "evening-quiz": "Вікторина вечора",
  "greetings-wall": "Стіна вітань",
  ceremony: "Церемонія нагородження",
  "catch-moment": "Лови мить",
  "photo-tree": "Ялинка гостей",
  "who-among-us": "Хто серед нас",
};

const MODERATED_GAMES = ["greetings-wall", "photo-tree"];

module.exports = { GAME_NAMES, MODERATED_GAMES };
