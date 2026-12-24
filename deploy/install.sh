#!/usr/bin/env bash
# Prepares a clean Ubuntu 24.04 server for the tracker. Safe to run again.
#   sudo git clone -b ubuntu-server https://github.com/utkirov/mygov-tracker.git /opt/mygov-tracker
#   sudo bash /opt/mygov-tracker/deploy/install.sh
# Nothing is started here: the data comes later (deploy/import-data.sh).
set -euo pipefail

APP=/opt/mygov-tracker
BACKUPS=/var/backups/mygov-tracker
[ "$(id -u)" = 0 ] || { echo "Запустите через sudo"; exit 1; }
[ -f "$APP/server.mjs" ] || { echo "Код должен лежать в $APP"; exit 1; }
[ "$(dpkg --print-architecture)" = amd64 ] || { echo "Нужен сервер x86-64 (Google Chrome для ARM нет)"; exit 1; }
export DEBIAN_FRONTEND=noninteractive
# The service runs /usr/bin/node; native modules must be built for exactly that one.
export PATH=/usr/sbin:/usr/bin:/sbin:/bin

# A 2 GB server needs swap for the build and for Chrome. An existing one is kept.
if [ "$(awk '/^SwapTotal/{print $2}' /proc/meminfo)" -lt 1500000 ] && [ ! -e /swapfile-tracker ]; then
  echo "== Файл подкачки 2 ГБ"
  dd if=/dev/zero of=/swapfile-tracker bs=1M count=2048 status=none
  chmod 600 /swapfile-tracker
  mkswap /swapfile-tracker >/dev/null
  swapon /swapfile-tracker
  echo '/swapfile-tracker none swap sw 0 0' >> /etc/fstab
  echo 'vm.swappiness=10' > /etc/sysctl.d/60-tracker-swap.conf
  sysctl -q -p /etc/sysctl.d/60-tracker-swap.conf
fi

echo "== 1/6 Программы"
apt-get update -q
apt-get install -y -q ca-certificates curl gnupg git build-essential python3 ufw rclone \
  poppler-utils tesseract-ocr tesseract-ocr-rus tesseract-ocr-uzb fonts-liberation fonts-noto-core
install -d -m 755 /etc/apt/keyrings
curl -fsSL https://deb.nodesource.com/gpgkey/nodesource.gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_24.x nodistro main" > /etc/apt/sources.list.d/nodesource.list
curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg -o /etc/apt/keyrings/cloudflare-main.gpg
echo "deb [signed-by=/etc/apt/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main" > /etc/apt/sources.list.d/cloudflared.list
apt-get update -q
apt-get install -y -q nodejs cloudflared
if ! command -v google-chrome-stable >/dev/null; then
  deb=$(mktemp --suffix=.deb)
  curl -fsSL https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb -o "$deb"
  chmod 644 "$deb"
  apt-get install -y -q "$deb"
  rm -f "$deb"
fi

echo "== 2/6 Пользователь и папки"
id tracker >/dev/null 2>&1 || useradd --system --create-home --home-dir /var/lib/tracker --shell /usr/sbin/nologin tracker
install -d -o tracker -g tracker -m 700 "$BACKUPS"
install -d -o tracker -g tracker "$APP/data" "$APP/logs"
chown -R tracker:tracker "$APP"

echo "== 3/6 Сборка"
bash "$APP/deploy/build.sh"

echo "== 4/6 Служба"
install -m 644 "$APP/deploy/mygov-tracker.service" /etc/systemd/system/mygov-tracker.service
systemctl daemon-reload

echo "== 5/6 Файрвол: снаружи только SSH"
ufw allow OpenSSH >/dev/null
ufw --force enable >/dev/null

echo "== 6/6 Доступ к my.gov.uz"
bash "$APP/deploy/check-mygov.sh" || true

echo
echo "Готово. Дальше — docs/UBUNTU.md, шаг «Перенести данные»."
