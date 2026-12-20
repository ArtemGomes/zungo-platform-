// Тема оформлення всього сайту. Зберігається в журналі (AuditLog): остання зміна перемагає, міграція БД не потрібна.
const SITE_THEMES = ["default", "newyear"];
const ACTION = "admin.site_theme";

async function getSiteTheme(prisma) {
  try {
    const row = await prisma.auditLog.findFirst({ where: { action: ACTION }, orderBy: { createdAt: "desc" } });
    const t = row && row.metadata && row.metadata.theme;
    return SITE_THEMES.includes(t) ? t : "default";
  } catch { return "default"; }
}
async function setSiteTheme(prisma, theme, userId, email) {
  await prisma.auditLog.create({ data: { userId, action: ACTION, metadata: { theme, by: email } } });
}
module.exports = { SITE_THEMES, getSiteTheme, setSiteTheme };
