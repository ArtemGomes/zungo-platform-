// Оплачений доступ: активний, ще не початий «день» або адміністратор.
export const hasPaidAccess = (user) => Boolean(user && (user.isAdmin || user.access?.active || user.access?.pendingDayPasses > 0))
