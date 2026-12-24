#!/usr/bin/env bash
# New version from git: stop, build, start. If the build or the start fails, the
# previous version comes back.
#   sudo bash /opt/mygov-tracker/deploy/update.sh
set -uo pipefail

APP=/opt/mygov-tracker
# The same Node as in the service (see install.sh).
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
[ "$(id -u)" = 0 ] || { echo "Запустите через sudo"; exit 1; }
as_tracker() { runuser -u tracker -- env HOME=/var/lib/tracker bash -c "cd $APP && $1"; }
build() { as_tracker "npm ci --no-audit --no-fund && npm run build"; }
start() {
  install -m 644 "$APP/deploy/mygov-tracker.service" /etc/systemd/system/mygov-tracker.service
  systemctl daemon-reload
  systemctl start mygov-tracker
  for _ in $(seq 1 60); do
    curl -fs -m 5 -o /dev/null http://127.0.0.1:3040/api/health && return 0
    sleep 2
  done
  return 1
}

previous=$(as_tracker "git rev-parse HEAD")
as_tracker "git fetch -q && git merge --ff-only -q @{u}" || { echo "Не удалось получить новую версию, ничего не изменено"; exit 1; }
current=$(as_tracker "git rev-parse HEAD")
[ "$previous" = "$current" ] && { echo "Новой версии нет"; exit 0; }

echo "Обновляю ${previous:0:7} -> ${current:0:7}"
systemctl stop mygov-tracker
if build && start; then echo "Готово"; exit 0; fi

echo "Новая версия не запустилась, возвращаю ${previous:0:7}"
systemctl stop mygov-tracker
as_tracker "git reset -q --hard $previous"
if build && start; then echo "Прежняя версия работает"; else echo "ВНИМАНИЕ: трекер не запущен, см. $APP/logs/server.log"; fi
exit 1
