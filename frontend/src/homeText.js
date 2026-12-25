// Ціни в гривнях. Якщо міняєте, оновіть також priceUah у backend/src/lib/access.js (PLANS).
export const T = {
  uk: {
    nav: { play: 'Грати', create: 'Створити', join: 'Приєднатися', games: 'Ігри', how: 'Як це працює', prices: 'Ціни', faq: 'Питання', quizzes: 'Вікторини', admin: 'Адмін', cabinet: 'Кабінет', logout: 'Вийти', login: 'Увійти', catalog: 'Повний каталог', helpers: 'Помічники', dj: 'Діджею' },
    hello: (name) => `Привіт, ${name}!`,
    guestTitle: 'Ігри для твоїх подій.',
    lead: 'Обирай гру, отримуй доступ і запускай її для гостей — просто з телефонів.',
    status: {
      label: 'Ваш доступ',
      guest: ['Увійдіть, щоб почати', 'Створіть акаунт — і можна безкоштовно спробувати гру 5 хвилин.'],
      none: ['Доступу поки немає', 'Спробуйте безкоштовне демо на 5 хвилин або відкрийте повний доступ.'],
      noneUsed: ['Демо вже використано', 'Щоб запускати ігри для своїх гостей, відкрийте доступ.'],
      active: (d) => ['Доступ активний', `Діє до ${d}`, `до ${d}`],
      pending: (n) => ['Є денний доступ', `Денних доступів: ${n}. 24 години почнуться в момент першого запуску гри.`],
      demoRunning: (d) => ['Іде демо', `Демо діє до ${d}.`],
      verify: ['Підтвердьте пошту', 'Запускати ігри можна після підтвердження пошти — лист уже в скриньці.'],
    },
    btn: { login: 'Увійти або зареєструватися', tariffs: 'Відкрити доступ', demo: 'Спробувати демо 5 хв', cabinet: 'Мій кабінет', play: 'Запустити гру', prices: 'Подивитися ціни' },
    games: { popular: 'Популярні у ведучих', all: 'Усі ігри', how: 'Як грати', launch2: 'Увійти й запустити', demo: 'Демо 5 хв', launch: 'Запустити', access: 'Відкрити доступ', login: 'Увійти', loading: 'Завантажуємо каталог…', error: 'Не вдалося завантажити каталог', retry: 'Спробувати ще раз', search: 'Пошук гри', none: 'Каталог поки порожній.', demoHint: 'Безкоштовне демо — один раз, 5 хвилин.', close: 'Закрити', filter: 'Тип гри' },
    howto: { loud: ['Ведучий запускає гру на великому екрані — з’являється QR-код.', 'Гості сканують QR-код, відкривають гру в телефоні й вводять ім’я. Акаунт гостям не потрібен.', 'Гравці кричать у мікрофон телефона — чим голосніше, тим швидше їде їхній гонщик.', 'Хто першим фінішує, той переможець. Звук ніде не записується.'], quiz: ['Заздалегідь складіть вікторину про своє свято: запитання, чотири варіанти, правильна відповідь.', 'На події запустіть гру: на великому екрані з’явиться QR-код.', 'Гості сканують QR-код, відкривають гру в телефоні й вводять ім’я.', 'Питання на екрані, гості обирають відповідь. Швидка й правильна відповідь дає більше очок.', 'Наприкінці — п’єдестал переможців.'], wall: ['Оберіть оформлення й запустіть стіну на великому екрані — з’явиться QR-код.', 'Гості сканують код, вписують ім’я та привітання й надсилають.', 'Ви (або діджей з телефона-пульта) схвалюєте привітання, за потреби виправляєте текст.', 'Схвалені привітання з’являються на екрані й за кілька секунд зникають. Будь-яке можна прибрати.'], moment: ['Ведучий запускає гру на великому екрані — з’являється QR-код. Підготуйте плейлист: у піснях звучать слова-підказки.', 'Гості сканують код, вводять ім’я й дозволяють камеру. Акаунт і додатки гостям не потрібні.', 'Ведучий вмикає пісню. Щойно звучить слово-підказка (наприклад, «вино»), він натискає «Знімаємо!» — і в гостей відкривається камера на кілька секунд.', 'Селфі на тему слова летять на великий екран по порядку. Ведучий відмічає тих, хто не встиг або зняв не те, — вони вибувають.', 'Наприкінці — переможець, галерея фото вечора й приз глядацьких симпатій. Фото живуть лише в пам’яті сервера й зникають за добу.', 'Інший режим, «Повтори фото»: додайте свої фото-приклади в налаштуваннях, і гості повторюватимуть їх компанією. Тут ніхто не вибуває, а найкраще фото обираєте ви.'], tree: ['Оберіть тему й запустіть гру на великому екрані — з’явиться ялинка й QR-код.', 'Гості сканують код, вводять ім’я й дозволяють камеру. Акаунт і додатки гостям не потрібні.', 'Гість робить селфі, і фото стає круглою прикрасою. За потреби ви перевіряєте фото перед показом.', 'Схвалені прикраси зависають на ялинці одна за одною. Тему можна міняти просто під час гри.', 'Наприкінці збережіть ялинку картинкою на згадку. Фото живуть лише в пам’яті сервера й зникають за добу.'], ceremony: ['Заздалегідь створіть церемонію: номінації, фото номінантів і переможці, відмічені кубком.', 'Оберіть оформлення: «Премія», «Новорічна» або свою палітру.', 'На святі запустіть церемонію на великому екрані й перемикайте кроки Пробілом.', 'Номінанти виходять по одному, барабанний дріб — і переможець із кубком і конфетті.'], yalynka: ['Запустіть гру, оберіть 3, 5 або 8 хвилин: на великому екрані з’явиться QR-код.', 'Гості сканують його, обирають піксельного чоловічка й вводять ім’я. Акаунт не потрібен.', 'Усі тапають, і ялинка росте ярус за ярусом: чоловічки гостей лазять драбинами й носять гілки.', 'Час від часу щось заважає: кіт на ялинці (трусимо телефони), іграшки падають (ловимо), хуртовина (змітаємо сніг).', 'Наприкінці гості засвічують гірлянду, зірка злітає на верхівку, а трійка найкращих стає на п’єдестал.'], who: ['На велкомі поставте QR-код: гості роблять селфі й пишуть про себе факт. Можна й просто перед грою.', 'Запустіть гру: на екрані з’явиться стіна облич, одне з них таємно загадано.', 'Ставте запитання. Кожен відповідає про себе «так» чи «ні», і гаснуть усі, хто відповів не так, як загаданий.', 'Хто здогадався, тисне «Я знаю!» на телефоні. Спроба одна, раніше вгадав — більше балів.', 'У фіналі зал обирає з останніх облич, а загаданий гість встає й розповідає свою історію.'], generic: ['Ведучий запускає гру на екрані.', 'Гості приєднуються з телефонів.', 'Грайте та святкуйте!'] },
    helpers: { title: 'Помічники ведучого', intro: 'Інструменти та послуги для підготовки до свят.', 
      offer: {
        title: 'Комерційна пропозиція з інтерактивами',
        text: 'Надішліть замовнику одне посилання: ваше ім’я, контакти й усі ігри з живим демо. Без цін і тарифів Event Space: замовник бачить саме вашу послугу.',
        points: ['Готово за хвилину: ім’я та контакти', 'Замовник сам пробує ігри наживо, по 5 хвилин', 'Посилання постійне, нові ігри додаються самі', 'Входить у будь-який тариф'],
        cta: 'Взяти мою сторінку', sample: 'Подивитися приклад',
      },
      timing: {
        title: 'Програма свята за п’ять хвилин',
        text: 'Оберіть формат і дату, а готовий шаблон підправте під себе. Замовник, діджей і співведучий отримують кожен своє посилання, і воно оновлюється саме.',
        points: ['Пересунули блок, і весь час далі перерахувався', 'Примітки для діджея замовник не бачить', 'Ігри Event Space запускаються просто з програми', 'Входить у будь-який тариф'],
        cta: 'Відкрити таймінги', sample: 'Подивитися шаблон',
        mock: [['14:30', 'Перший блок', ['Перший тост', 'Вікторина про пару']], ['15:20', 'Музична пауза'], ['15:50', 'Перший танець', ['Пісня молодят'], 'Ефект: важкий дим']],
      },
      numbers: {
        title: 'Генератор чисел на великий екран',
        text: 'Розіграш призів, порядок конкурсів, номер столика чи квитка. Натисніть кнопку, і число випаде перед усім залом.',
        points: ['Будь-який діапазон від 0 до 9999, із повторами чи без', 'Два вигляди: гумові цифри й автомат із клешнею', 'Готові набори кольорів і випадкові', 'Керування з ноутбука або з телефона в Telegram'],
        cta: 'Відкрити генератор', alt: 'Генератор чисел на великому екрані: автомат із клешнею та гумові цифри',
      },
      items: [
      'Бот-анкета для замовника про їхнє свято',
    ] },
    dj: { title: 'Для діджея', intro: 'Інструменти до свята й на сам вечір, у тому самому акаунті й тарифі.', how: 'Як це працює', tools: [
      {
        id: 'screen', title: 'Екран під музику і пісні на замовлення', cover: '/dj/preview.jpg', shot: 'Великий екран: кольорова фарба під музику, присвята гостя і QR-код унизу',
        text: 'Фон на великому екрані рухається в такт музиці, посередині ваш логотип, а внизу QR-код. Гості замовляють пісні з телефона, залишають чайові, відгуки й заявки на нові свята.',
        steps: ['Відкрийте екран на проєкторі й натисніть «Почати вечір».', 'Гість наводить камеру на QR-код і знаходить свою пісню.', 'Інші гості голосують, тож видно, чого хоче зала.', 'Ви бачите чергу й відкриваєте пісню в Spotify.'],
        cta: 'Відкрити розділ', href: '#dj', sample: 'Подивитися екран', sampleHref: '/dj/screen.html',
      },
      {
        id: 'form', title: 'Музична анкета для замовника', cover: '/dj/form-cover.jpg', shot: 'Анкета в телефоні замовника і повідомлення про зміни для діджея',
        text: 'Замовник сам обирає музику за вашим посиланням: перший танець, виходи, улюблені пісні та стоп-лист. Може додати й свій трек. Для весілля анкета докладна, для дня народження чи корпоративу коротка.',
        steps: ['Створіть анкету й надішліть посилання замовнику.', 'Він заповнює її з телефона, без акаунта, українською чи англійською.', 'Зміни приходять вам у Telegram одним повідомленням.', 'Відкриваєте пісні в Spotify, а файли замовника завантажуєте.'],
        cta: 'Створити анкету', href: '#dj?forms', sample: 'Спробувати анкету', sampleHref: '/a/pryklad',
      },
    ] },
    tariffs: { eyebrow: 'Тарифи', title: 'Оберіть формат доступу', intro: 'Для однієї події або для постійної роботи.', plans: [
      { name: 'День', price: '550 ₴', text: '24 години доступу з моменту першого запуску гри. Підходить для одного свята.' },
      { name: 'Тиждень', price: '1 180 ₴', text: 'Необмежені запуски ігор протягом 7 днів. Зручно, коли подій кілька поспіль.' },
      { name: 'Місяць', price: '2 380 ₴', text: 'Необмежені запуски ігор протягом місяця. Для ведучих, які проводять події регулярно.' },
    ], how: 'Як отримати доступ', steps: ['Зареєструйтеся та підтвердьте пошту.', 'Напишіть нам на пошту або в Telegram, вкажіть пошту акаунта й обраний тариф.', 'Ми надішлемо реквізити для оплати та після оплати відкриємо доступ.'], note: 'Повернення коштів і право відмови описані в', terms: '«Умовах»', subject: 'Доступ до Event Space',
      online: { pay: 'Оплатити', steps: ['Увійдіть або зареєструйтеся та підтвердьте пошту.', 'Оберіть тариф і оплатіть карткою, Apple Pay або Google Pay на сторінці WayForPay.', 'Доступ відкриється сам, щойно банк підтвердить оплату.'], faq: 'Оберіть тариф, натисніть «Оплатити» й заплатіть карткою, Apple Pay або Google Pay на захищеній сторінці WayForPay. Доступ відкриється сам, щойно банк підтвердить оплату. Якщо зручніше за реквізитами, напишіть нам на пошту або в Telegram.' } },
    faq: { eyebrow: 'Відповіді', title: 'Часті питання', payQuestion: 'Як оплатити доступ?', items: [
      ['Що потрібно гостям, щоб зіграти?', 'Тільки телефон з браузером. Нічого встановлювати й реєструватися не треба — гості сканують QR-код і вводять ім’я.'],
      ['Що потрібно ведучому?', 'Акаунт Event Space із підтвердженою поштою, активний доступ і екран (ноутбук, телевізор чи проєктор) з інтернетом.'],
      ['Як вивести «Стіну вітань» і «Ялинку гостей» на великий екран чи в трансляцію (OBS)?', 'Ці дві гри створені для великого екрана: гості пишуть або знімають із телефонів, а все з’являється на екрані ведучого.\n\nСпосіб 1 — найпростіший. Підключіть ноутбук до телевізора чи проєктора по HDMI, запустіть гру в браузері й натисніть кнопку ⛶ (або клавішу F) — повний екран. Нижнє меню ховається стрілочкою ▼ над ним (або клавішею B).\n\nСпосіб 2 — через OBS (трансляція, запис, другий екран). Запустіть гру в звичайному браузері, де ви вже увійшли у Event Space, і в OBS додайте джерело «Захоплення вікна» з цим вікном. Так вхід в акаунт і керування лишаються у вас під рукою.\n\nЧерез джерело «Браузер» в OBS: у «Джерела» натисніть «+» → «Браузер» → у полі URL вставте https://funhost.app/games/greetings-wall/host.html (для ялинки — https://funhost.app/games/photo-tree/host.html), ширина 1920, висота 1080. Один раз клацніть правою кнопкою по джерелу → «Взаємодіяти» й увійдіть у свій акаунт Event Space. Обов’язково ВИМКНІТЬ галочки «Вимикати джерело, коли воно не відображається» та «Оновлювати браузер, коли сцена стає активною» — інакше при перемиканні сцен кімната перезапуститься і QR-код зміниться. Щоб звук ішов у трансляцію, увімкніть «Керувати звуком через OBS».\n\nПорада: щоб гості не бачили, як ви схвалюєте фото та повідомлення, відкрийте в налаштуваннях гри пульт модератора й скануйте його QR другим телефоном. І перед подією зробіть тестовий запуск у тому самому OBS.'],
      ['Чи записується звук з мікрофонів?', 'Ні. Гра на телефоні лише вимірює гучність і передає одне число. Аудіо ніде не записується й не передається.'],
      ['Скільки гравців можна залучити?', 'Ми перевіряли кімнати до 200 гравців. Для великих подій краще завчасно провести тестовий запуск.'],
      ['Чи можна спробувати безкоштовно? Як працює демо?', 'Так. Після реєстрації можна один раз безкоштовно запустити гру на 5 хвилин, щоб побачити, як усе виглядає на екрані та в телефонах. Кнопка «Спробувати демо 5 хв» є на головній сторінці та в каталозі ігор.'],
      ['Як працює тариф на 1 день?', 'Доступ на 1 день починається не в момент оплати, а з першого запуску гри або кнопки «Почати вечір» у розділі «Для діджея», і діє 24 години. Доти день не витрачається й чекає на вашому акаунті.'],
      ['Як оплатити доступ?', 'Напишіть нам на пошту або в Telegram — надішлемо реквізити. Після оплати відкриємо доступ вручну, зазвичай це швидко.'],
      ['Чи можна повернути кошти?', 'Так, у випадках, описаних в Умовах (розділ про відмову й повернення). Якщо день доступу ще не запускали — повернемо повну суму.'],
    ] },
    foot: { news: 'Що нового', support: 'Підтримка', terms: 'Умови', privacy: 'Конфіденційність' },
    join: {
      title: 'Гостям потрібен тільки телефон', intro: 'Нічого встановлювати й реєструватися не треба: гості сканують QR-код і вводять ім’я. Ми перевіряли кімнати до 200 гравців.',
      codeLabel: 'Маєш код гри? Приєднуйся',
      tryLabel: 'Спробуй як гість: натисни відповідь на телефоні',
      bigScreen: 'Великий екран', question: 'Скільки хвилин триває безкоштовне демо Event Space?', waiting: 'Чекаємо на відповіді гостей…',
      yourAnswer: 'Твоя відповідь', options: ['1 хвилина', '5 хвилин', '15 хвилин', '60 хвилин'], correctIdx: 1,
      correctMsg: 'Правильно, 5 хвилин! Перевір сам:', wrongMsg: (correct) => `Неправильно. Відповідь: ${correct}.`, tryDemo: 'Спробувати демо 5 хв', again: 'Ще раз',
    },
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
      active: (d) => ['Access is active', `Valid until ${d}`, `until ${d}`],
      pending: (n) => ['Day pass available', `Day passes: ${n}. The 24 hours start when you first launch a game.`],
      demoRunning: (d) => ['Demo is running', `The demo is valid until ${d}.`],
      verify: ['Confirm your e-mail', 'You can launch games after confirming your e-mail — the message is already in your inbox.'],
    },
    btn: { login: 'Log in or sign up', tariffs: 'Open access', demo: 'Try 5-min demo', cabinet: 'My account', play: 'Launch a game', prices: 'See pricing' },
    games: { popular: 'Popular with hosts', all: 'All games', how: 'How to play', launch2: 'Log in and launch', demo: 'Demo 5 min', launch: 'Launch', access: 'Open access', login: 'Log in', loading: 'Loading the catalog…', error: 'Could not load the catalog', retry: 'Try again', search: 'Search games', none: 'The catalog is empty right now.', demoHint: 'Free demo — once, 5 minutes.', close: 'Close', filter: 'Game type' },
    howto: { loud: ['The host starts the game on a big screen — a QR code appears.', 'Guests scan the QR code, open the game on their phones and enter a name. No account needed.', 'Players shout into the phone microphone — the louder, the faster their racer goes.', 'The first to finish wins. Sound is never recorded.'], quiz: ['Prepare a quiz about your event in advance: questions, four options, the correct answer.', 'At the event start the game: a QR code appears on the big screen.', 'Guests scan the QR code, open the game on their phones and enter a name.', 'The question is on screen, guests pick an answer. A fast, correct answer scores more.', 'At the end there is a winners podium.'], wall: ['Pick a look and start the wall on the big screen — a QR code appears.', 'Guests scan the code, enter a name and a greeting and send it.', 'You (or a DJ with a phone remote) approve greetings and can fix the text.', 'Approved greetings appear on screen and fade after a few seconds. Any of them can be removed.'], moment: ['The host starts the game on the big screen — a QR code appears. Prepare a playlist where songs contain the cue words.', 'Guests scan the code, enter a name and allow the camera. No account or app needed.', 'The host plays a song. When a cue word is heard (say, “wine”), they press “Shoot!” — guests’ cameras open for a few seconds.', 'Selfies matching the word fly onto the big screen in order. The host marks anyone who was too slow or shot the wrong thing — they are out.', 'At the end: the winner, a gallery of the evening’s photos and an audience favourite prize. Photos live only in server memory and vanish within a day.', 'Another mode, Repeat the Photo: add your own example photos in the settings and groups recreate them. Nobody is out, and you pick the best photo.'], tree: ['Pick a theme and start the game on the big screen — a tree and a QR code appear.', 'Guests scan the code, enter a name and allow the camera. No account or app needed.', 'A guest takes a selfie and it becomes a round ornament. You can review photos before they show.', 'Approved ornaments hang on the tree one by one. You can switch the theme during the game.', 'At the end, save the tree as a picture. Photos live only in server memory and vanish within a day.'], ceremony: ['Prepare the ceremony in advance: nominations, nominee photos and winners marked with a cup.', 'Pick a look: Premium, New Year or your own palette.', 'At the event start it on the big screen and move through steps with the Space bar.', 'Nominees come out one by one, a drum roll — and the winner with a trophy and confetti.'], yalynka: ['Start the game and pick 3, 5 or 8 minutes: a QR code appears on the big screen.', 'Guests scan it, choose a pixel character and enter a name. No account needed.', 'Everyone taps and the tree grows tier by tier while the guests’ characters climb ladders and carry branches.', 'Now and then something gets in the way: a cat on the tree (shake the phones), falling ornaments (catch them), a blizzard (wipe the snow).', 'At the end guests light the garland, the star flies to the top and the best three take the podium.'], who: ['Put the QR code out at the welcome drink: guests take a selfie and write one fact about themselves. Right before the game works too.', 'Start the game: a wall of faces appears and one of them is secretly chosen.', 'Ask questions. Everyone answers yes or no about themselves, and the faces that differ from the chosen guest go dark.', 'Guessed it? Tap “I know!” on your phone. You get one try, and an earlier guess earns more points.', 'In the final the room picks from the last faces, and the chosen guest stands up to tell the story.'], generic: ['The host starts the game on a screen.', 'Guests join from their phones.', 'Play and celebrate!'] },
    tariffs: { eyebrow: 'Pricing', title: 'Choose your access', intro: 'For a single event or for regular work.', plans: [
      { name: 'Day', price: '550 ₴', text: '24 hours of access from your first game launch. Ideal for one party.' },
      { name: 'Week', price: '1 180 ₴', text: 'Unlimited game launches for 7 days. Handy when several events come in a row.' },
      { name: 'Month', price: '2 380 ₴', text: 'Unlimited game launches for a month. For hosts who run events regularly.' },
    ], how: 'How to get access', steps: ['Sign up and confirm your e-mail.', 'Write to us by e-mail or Telegram with your account e-mail and chosen plan.', 'We will send payment details and open access once the payment is confirmed.'], note: 'Refunds and the right of withdrawal are described in the', terms: 'Terms', subject: 'Event Space access',
      online: { pay: 'Pay', steps: ['Log in or sign up and confirm your e-mail.', 'Choose a plan and pay by card, Apple Pay or Google Pay on the WayForPay page.', 'Access opens by itself as soon as the bank confirms the payment.'], faq: 'Choose a plan, press “Pay” and pay by card, Apple Pay or Google Pay on the secure WayForPay page. Access opens by itself as soon as the bank confirms the payment. If you prefer a bank transfer, write to us by e-mail or Telegram.' } },
    faq: { eyebrow: 'Answers', title: 'Frequently asked questions', payQuestion: 'How do I pay for access?', items: [
      ['What do guests need to play?', 'Only a phone with a browser. Nothing to install and no sign-up — guests scan the QR code and enter a name.'],
      ['What does the host need?', 'An Event Space account with a confirmed e-mail, active access and a screen (laptop, TV or projector) with internet.'],
      ['How do I show “Greetings Wall” and “Guests’ Tree” on a big screen or in a stream (OBS)?', 'These two games are made for a big screen: guests type or take photos on their phones and everything appears on the host’s screen.\n\nOption 1 — the simplest. Connect your laptop to a TV or projector by HDMI, launch the game in your browser and press ⛶ (or the F key) for full screen. The bottom menu hides with the ▼ arrow above it (or the B key).\n\nOption 2 — via OBS (streaming, recording, a second screen). Launch the game in a regular browser where you are already signed in to Event Space and add a “Window Capture” source in OBS with that window. This keeps sign-in and controls at hand.\n\nUsing the OBS “Browser” source: Sources “+” → “Browser” → paste https://funhost.app/games/greetings-wall/host.html into URL (for the tree: https://funhost.app/games/photo-tree/host.html), width 1920, height 1080. Right-click the source once → “Interact” and sign in to your Event Space account. Be sure to UNCHECK “Shutdown source when not visible” and “Refresh browser when scene becomes active”, otherwise the room restarts and the QR code changes when you switch scenes. To send sound into the stream, enable “Control audio via OBS”.\n\nTip: so guests do not see you approving photos and messages, open the moderator remote in the game settings and scan its QR with a second phone. And do a test run in the same OBS before the event.'],
      ['Is microphone sound recorded?', 'No. The phone only measures loudness and sends a single number. Audio is never recorded or transmitted.'],
      ['How many players can join?', 'We tested rooms of up to 200 players. For big events, do a test run in advance.'],
      ['Can I try it for free? How does the demo work?', 'Yes. After signing up you can launch a game once for free for 5 minutes to see how it looks on screen and on phones. The “Try 5-min demo” button is on the home page and in the games catalog.'],
      ['How does the 1-day plan work?', 'A 1-day pass does not start when you pay but when you first launch a game, and lasts 24 hours. Until you launch a game the day is not used and waits on your account.'],
      ['How do I pay for access?', 'Write to us by e-mail or Telegram and we will send payment details. Access is opened manually after payment, usually quickly.'],
      ['Can I get a refund?', 'Yes, in the cases described in the Terms (the withdrawal and refund section). If a day pass has not been launched yet, we refund in full.'],
    ] },
    foot: { news: 'What’s new', support: 'Support', terms: 'Terms', privacy: 'Privacy' },
    join: {
      title: 'Guests only need a phone', intro: 'Nothing to install and no sign-up: guests scan a QR code and enter a name. We have tested rooms of up to 200 players.',
      codeLabel: 'Have a game code? Join in',
      tryLabel: 'Try it as a guest: tap an answer on the phone',
      bigScreen: 'Big screen', question: 'How long does the free Event Space demo last?', waiting: 'Waiting for guests to answer…',
      yourAnswer: 'Your answer', options: ['1 minute', '5 minutes', '15 minutes', '60 minutes'], correctIdx: 1,
      correctMsg: 'Correct, 5 minutes! See for yourself:', wrongMsg: (correct) => `Not quite. The answer: ${correct}.`, tryDemo: 'Try the 5-min demo', again: 'Try again',
    },
  },
}

