import { useEffect, useState } from 'react'
import { api } from './api'
import { siteInfo } from './siteInfo'

const L = {
  uk: {
    toggle: 'English',
    updated: 'Оновлено',
    support: {
      title: 'Підтримка',
      intro: 'Маєте питання щодо акаунта, оплати чи гри? Напишіть нам.',
      sections: [
        ['Зв’язатися з нами', ['@buttons']],
        ['Що вказати у листі', ['Адресу електронної пошти, з якою ви зареєстровані.', 'Що саме сталося і на якому кроці (за можливості, скриншот).', 'Пристрій і браузер (наприклад, iPhone, Safari).']],
        ['Часті питання', [
          'Не приходить лист із підтвердженням. Перевірте папку «Спам». Можна запросити лист повторно на сторінці входу.',
          'Гра обірвалася під час події. Перевірте інтернет і зачекайте кілька секунд: екран і телефони підключаються знову самі, гра йде далі з того самого місця. Не допомогло? Оновіть сторінку гри.',
          'Гра не чує мікрофон. Дозвольте доступ до мікрофона в браузері й відкрийте сторінку за адресою https.',
        ]],
      ],
    },
    terms: {
      title: 'Умови користування',
      intro: 'Користуючись сайтом, ви погоджуєтеся з цими умовами. Якщо не погоджуєтеся, будь ласка, не користуйтеся сервісом.',
      sections: [
        ['1. Про сервіс', ['Event Space це онлайн-платформа з іграми для подій. Ведучий входить в акаунт, створює кімнату на великому екрані, а гравці приєднуються з телефонів за QR-кодом без реєстрації.']],
        ['2. Акаунт', ['Для запуску ігор потрібен акаунт із підтвердженою електронною поштою. Ви відповідаєте за збереження пароля і за дії під своїм акаунтом.', 'Акаунт призначений для одного ведучого. Увійти можна не більш ніж на двох пристроях одночасно, а вести ігри лише з одного комп’ютера одночасно. Телефони гостей, помічники за QR-кодом і пульт у Telegram у це число не входять.', 'Ви підтверджуєте, що вам виповнилося 18 років або ви користуєтеся сервісом за згодою законного представника.', 'Надавайте достовірну електронну адресу. Ми можемо тимчасово обмежити акаунт, якщо його використовують із порушенням цих умов.']],
        ['3. Правила використання', ['Заборонено використовувати сервіс у незаконних цілях, перешкоджати його роботі, намагатися отримати доступ до чужих акаунтів чи кімнат, а також розповсюджувати через імена гравців образливий або незаконний контент.', 'Ведучий відповідає за те, щоб гравці на його події знали правила гри та погоджувалися на участь.']],
        ['4. Мікрофон', ['У грі «Гучні перегони» браузер гравця вимірює лише гучність звуку, а на сервер надсилається число. Звук не записується і не передається.']],
        ['5. Тарифи й оплата', ['Тарифи та їх вартість наведено на сторінці «Ціни». Оплатити можна на сайті (картка, Apple Pay, Google Pay через WayForPay), якщо біля тарифу є кнопка «Оплатити», або за реквізитами, які ми надсилаємо після вашого звернення. Доступ відкривається після підтвердження оплати. Оплата разова: кошти не списуються повторно автоматично.', 'Тариф «День» діє 24 години з моменту першого запуску гри або початку вечора в розділі «Для діджея». Якщо доступ закінчується, сторінка гостя за QR-кодом діджея працює ще до кінця цієї доби або до завершення вечора, що вже йде. Тарифи «Тиждень» і «Місяць» діють відповідно 7 днів і один місяць з моменту видачі доступу.', 'Промокод дає безкоштовний доступ за вказаним тарифом або знижку на одну оплату на сайті. Один акаунт може активувати кожен промокод один раз, поки не закінчилися строк його дії та кількість активацій. На гроші промокод не обмінюється. Якщо ви платили зі знижкою, повертаємо суму, яку ви фактично сплатили.']],
        ['6. Відмова від договору та повернення коштів', ['Ви маєте право відмовитися від договору протягом 14 днів з дня його укладення. Для цього надішліть нам заяву про відмову (форма нижче) на пошту або в Telegram, вказані в розділі «Контакти».', 'Якщо ви просите відкрити доступ одразу, ми попросимо вас підтвердити (позначкою перед оплатою на сайті або письмово), що ви просите негайно розпочати надання послуги й розумієте, що після повного виконання послуги втрачаєте право на відмову.', 'Якщо ви відмовляєтеся після часткового використання, ви оплачуєте пропорційно використаний період, а решту ми повертаємо. Тариф «День», який ще не було запущено, повертається повністю. Запущений «День» вважається повністю наданою послугою.', 'Кошти повертаємо протягом 14 днів з дня отримання заяви тим самим способом, яким ви сплатили, без комісії.', 'Якщо послуга не відповідає умовам договору (наприклад, сервіс недоступний), ви можете вимагати усунення недоліку, пропорційного зменшення ціни або відмови від договору й повернення коштів.', '> Форма заяви про відмову від договору\n> Кому: ФОП (дані продавця наведено в розділі «Контакти»).\n> Я, [прізвище, ім’я], повідомляю про відмову від договору про доступ до Event Space.\n> Пошта акаунта: [пошта]. Тариф: [День / Тиждень / Місяць]. Дата оплати: [дата].\n> Прошу повернути кошти на [спосіб або реквізити].\n> Дата: [дата]. Підпис або ім’я: [ім’я].']],
        ['7. Доступність сервісу', ['Ми прагнемо, щоб сервіс працював стабільно, але не гарантуємо безперервну роботу. Під час оновлень сайту активні кімнати можуть закриватися. Радимо не планувати оновлення під час вашої події і мати запасний план.']],
        ['8. Відповідальність', ['Сервіс надається «як є». У межах, дозволених законом, ми не відповідаємо за непрямі збитки, зокрема втрачений прибуток чи зірвану подію через збої інтернету, пристроїв гравців або сторонніх сервісів.']],
        ['9. Зміни умов', ['Ми можемо оновлювати ці умови. Актуальна версія завжди тут із датою оновлення. Продовжуючи користуватися сервісом після змін, ви погоджуєтеся з новою версією.']],
        ['10. Застосовне право', ['До цих умов застосовується законодавство України.']],
        ['11. Контакти та продавець', []],
      ],
    },
    privacy: {
      title: 'Політика конфіденційності',
      intro: 'Тут описано, які дані ми збираємо, навіщо і як їх захищаємо.',
      sections: [
        ['1. Які дані ми збираємо', ['Акаунт: електронна пошта, ім’я та пароль. Пароль зберігається лише у вигляді захищеного хеша, ми його не бачимо. Також зберігаємо, які промокоди й коли ви активували.', 'Технічні дані: сесійний cookie, який тримає вас у системі після входу, а також список активних входів в акаунт: назва браузера й системи, час входу та останнього відвідування. Його бачить адміністратор сервісу, щоб помічати спільне користування акаунтом. IP-адресу в цьому списку ми не зберігаємо.', 'Журнал ігор: яку гру, коли й з якого акаунта провели, скільки було гостей, скільки з них дограли та як працював сервер. Це лише кількість: імен гостей у журналі немає. Його бачить адміністратор сервісу, щоб стежити за якістю роботи.', 'Реєстрація за посиланням нашого партнера (зазвичай це ведучий, який отримує відсоток з ваших покупок): ми зберігаємо, за чиїм посиланням створено акаунт. Партнер бачить ваше ім’я (від прізвища лише першу літеру), частково приховану пошту, дату реєстрації які тарифи й коли ви купили на сайті та свій відсоток з них. На вашу ціну це не впливає. Форма реєстрації попереджає про це.', 'Гравці без акаунта: ім’я, яке гравець вводить у грі. Воно існує лише в пам’яті сервера, поки відкрита кімната. Виняток — оновлення сайту під час гри: щоб вона не обірвалася, стан кімнати (імена, фото й бали) на кілька секунд зберігається в базі в зашифрованому вигляді й одразу видаляється.', 'Анкети гостей для гри «Хто серед нас»: ім’я, селфі та один факт про себе, які гість сам вписує за QR-кодом свята. Їх бачать ведучий і гості цього свята. Гість може будь-коли змінити або видалити анкету на тій самій сторінці.', 'Сторінка гостя за QR-кодом діджея: ім’я, замовлені пісні, присвяти, голоси та відгуки, а також телефон, якщо гість сам залишає заявку на свято. Їх бачить діджей, а присвяту він може показати на великому екрані.', 'Музична анкета для діджея: імена, дата й місце свята, обрані пісні, завантажені аудіофайли та побажання, які замовник вписує за особистим посиланням. Їх бачать діджей і всі, хто має це посилання.', 'Мікрофон: у браузері гравця обчислюється лише рівень гучності. Великий екран діджея аналізує музику теж лише у браузері. Звук не записується і не передається нам.']],
        ['2. Навіщо ми це використовуємо', ['Щоб створити акаунт і підтвердити пошту, дати вам доступ до кабінету, запускати ігри, надсилати службові листи (підтвердження, відновлення пароля), нараховувати відсоток партнерам, за чиїм посиланням ви прийшли, та захищати сервіс від зловживань.']],
        ['3. Cookie та локальне сховище', ['Ми використовуємо необхідні cookie: для входу та для обліку безкоштовного демо на сторінках ведучих і пробного екрана діджея. У сховищі браузера зберігаються ваші налаштування та ключ до анкети гостя, а також логотип і вигляд екрана діджея. Якщо ви відкрили сайт за посиланням партнера, cookie до 30 днів пам’ятає, чиє це посилання, щоб зарахувати реєстрацію цьому партнеру. Сторонніх рекламних і аналітичних cookie ми не використовуємо.']],
        ['4. Хто обробляє дані разом із нами', ['Хостинг сайту (Railway), база даних (Neon), надсилання листів (Resend), домен, DNS і сховище аудіофайлів з анкет (Cloudflare), оплата на сайті (WayForPay, йому передаємо вашу пошту й дані замовлення). Дані картки ви вводите на сторінці WayForPay: повного номера ми не бачимо, а отримуємо лише стан, суму та службові дані платежу, зокрема частково прихований номер картки. Сторінки ігор підвантажують шрифти з Google Fonts, тому ваша IP-адреса може бути передана Google. Сповіщення ведучим і діджеям, які прив’язали бот, надходять через Telegram: у них може бути зміст відгуку, заявки чи змін в анкеті. Партнерам бот пише, який тариф купили за їхнім посиланням і яку суму нараховано, без даних покупця. Пісні ми шукаємо в каталогах Deezer та Apple: наш сервер передає їм лише текст пошуку, а обкладинки ваш браузер завантажує з їхніх серверів.']],
        ['5. Скільки ми зберігаємо дані', ['Дані акаунта зберігаються, поки акаунт існує. Ви можете попросити видалити акаунт за адресою нижче.', 'Анкети гостей (ім’я, селфі, факт) видаляються автоматично через 7 днів після свята. Якщо гра йде без свята, вони зникають протягом доби.', 'Замовлені пісні, присвяти й голоси видаляються, коли діджей завершує вечір, або автоматично протягом доби. Відгуки й заявки діджей може видалити будь-коли, а через 12 місяців вони видаляються самі. Музичну анкету діджей може видалити будь-коли, інакше вона видаляється через 12 місяців після свята. Завантажені в неї аудіофайли видаляються через 30 днів після свята. Копія може ще деякий час лишатися в резервних копіях бази.']],
        ['6. Ваші права', ['Ви можете запросити доступ до своїх даних, виправлення чи видалення, написавши нам на адресу підтримки.']],
        ['7. Безпека', ['Зʼєднання захищені HTTPS, паролі зберігаються у вигляді хешів, сесії обмежені в часі. Жодна система не є абсолютно захищеною, тому використовуйте унікальний пароль.']],
        ['8. Контакти', []],
      ],
    },
  },
  en: {
    toggle: 'Українська',
    updated: 'Updated',
    support: {
      title: 'Support',
      intro: 'Questions about your account, payment or a game? Write to us.',
      sections: [
        ['Contact us', ['@buttons']],
        ['What to include', ['The email address you registered with.', 'What happened and at which step (a screenshot helps).', 'Your device and browser (for example, iPhone, Safari).']],
        ['FAQ', [
          'The confirmation email did not arrive. Check your spam folder. You can request a new email on the sign-in page.',
          'The game stopped during an event. Check the internet connection and wait a few seconds: the screen and phones reconnect on their own, and the game continues from the same point. Still stuck? Reload the game page.',
          'The game cannot hear the microphone. Allow microphone access in the browser and open the page over https.',
        ]],
      ],
    },
    terms: {
      title: 'Terms of Use',
      intro: 'By using the site you agree to these terms. If you do not agree, please do not use the service.',
      sections: [
        ['1. About the service', ['Event Space is an online platform with games for events. A host signs in, creates a room on a big screen, and players join from their phones with a QR code, without registration.']],
        ['2. Account', ['Running games requires an account with a verified email. You are responsible for your password and for activity under your account.', 'An account is for one host. You can be signed in on up to two devices at a time and run games from one computer at a time. Guests’ phones, assistants with a QR code and the Telegram remote do not count.', 'You confirm that you are at least 18 years old or use the service with the consent of a legal guardian.', 'Provide a valid email address. We may temporarily restrict an account used in breach of these terms.']],
        ['3. Rules of use', ['You must not use the service for unlawful purposes, disrupt it, try to access other people’s accounts or rooms, or spread offensive or unlawful content through player names.', 'The host is responsible for making sure players at their event know the rules and agree to take part.']],
        ['4. Microphone', ['In the game “Loud Races” the player’s browser measures only sound volume, and a number is sent to the server. Audio is not recorded or transmitted.']],
        ['5. Plans and payment', ['Plans and prices are listed on the Pricing page. You can pay on the site (card, Apple Pay, Google Pay via WayForPay) when a plan has a “Pay” button, or using the details we send after you contact us. Access is opened once payment is confirmed. Each payment is one-time: we never charge you again automatically.', 'The “Day” plan lasts 24 hours from the first game launch or from the start of an evening in the “For DJs” section. When access ends, the guest page behind the DJ’s QR code keeps working until the end of that day or until the current evening ends. “Week” and “Month” plans last 7 days and one month from the moment access is granted.', 'A promo code gives free access under the stated plan or a discount on one payment on the site. One account can activate each promo code once, until it expires or runs out of activations. Promo codes cannot be exchanged for money. If you paid with a discount, we refund the amount you actually paid.']],
        ['6. Withdrawal and refunds', ['You may withdraw from the contract within 14 days of concluding it. To do so, send us a withdrawal notice (form below) by email or Telegram given in the “Contact” section.', 'If you ask us to open access immediately, we will ask you to confirm (with a checkbox before paying on the site, or in writing) that you request the service to start right away and understand that you lose the right to withdraw once the service has been fully performed.', 'If you withdraw after partial use, you pay proportionally for the period used and we refund the rest. A “Day” plan that has not been launched is refunded in full. A launched “Day” is considered fully provided.', 'We refund within 14 days of receiving your notice, by the same method you paid with, without any fee.', 'If the service does not conform to the contract (for example, the service is unavailable), you may demand a fix, a proportionate price reduction, or withdrawal and a refund.', '> Withdrawal notice form\n> To: the sole proprietor (seller details are in the “Contact” section).\n> I, [full name], withdraw from the contract for access to Event Space.\n> Account email: [email]. Plan: [Day / Week / Month]. Payment date: [date].\n> Please refund to [method or details].\n> Date: [date]. Signature or name: [name].']],
        ['7. Availability', ['We aim to keep the service stable but do not guarantee uninterrupted operation. Active rooms may close during site updates. Please do not schedule updates during your event and have a backup plan.']],
        ['8. Liability', ['The service is provided “as is”. To the extent permitted by law, we are not liable for indirect damages, including lost profit or a failed event due to internet problems, players’ devices or third-party services.']],
        ['9. Changes', ['We may update these terms. The current version is always here with its update date. Continued use after a change means you accept the new version.']],
        ['10. Governing law', ['These terms are governed by the laws of Ukraine.']],
        ['11. Contact and seller', []],
      ],
    },
    privacy: {
      title: 'Privacy Policy',
      intro: 'This page explains what data we collect, why, and how we protect it.',
      sections: [
        ['1. Data we collect', ['Account: email, name and password. The password is stored only as a secure hash; we cannot see it. We also store which promo codes you activated and when.', 'Technical data: a session cookie that keeps you signed in, and a list of active sign-ins to the account: browser and system name, sign-in time and last visit. The service administrator sees it to notice account sharing. We do not store the IP address in this list.', 'Game log: which game was run, when and from which account, how many guests took part, how many stayed to the end, and how the server performed. These are only counts: the log holds no guest names. The service administrator sees it to monitor service quality.', 'Signing up through the link of our partner (usually a host who earns a percentage of your purchases): we store whose link the account came from. The partner sees your name (only the first letter of the surname), a partly hidden email, the sign-up date, which plans you bought on the site and when, and their percentage of them. This does not change your price. The sign-up form tells you about it.', 'Players without an account: the name a player enters in the game. It exists only in server memory while the room is open. The one exception is a site update during a game: so the game is not cut off, the room state (names, photos and scores) is stored encrypted in the database for a few seconds and then deleted.', 'Guest questionnaires for the game “Who Is Among Us”: the name, selfie and one fact that a guest enters through the event’s QR code. They are seen by the host and the guests of that event. A guest can change or delete the questionnaire at any time on the same page.', 'Guest page behind the DJ’s QR code: name, requested songs, dedications, votes and reviews, plus a phone number if the guest leaves a booking request. They are seen by the DJ, who may show a dedication on the big screen.', 'Music form for a DJ: names, date and venue, chosen songs, uploaded audio files and wishes that the customer enters through a personal link. They are seen by the DJ and by anyone who has that link.', 'Microphone: only the volume level is calculated in the player’s browser. The DJ’s big screen also analyses music only in the browser. Audio is not recorded or sent to us.']],
        ['2. Why we use it', ['To create your account and verify your email, give you access to your dashboard, run games, send service emails (confirmation, password reset), credit the percentage to the partner whose link you came through, and protect the service from abuse.']],
        ['3. Cookies and local storage', ['We use necessary cookies: for sign-in and to count free demos on host pages and the DJ screen trial. Browser storage keeps your settings and the key to a guest questionnaire, as well as the logo and look of the DJ screen. If you opened the site through a partner’s link, a cookie remembers whose link it was for up to 30 days, so that your sign-up is credited to that partner. We do not use third-party advertising or analytics cookies.']],
        ['4. Who processes data with us', ['Site hosting (Railway), database (Neon), email delivery (Resend), domain, DNS and storage of audio files from forms (Cloudflare), payments on the site (WayForPay, which receives your e-mail and order details). You enter card details on the WayForPay page: we never see the full number and receive only the payment’s status, amount and service data, including a partly hidden card number. Game pages load fonts from Google Fonts, so your IP address may be shared with Google. Notifications for hosts and DJs who linked the bot are sent through Telegram and may include the text of a review, a booking request or changes in a form. Partners are told which plan was bought through their link and the amount credited, without the buyer’s data. Songs are searched in the Deezer and Apple catalogues: our server sends them only the search text, and your browser loads cover images from their servers.']],
        ['5. Retention', ['Account data is kept while the account exists. You can ask us to delete your account at the address below.', 'Guest questionnaires (name, selfie, fact) are deleted automatically 7 days after the event. In a game without an event they disappear within a day.', 'Requested songs, dedications and votes are deleted when the DJ ends the evening, or automatically within a day. The DJ can delete reviews and booking requests at any time, and they are deleted automatically after 12 months. The DJ can delete a music form at any time; otherwise it is deleted 12 months after the event. Audio files uploaded to it are deleted 30 days after the event. A copy may remain in database backups for some time.']],
        ['6. Your rights', ['You can request access to, correction or deletion of your data by writing to our support address.']],
        ['7. Security', ['Connections use HTTPS, passwords are stored as hashes, and sessions are time-limited. No system is perfectly secure, so please use a unique password.']],
        ['8. Contact', []],
      ],
    },
  },
}

