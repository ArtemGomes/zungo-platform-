// ШАБЛОН НОВОЇ ГРИ. Скопіюйте папку _template у backend/src/games/<id-гри>/, перейменуйте id
// і додайте модуль у backend/src/games/registry.js. Докладно: docs/new-game.md.
// Тут простий приклад «Тапалка»: гравці тапають по телефону, ведучий бачить лічильник.
module.exports = {
  id: "tap-template",   // латиниця, цифри, дефіс; збігається з id у games.json і з папкою frontend/public/games/<id>
  maxPlayers: 100,

  // Початковий стан нової кімнати (зберігається в пам'яті сервера).
  createState: () => ({ taps: 0 }),
  // Додаткові поля нового гравця (id, name, hue, ws, bot додає рушій).
  createPlayer: () => ({ taps: 0 }),
  // Що гравець отримує одразу після входу.
  joinedInfo: () => ({}),

  // Етап гри для звіту адміністратора: "wait" (збираємось), "play" (граємо), "end" (фінал).
  // Якщо гра не має раундів і триває, поки відкрита, цей метод приберіть і додайте id у FREE в test/gameReports.test.js.
  stage: (room) => (room.taps ? "play" : "wait"),

  // Повідомлення з телефона гравця (довіряти нічому не можна: перевіряйте типи й межі).
  onPlayerMessage(room, player, m) {
    if (m.t === "tap") { player.taps++; room.taps++; }
  },
  // Команди ведучого. Є api.kick(pid), api.clearPlayers(), api.emit({ type, userId, ... }).
  onHostMessage(room, m, api) {
    if (m.t === "reset") { room.taps = 0; for (const p of room.players.values()) p.taps = 0; }
    if (m.t === "kick") api.kick(m.pid);
  },
  // Викликається ~30 разів на секунду для кожної кімнати. Поверніть true, щоб пропустити розсилку стану.
  tick() { return false; },

  // Що бачить ведучий (рушій сам додає t: "state") і що бачить кожен гравець (t: "me").
  hostState: (room) => ({ taps: room.taps, players: [...room.players.values()].map((p) => ({ id: p.id, name: p.name, taps: p.taps })) }),
  playerState: (room, player) => ({ mine: player.taps, total: room.taps }),
};
