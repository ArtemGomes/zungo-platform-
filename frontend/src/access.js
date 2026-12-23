// Оплачений доступ: активний, ще не початий «день» або адміністратор.
export const hasPaidAccess = (user) => Boolean(user && (user.isAdmin || user.access?.active || user.access?.pendingDayPasses > 0))

// Тарифи в тому ж порядку, що й на сторінці цін.
export const PLAN_KINDS = ['DAY', 'WEEK', 'MONTH', 'YEAR']