export function ContactButtons({ lang = 'uk', subject }) {
  const mail = `mailto:${siteInfo.supportEmail}${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`
  return (
    <div className="contact-buttons">
      <a className="contact-button" href={mail}>{lang === 'uk' ? 'Написати на пошту' : 'Email us'}</a>
      <a className="contact-button telegram" href={`https://t.me/${siteInfo.telegram}`} target="_blank" rel="noopener noreferrer">
        {lang === 'uk' ? 'Написати в Telegram' : 'Message on Telegram'}
      </a>
    </div>
  )
}

function Contact({ lang, withSeller }) {
  const [s, setSeller] = useState(null)
  useEffect(() => {
    if (withSeller) api('/api/seller').then((r) => setSeller(r.ok ? r.data.seller : {}))
  }, [withSeller])
  const missing = lang === 'uk' ? 'буде додано' : 'to be added'
  return (
    <>
      <p>{lang === 'uk' ? 'Електронна пошта: ' : 'Email: '}<a href={`mailto:${siteInfo.supportEmail}`}>{siteInfo.supportEmail}</a></p>
      <p>Telegram: <a href={`https://t.me/${siteInfo.telegram}`} target="_blank" rel="noopener noreferrer">@{siteInfo.telegram}</a></p>
      {withSeller && s && (
        <>
          <p>{lang === 'uk' ? 'Продавець: ' : 'Seller: '}{s.name || missing}</p>
          {s.taxId ? <p>{lang === 'uk' ? 'Код: ' : 'Tax ID: '}{s.taxId}</p> : null}
          {s.address ? <p>{lang === 'uk' ? 'Адреса: ' : 'Address: '}{s.address}</p> : null}
        </>
      )}
    </>
  )
}

