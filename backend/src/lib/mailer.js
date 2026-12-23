const { Resend } = require("resend");

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

function layout(title, name, text, url, button) {
  return `<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px">
  <h2 style="margin:0 0 16px">${escapeHtml(title)}</h2>
  <p>Привіт, ${escapeHtml(name)}!</p>
  <p>${escapeHtml(text)}</p>
  <p><a href="${escapeHtml(url)}" style="display:inline-block;background:#885cf2;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:700">${escapeHtml(button)}</a></p>
  <p style="color:#777;font-size:13px">Якщо кнопка не працює, скопіюйте посилання в браузер:<br>${escapeHtml(url)}</p>
</div>`;
}

// Without RESEND_API_KEY the links are printed to the console (handy for local development).
function createMailer({ apiKey, from, frontendUrl }) {
  const resend = apiKey ? new Resend(apiKey) : null;
  const base = frontendUrl.replace(/\/$/, "");

  async function send(to, subject, html, devLink) {
    if (!resend) {
      console.log(`[mail:dev] To: ${to} | ${subject} | ${devLink}`);
      return;
    }
    const { error } = await resend.emails.send({ from, to, subject, html });
    if (error) throw new Error(`Resend error: ${error.message}`);
  }

  // Лист без кнопки: просто повідомлення про подію в акаунті.
  const notice = (title, name, text) => `<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px">
  <h2 style="margin:0 0 16px">${escapeHtml(title)}</h2>
  <p>Привіт, ${escapeHtml(name)}!</p>
  <p>${escapeHtml(text)}</p>
  <p style="color:#777;font-size:13px">Якщо це були не ви, негайно змініть пароль на сайті (кнопка «Забули пароль?») і напишіть нам на support@funhost.app.</p>
</div>`;

  return {
    sendEmailChangeConfirm(to, name, token) {
      const url = `${base}/#confirm-email?token=${token}`;
      return send(to, "Підтвердіть нову пошту — Event Space",
        layout("Підтвердження нової пошти", name, "Натисніть кнопку, щоб підтвердити цю адресу як нову пошту акаунта Event Space. Посилання діє 1 годину.", url, "Підтвердити нову пошту"), url);
    },
    sendEmailChangeNotice(to, name, newEmail, done) {
      return send(to, done ? "Пошту акаунта змінено — Event Space" : "Запит на зміну пошти — Event Space",
        notice(done ? "Пошту акаунта змінено" : "Запит на зміну пошти", name,
          done ? `Пошту вашого акаунта Event Space змінено на ${newEmail}. Увійти тепер можна лише з новою адресою.`
            : `Хтось (ймовірно, ви) попросив змінити пошту акаунта Event Space на ${newEmail}. Зміна відбудеться лише після підтвердження на новій адресі.`), "(notice)");
    },
    sendPasswordChanged(to, name) {
      return send(to, "Пароль змінено — Event Space", notice("Пароль змінено", name, "Пароль вашого акаунта Event Space щойно змінено."), "(notice)");
    },
    sendPaymentReceipt(to, name, { plan, amountUah, note }) {
      const url = `${base}/#games`;
      return send(to, "Оплату отримано — Event Space",
        layout("Доступ відкрито", name, `Ми отримали оплату ${amountUah} грн за тариф «${plan}». ${note} Оплачуючи, ви попросили розпочати надання послуги негайно. Умови відмови й повернення коштів: ${base}/#terms`, url, "Запустити гру"), url);
    },
    sendVerification(to, name, token, plan) {
      const url = `${base}/#verify-email?token=${token}${plan ? `&plan=${plan}` : ""}`;
      return send(to, "Підтвердіть електронну пошту — Event Space",
        layout("Підтвердження пошти", name, "Натисніть кнопку, щоб підтвердити адресу та завершити реєстрацію. Посилання діє 24 години.", url, "Підтвердити пошту"), url);
    },
    sendPasswordReset(to, name, token, plan) {
      const url = `${base}/#reset-password?token=${token}${plan ? `&plan=${plan}` : ""}`;
      return send(to, "Відновлення пароля — Event Space",
        layout("Відновлення пароля", name, "Натисніть кнопку, щоб створити новий пароль. Посилання діє 1 годину. Якщо це були не ви, просто проігноруйте лист.", url, "Створити новий пароль"), url);
    },
  };
}

module.exports = { createMailer };
