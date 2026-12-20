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

  return {
    sendVerification(to, name, token) {
      const url = `${base}/#verify-email?token=${token}`;
      return send(to, "Підтвердіть електронну пошту — FunHost",
        layout("Підтвердження пошти", name, "Натисніть кнопку, щоб підтвердити адресу та завершити реєстрацію. Посилання діє 24 години.", url, "Підтвердити пошту"), url);
    },
    sendPasswordReset(to, name, token) {
      const url = `${base}/#reset-password?token=${token}`;
      return send(to, "Відновлення пароля — FunHost",
        layout("Відновлення пароля", name, "Натисніть кнопку, щоб створити новий пароль. Посилання діє 1 годину. Якщо це були не ви, просто проігноруйте лист.", url, "Створити новий пароль"), url);
    },
  };
}

module.exports = { createMailer };
