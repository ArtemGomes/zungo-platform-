#!/usr/bin/env bash
# Резервна копія бази Event Space у файл. Запуск (з кореня проєкту):
#   LIVE_DATABASE_URL='postgresql://...' ./scripts/backup-db.sh
# Рядок підключення беріть із Neon (гілка live) і НІКОЛИ не вставляйте в чат чи в git.
set -euo pipefail

if [ -z "${LIVE_DATABASE_URL:-}" ]; then
  echo "Потрібна змінна LIVE_DATABASE_URL (рядок підключення до гілки live у Neon)." >&2
  exit 1
fi
if ! command -v pg_dump >/dev/null 2>&1; then
  echo "pg_dump не знайдено. Встановіть: brew install postgresql@17" >&2
  exit 1
fi

DIR="${BACKUP_DIR:-$HOME/FunHost-backups}"
mkdir -p "$DIR"
FILE="$DIR/funhost-$(date +%Y-%m-%d_%H%M).dump"

# Формат custom (-Fc): стиснутий, відновлюється через pg_restore. Без прав власника, щоб відновлювалось де завгодно.
pg_dump "$LIVE_DATABASE_URL" -Fc --no-owner --no-privileges -f "$FILE"
chmod 600 "$FILE"
echo "Готово: $FILE ($(du -h "$FILE" | cut -f1))"

# Лишаємо 30 останніх копій.
ls -1t "$DIR"/funhost-*.dump 2>/dev/null | tail -n +31 | while read -r old; do rm -f "$old"; done
