#!/usr/bin/env bash
# Puts an archive made by scripts/pack-for-server.mjs into place and starts the
# tracker. The data that was here is kept next to it, never deleted.
#   sudo bash /opt/mygov-tracker/deploy/import-data.sh /root/tracker-data.tar.gz
set -euo pipefail

APP=/opt/mygov-tracker
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
ARCHIVE=${1:?Укажите архив: import-data.sh <tracker-data.tar.gz>}
[ "$(id -u)" = 0 ] || { echo "Запустите через sudo"; exit 1; }
[ -f "$ARCHIVE" ] || { echo "Нет файла $ARCHIVE"; exit 1; }

work=$(mktemp -d "$APP/.import-XXXXXX")
trap 'rm -rf "$work"' EXIT
tar -xzf "$ARCHIVE" -C "$work" --no-same-owner
[ -f "$work/data/local-db.sqlite" ] && [ -f "$work/env.local" ] || { echo "Это не архив трекера"; exit 1; }
(cd "$APP" && node -e '
  const db = require("better-sqlite3")(process.argv[1], { readonly: true });
  const ok = db.pragma("integrity_check", { simple: true });
  if (ok !== "ok") { console.error("База повреждена:", ok); process.exit(1); }
  console.log("База цела, заявлений:", db.prepare("select count(*) n from applications").get().n);
' "$work/data/local-db.sqlite")

systemctl stop mygov-tracker 2>/dev/null || true
stamp=$(date +%Y%m%d-%H%M%S)
if [ -f "$APP/data/local-db.sqlite" ]; then
  mv "$APP/data" "$APP/data.before-$stamp"
  echo "Прежние данные: $APP/data.before-$stamp"
fi
if [ -f "$APP/.env.local" ]; then mv "$APP/.env.local" "$APP/.env.local.before-$stamp"; fi
install -d "$APP/data"
cp -a "$work/data/." "$APP/data/"
cp "$work/env.local" "$APP/.env.local"
chown -R tracker:tracker "$APP/data" "$APP/.env.local"
chmod 700 "$APP/data"
chmod 600 "$APP/.env.local"

systemctl enable --now mygov-tracker
for _ in $(seq 1 60); do
  if curl -fs -m 5 -o /dev/null http://127.0.0.1:3040/api/health; then
    echo "Трекер работает: http://127.0.0.1:3040"
    exit 0
  fi
  sleep 2
done
echo "Не ответил за 2 минуты. Смотрите: tail -50 $APP/logs/server.log"
exit 1
