// Ціни в гривнях. Якщо міняєте, оновіть також priceUah у backend/src/lib/access.js (PLANS).
export const T = {
  uk: {
    nav: { play: 'Грати', create: 'Створити', join: 'Приєднатися', games: 'Ігри', how: 'Як це працює', prices: 'Ціни', faq: 'Питання', quizzes: 'Вікторини', admin: 'Адмін', cabinet: 'Кабінет', logout: 'Вийти', login: 'Увійти', catalog: 'Повний каталог' },
    hello: (name) => `Привіт, ${name}!`,
    guestTitle: 'Ігри для твоїх подій.',
    lead: 'Обирай гру, отримуй доступ і запускай її для гостей — просто з телефонів.',
    status: {
      label: 'Ваш доступ',
      guest: ['Увійдіть, щоб почати', 'Створіть акаунт — і можна безкоштовно спробувати гру 5 хвилин.'],
      none: ['Доступу поки немає', 'Спробуйте безкоштовне демо на 5 хвилин або відкрийте повний доступ.'],
      noneUsed: ['Демо вже використано', 'Щоб запускати ігри для своїх гостей, відкрийте доступ.'],
      active: (d) => ['Доступ активний', `Діє до ${d}`],
      pending: (n) => ['Є денний доступ', `Денних доступів: ${n}. 24 години почнуться в момент першого запуску гри.`],
      demoRunning: (d) => ['Іде демо', `Демо діє до ${d}.`],
      verify: ['Підтвердьте пошту', 'Запускати ігри можна після підтвердження пошти — лист уже в скриньці.'],
    },
    btn: { login: 'Увійти або зареєструватися', tariffs: 'Відкрити доступ', demo: 'Спробувати демо 5 хв', cabinet: 'Мій кабінет', play: 'Запустити гру' },
    games: { eyebrow: 'Колекція', title: 'Ігри', popular: 'Популярні у ведучих', all: 'Усі ігри', how: 'Як грати', demo: 'Демо 5 хв', launch: 'Запустити', access: 'Відкрити доступ', login: 'Увійти', loading: 'Завантажуємо каталог…', error: 'Не вдалося завантажити каталог', retry: 'Спробувати ще раз', search: 'Пошук гри', none: 'Ігор за цим запитом не знайдено.', demoHint: 'Безкоштовне демо — один раз, 5 хвилин.', close: 'Закрити' },
    howto: { loud: ['Ведучий запускає гру на великому екрані — з’являється QR-код.', 'Гості сканують QR-код, відкривають гру в телефоні й вводять ім’я. Акаунт гостям не потрібен.', 'Гравці кричать у мікрофон телефона — чим голосніше, тим швидше їде їхній гонщик.', 'Хто першим фінішує, той переможець. Звук ніде не записується.'], quiz: ['Заздалегідь складіть вікторину про своє свято: запитання, чотири варіанти, правильна відповідь.', 'На події запустіть гру: на великому екрані з’явиться QR-код.', 'Гості сканують QR-код, відкривають гру в телефоні й вводять ім’я.', 'Питання на екрані, гості обирають відповідь. Швидка й правильна відповідь дає більше очок.', 'Наприкінці — п’єдестал переможців.'], wall: ['Оберіть оформлення й запустіть стіну на великому екрані — з’явиться QR-код.', 'Гості сканують код, вписують ім’я та привітання й надсилають.', 'Ви (або діджей з телефона-пульта) схвалюєте привітання, за потреби виправляєте текст.', 'Схвалені привітання з’являються на екрані й за кілька секунд зникають. Будь-яке можна прибрати.'], moment: ['Ведучий запускає гру на великому екрані — з’являється QR-код. Підготуйте плейлист: у піснях звучать слова-підказки.', 'Гості скануюють код, вводять ім’я й дозволяють камеру. Акаунт і додатки гостям не потрібні.', 'Ведучий вмикає пісню. Щойно звучить слово-підказка (наприклад, «вино»), він натискає «Знімаємо!» — і в гостей відкривається камера на кілька секунд.', 'Селфі на тему слова летять на великий екран по порядку. Ведучий відмічає тих, хто не встиг або зняв не те, — вони вибувають.', 'Наприкінці — переможець, галерея фото вечора й приз глядацьких симпатій. Фото живуть лише в пам’яті сервера й зникають за добу.'], tree: ['Оберіть тему й запустіть гру на великому екрані — з’явиться ялинка й QR-код.', 'Гості скануюють код, вводять ім’я й дозволяють камеру. Акаунт і додатки гостям не потрібні.', 'Гість робить селфі, і фото стає круглою прикрасою. За потреби ви перевіряєте фото перед показом.', 'Схвалені прикраси зависають на ялинці одна за одною. Тему можна міняти просто під час гри.', 'Наприкінці збережіть ялинку картинкою на згадку. Фото живуть лише в пам’яті сервера й зникають за добу.'], ceremony: ['Заздалегідь створіть церемонію: номінації, фото номінантів і переможці, відмічені кубком.', 'Оберіть оформлення: «Премія», «Новорічна» або свою палітру.', 'На святі запустіть церемонію на великому екрані й перемикайте кроки Пробілом.', 'Номінанти виходять по одному, барабанний дріб — і переможець із кубком і конфетті.'], generic: ['Ведучий запускає гру на екрані.', 'Гості приєднуються з телефонів.', 'Грайте та святкуйте!'] },
    tariffs: { eyebrow: 'Тарифи', title: 'Оберіть формат доступу', intro: 'Для однієї події або для постійної роботи.', plans: [
      { name: 'День', price: '249 ₴', text: '24 години доступу з моменту першого запуску гри. Підходить для одного свята.' },
      { name: 'Місяць', price: '749 ₴', text: 'Необмежені запуски ігор протягом місяця. Для ведучих, які проводять події регулярно.' },
      { name: 'Рік', price: '4 990 ₴', text: 'Усі ігри протягом року. Найвигідніше, якщо ви працюєте з подіями постійно.' },
    ], how: 'Як отримати доступ', steps: ['Зареєструйтеся та підтвердьте пошту.', 'Напишіть нам на пошту або в Telegram, вкажіть пошту акаунта й обраний тариф.', 'Ми надішлемо реквізити для оплати та після оплати відкриємо доступ.'], note: 'Повернення коштів і право відмови описані в', terms: '«Умовах»', subject: 'Доступ до FunHost' },
    faq: { eyebrow: 'Відповіді', title: 'Часті питання', items: [
      ['Що потрібно гостям, щоб зіграти?', 'Тільки телефон з браузером. Нічого встановлювати й реєструватися не треба — гості сканують QR-код і вводять ім’я.'],
      ['Що потрібно ведучому?', 'Акаунт FunHost із підтвердженою поштою, активний доступ і екран (ноутбук, телевізор чи проєктор) з інтернетом.'],
      ['Чи записується звук з мікрофонів?', 'Ні. Гра на телефоні лише вимірює гучність і передає одне число. Аудіо ніде не записується й не передається.'],
      ['Скільки гравців можна залучити?', 'Ми перевіряли кімнати до 200 гравців. Для великих подій краще завчасно провести тестовий запуск.'],
      ['Чи можна спробувати безкоштовно? Як працює демо?', 'Так. Після реєстрації можна один раз безкоштовно запустити гру на 5 хвилин, щоб побачити, як усе виглядає на екрані та в телефонах. Кнопка «Спробувати демо 5 хв» є на головній сторінці та в каталозі ігор.'],
      ['Як працює тариф на 1 день?', 'Доступ на 1 день починається не в момент оплати, а з першого запуску гри, і діє 24 години. Поки ви не запустили гру, день не витрачається й чекає на вашому акаунті.'],
      ['Як оплатити доступ?', 'Напишіть нам на пошту або в Telegram — надішлемо реквізити. Після оплати відкриємо доступ вручну, зазвичай це швидко.'],
      ['Чи можна повернути кошти?', 'Так, у випадках, описаних в Умовах (розділ про відмову й повернення). Якщо день доступу ще не запускали — повернемо повну суму.'],
    ] },
    foot: { support: 'Підтримка', terms: 'Умови', privacy: 'Конфіденційність' },
  },
  en: {
    nav: { play: 'Play', create: 'Create', join: 'Join', games: 'Games', how: 'How it works', prices: 'Pricing', faq: 'FAQ', quizzes: 'Quizzes', admin: 'Admin', cabinet: 'Account', logout: 'Log out', login: 'Log in', catalog: 'Full catalog' },
    hello: (name) => `Hello, ${name}!`,
    guestTitle: 'Games for your events.',
    lead: 'Pick a game, get access and run it for your guests — right from their phones.',
    status: {
      label: 'Your access',
      guest: ['Log in to get started', 'Create an account and try a game free for 5 minutes.'],
      none: ['No access yet', 'Try the free 5-minute demo or open full access.'],
      noneUsed: ['Demo already used', 'To run games for your guests, open access.'],
      active: (d) => ['Access is active', `Valid until ${d}`],
      pending: (n) => ['Day pass available', `Day passes: ${n}. The 24 hours start when you first launch a game.`],
      demoRunning: (d) => ['Demo is running', `The demo is valid until ${d}.`],
      verify: ['Confirm your e-mail', 'You can launch games after confirming your e-mail — the message is already in your inbox.'],
    },
    btn: { login: 'Log in or sign up', tariffs: 'Open access', demo: 'Try 5-min demo', cabinet: 'My account', play: 'Launch a game' },
    games: { eyebrow: 'Collection', title: 'Games', popular: 'Popular with hosts', all: 'All games', how: 'How to play', demo: 'Demo 5 min', launch: 'Launch', access: 'Open access', login: 'Log in', loading: 'Loading the catalog…', error: 'Could not load the catalog', retry: 'Try again', search: 'Search games', none: 'No games match your search.', demoHint: 'Free demo — once, 5 minutes.', close: 'Close' },
    howto: { loud: ['The host starts the game on a big screen — a QR code appears.', 'Guests scan the QR code, open the game on their phones and enter a name. No account needed.', 'Players shout into the phone microphone — the louder, the faster their racer goes.', 'The first to finish wins. Sound is never recorded.'], quiz: ['Prepare a quiz about your event in advance: questions, four options, the correct answer.', 'At the event start the game: a QR code appears on the big screen.', 'Guests scan the QR code, open the game on their phones and enter a name.', 'The question is on screen, guests pick an answer. A fast, correct answer scores more.', 'At the end there is a winners podium.'], wall: ['Pick a look and start the wall on the big screen — a QR code appears.', 'Guests scan the code, enter a name and a greeting and send it.', 'You (or a DJ with a phone remote) approve greetings and can fix the text.', 'Approved greetings appear on screen and fade after a few seconds. Any of them can be removed.'], moment: ['The host starts the game on the big screen — a QR code appears. Prepare a playlist where songs contain the cue words.', 'Guests scan the code, enter a name and allow the camera. No account or app needed.', 'The host plays a song. When a cue word is heard (say, “wine”), they press “Shoot!” — guests’ cameras open for a few seconds.', 'Selfies matching the word fly onto the big screen in order. The host marks anyone who was too slow or shot the wrong thing — they are out.', 'At the end: the winner, a gallery of the evening’s photos and an audience favourite prize. Photos live only in server memory and vanish within a day.'], tree: ['Pick a theme and start the game on the big screen — a tree and a QR code appear.', 'Guests scan the code, enter a name and allow the camera. No account or app needed.', 'A guest takes a selfie and it becomes a round ornament. You can review photos before they show.', 'Approved ornaments hang on the tree one by one. You can switch the theme during the game.', 'At the end, save the tree as a picture. Photos live only in server memory and vanish within a day.'], ceremony: ['Prepare the ceremony in advance: nominations, nominee photos and winners marked with a cup.', 'Pick a look: Premium, New Year or your own palette.', 'At the event start it on the big screen and move through steps with the Space bar.', 'Nominees come out one by one, a drum roll — and the winner with a trophy and confetti.'], generic: ['The host starts the game on a screen.', 'Guests join from their phones.', 'Play and celebrate!'] },
    tariffs: { eyebrow: 'Pricing', title: 'Choose your access', intro: 'For a single event or for regular work.', plans: [
      { name: 'Day', price: '249 ₴', text: '24 hours of access from your first game launch. Ideal for one party.' },
      { name: 'Month', price: '749 ₴', text: 'Unlimited game launches for a month. For hosts who run events regularly.' },
      { name: 'Year', price: '4 990 ₴', text: 'All games for a year. Best value if you work with events all the time.' },
    ], how: 'How to get access', steps: ['Sign up and confirm your e-mail.', 'Write to us by e-mail or Telegram with your account e-mail and chosen plan.', 'We will send payment details and open access once the payment is confirmed.'], note: 'Refunds and the right of withdrawal are described in the', terms: 'Terms', subject: 'FunHost access' },
    faq: { eyebrow: 'Answers', title: 'Frequently asked questions', items: [
      ['What do guests need to play?', 'Only a phone with a browser. Nothing to install and no sign-up — guests scan the QR code and enter a name.'],
      ['What does the host need?', 'A FunHost account with a confirmed e-mail, active access and a screen (laptop, TV or projector) with internet.'],
      ['Is microphone sound recorded?', 'No. The phone only measures loudness and sends a single number. Audio is never recorded or transmitted.'],
      ['How many players can join?', 'We tested rooms of up to 200 players. For big events, do a test run in advance.'],
      ['Can I try it for free? How does the demo work?', 'Yes. After signing up you can launch a game once for free for 5 minutes to see how it looks on screen and on phones. The “Try 5-min demo” button is on the home page and in the games catalog.'],
      ['How does the 1-day plan work?', 'A 1-day pass does not start when you pay but when you first launch a game, and lasts 24 hours. Until you launch a game the day is not used and waits on your account.'],
      ['How do I pay for access?', 'Write to us by e-mail or Telegram and we will send payment details. Access is opened manually after payment, usually quickly.'],
      ['Can I get a refund?', 'Yes, in the cases described in the Terms (the withdrawal and refund section). If a day pass has not been launched yet, we refund in full.'],
    ] },
    foot: { support: 'Support', terms: 'Terms', privacy: 'Privacy' },
  },
}

export const gameText = {
  en: { 'evening-quiz': { name: 'Evening Quiz', category: 'Quiz', description: 'Your own quiz for your event: questions on screen, answers from phones, a winners podium.' }, 'photo-tree': { name: 'Guests’ Tree', category: 'Event interactive', description: 'Guests scan a QR code, take a selfie and it hangs as a round ornament on a big New Year tree. Three themes, optional photo review and a picture to keep.' }, 'catch-moment': { name: 'Catch the Moment', category: 'Event interactive', description: 'A cue word plays in a song — guests race to take a matching selfie. Photos fly onto the big screen; too slow means out.' }, ceremony: { name: 'Awards Ceremony', category: 'Event interactive', description: 'Hand out awards at your party: nominations, nominee photos, a winner reveal with a trophy and confetti.' }, 'greetings-wall': { name: 'Greetings Wall', category: 'Event interactive', description: 'Guests send greetings from their phones, the host reviews them and approved ones appear on the big screen.' }, 'loud-races': { name: 'Loud Races', category: 'Interactive game', description: 'An interactive game for groups and events.' } },
}

export const navText = (lang) => T[lang].nav
export const footText = (lang) => T[lang].foot