export const gameText = {
  en: { yalynkobud: { name: 'Tree Builders', category: 'Team game', description: 'The whole room builds a pixel New Year tree by tapping: guests climb ladders, shake off the cat, catch ornaments and light the garland.' }, 'evening-quiz': { name: 'Evening Quiz', category: 'Quiz', description: 'Your own quiz for your event: questions on screen, answers from phones, a winners podium.' }, 'who-among-us': { name: 'Who Is Among Us', category: 'Event interactive', description: 'Guests take a selfie and share a fact in advance. A wall of faces lights up, and with every question they go dark until only the chosen guest is left.' }, 'photo-tree': { name: 'Guests’ Tree', category: 'Event interactive', description: 'Guests scan a QR code, take a selfie and it hangs as a round ornament on a big New Year tree. Three themes, optional photo review and a picture to keep.' }, 'catch-moment': { name: 'Catch the Moment', category: 'Event interactive', description: 'A cue word plays in a song — guests race to take a matching selfie. Photos fly onto the big screen; too slow means out. Or switch to Repeat the Photo: groups recreate the picture you show.' }, ceremony: { name: 'Awards Ceremony', category: 'Event interactive', description: 'Hand out awards at your party: nominations, nominee photos, a winner reveal with a trophy and confetti.' }, 'greetings-wall': { name: 'Greetings Wall', category: 'Event interactive', description: 'Guests send greetings from their phones, the host reviews them and approved ones appear on the big screen.' }, 'loud-races': { name: 'Loud Races', category: 'Interactive game', description: 'An interactive game for groups and events.' } },
}

export const navText = (lang) => T[lang].nav
export const footText = (lang) => T[lang].foot

// Кольори головної сторінки.
export const HOME_PALETTE = { bg: '#3A1E6A', deep: '#170A2F', ac: '#FEBE92', ink: '#190F2E' }