export function LegalPage({ kind }) {
  const [lang, setLang] = useState(() => {
    try { return localStorage.getItem('funhost-lang') === 'en' ? 'en' : 'uk' } catch { return 'uk' }
  })
  const t = L[lang]
  const page = t[kind]
  function switchLang() {
    const next = lang === 'uk' ? 'en' : 'uk'
    setLang(next)
    try { localStorage.setItem('funhost-lang', next) } catch { /* Storage may be unavailable. */ }
  }
  return (
    <main className="cabinet legal">
      <span className="eyebrow">{siteInfo.name}</span>
      <h1>{page.title}</h1>
      <p className="page-intro">{page.intro}</p>
      <button type="button" className="nav-button" onClick={switchLang}>{t.toggle}</button>
      {kind !== 'support' && <p className="legal-date">{t.updated}: {siteInfo.updated}</p>}
      {page.sections.map(([heading, paragraphs]) => (
        <section key={heading} className="legal-section">
          <h2>{heading}</h2>
          {paragraphs.length === 0 ? <Contact lang={lang} withSeller={kind === 'terms'} /> : paragraphs.map((text) => (
            text === '@buttons' ? <div key={text}><ContactButtons lang={lang} /><p>{lang === 'uk' ? 'Пишіть у зручний для вас спосіб, відповімо якнайшвидше.' : 'Write in whichever way suits you and we will reply as soon as we can.'}</p></div>
              : text.startsWith('> ') ? <blockquote key={text} className="legal-form">{text.split('\n').map((line) => <span key={line}>{line.replace(/^> /, '')}</span>)}</blockquote>
              : <p key={text}>{text}</p>
          ))}
        </section>
      ))}
      <nav className="legal-links" aria-label="Legal">
        <a href="#support">{L[lang].support.title}</a> · <a href="#terms">{L[lang].terms.title}</a> · <a href="#privacy">{L[lang].privacy.title}</a>
      </nav>
    </main>
  )
}
