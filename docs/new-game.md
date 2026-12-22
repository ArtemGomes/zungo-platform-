# Як додати нову гру у FunHost

Усе спільне вже зроблено платформою: вебсокет `/ws/<id>`, кімнати, QR-код, гості без акаунта, перевірка доступу ведучого, одноразове демо на 5 хвилин, таймер демо, перепідключення, статистика запусків. Гра описує лише свої правила.

## 1. Серверна частина
1. Скопіюйте `backend/src/games/_template/` у `backend/src/games/<id>/` і назвіть файл `game.js`. Заповніть методи за коментарями в шаблоні.
2. Додайте модуль у `backend/src/games/registry.js`: `const games = [require("./loud-races/game"), require("./<id>/game")];`
3. Додайте гру в каталог: `backend/src/modules/catalog/games.json` (id, name, category, color, symbol, description). При деплої `db:seed` перенесе її в базу.
4. Тести: `npm test` у `backend/` перевіряє, що модуль має всі потрібні методи і є в каталозі. Для самої логіки допишіть тест за зразком `backend/test/engine.test.js`.

## 2. Сторінки гри (`frontend/public/games/<id>/`)
- `host.html`: екран ведучого (велика сцена). Підключіть `../_shared/qrcode.js` і `../_shared/funhost-game.js`, потім:
  ```js
  const game = FunHost.host({ game: '<id>', title: 'НАЗВА', onState: s => render(s) });
  game.send({ t: 'start' });
  ```
  Потрібні лише елементи `#qr` і `#link` для QR-коду. Екран «увійдіть / відкрийте доступ», таймер демо та статус зв'язку додає скрипт сам.
- `play.html`: телефон гравця. Підключіть `../_shared/funhost-game.js`:
  ```js
  const client = FunHost.player({ game: '<id>', room: roomId, onJoined, onMe, onError });
  client.join(name); client.send({ t: 'tap' });
  ```
- Демо для замовника (сторінка ведучого `/p/…`): гра має запускатися без акаунта. Якщо їй потрібні дані ведучого з бази, додайте в `game.js` метод `prepareDemo(m)`, а в `host.html` готовий приклад для `FunHost.demo` (див. `evening-quiz` і `ceremony`). Для кнопки виходу беріть адресу `FunHost.home`.
- Зразок: `loud-races/host.html` і `play.html`.

## 3. Вітрина
- Обкладинка: файл `frontend/public/games/<id>/cover.svg` і рядок у `covers` у `frontend/src/GameArt.jsx` (без обкладинки показується згенерована картинка з `color` і `symbol`).
- Кроки «Як грати»: додайте в `frontend/src/homeText.js` (`howto`) і підключіть у `Home.jsx` (зараз є окремий текст лише для `loud-races`, для інших гра показує загальні кроки).
- Назва й опис англійською: `gameText.en` у `homeText.js`.
- Телеграм-канал: додайте гру в список `GAMES` у `frontend/src/Channel.jsx` (обкладинка для поста), а сам пост створіть в адмінці, «Телеграм-канал». Кнопка в навігації з'явиться сама. Кнопку «Спробувати гру» під постом додайте там само: вона веде на `/demo/<id>` (демо на 5 хвилин без акаунта).

## 4. Перед релізом
- `npm test` у `backend/`, `npm run lint && npm run build` у `frontend/`.
- Перевірте з живими телефонами, не лише в одному браузері.
- Не зливайте в `main` під час події: перезапуск сервера обриває активні кімнати.

## Правила безпеки
- Не довіряйте нічому, що приходить від гравців: перевіряйте тип і межі (див. `onPlayerMessage` у `loud-races/game.js`).
- Не зберігайте й не передавайте особисті дані гравців; гості лише вводять ім'я.
- Мікрофон, камера та інші дані пристрою не записуються на сервері.
