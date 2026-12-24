# Переезд трекера на сервер Ubuntu

Ветка `ubuntu-server`. Адрес `tracker.turonproject.uz`, ссылки клиентов и приложение на телефоне
не меняются. Пароли, ключи и архив с данными в чат и в git не отправлять.

## Какой сервер
Ubuntu 24.04, x86-64, 2 ядра, **2 ГБ памяти**, 40 ГБ SSD, дата-центр в Узбекистане. Вход по SSH-ключу.
Выбран Eskiz VPS 2 (ещё не куплен).

Как трекер помещается в 2 ГБ: сам он занимает 150–320 МБ; Chrome и распознавание сканов работают по одному;
`install.sh` добавляет 2 ГБ подкачки; служба ограничена 1100 МБ, сборка — 1300 МБ. На время сборки при
обновлении трекер останавливается. Сборки разных сайтов одновременно не запускать.

## 1. Проверить доступ к my.gov.uz (до оплаты на год)
```bash
sudo apt-get update && sudo apt-get install -y git curl
sudo git clone -b ubuntu-server https://github.com/utkirov/mygov-tracker.git /opt/mygov-tracker
bash /opt/mygov-tracker/deploy/check-mygov.sh
```
Все строки должны быть «отвечает». Если `oldmy.gov.uz` недоступен, этот сервер не подходит.
Если репозиторий закрытый — сначала добавить на GitHub ключ сервера (Settings → Deploy keys, только чтение).

## 2. Установить
```bash
sudo bash /opt/mygov-tracker/deploy/install.sh
```
Ставит Node 24, Chrome (скриншоты), tesseract (сканы PDF), cloudflared, rclone; собирает трекер; создаёт
службу `mygov-tracker`; закрывает файрволом всё, кроме SSH. Трекер слушает только `127.0.0.1:3040`.

## 3. Пробная копия
На ПК, в папке ветки (живой трекер продолжает работать):
```bash
node scripts/pack-for-server.mjs --from D:\utkirov\work\2026\AI\crm-invoices\.worktrees\codex-local-no-supabase --test
scp data/server-pack/tracker-data-test.tar.gz ПОЛЬЗОВАТЕЛЬ@СЕРВЕР:
```
На сервере:
```bash
sudo bash /opt/mygov-tracker/deploy/import-data.sh ~/tracker-data-test.tar.gz
```
В пробной копии отключены Telegram-бот, пуши и автопроверка, с живым трекером она не спорит.
Посмотреть её с ПК: `ssh -L 3041:127.0.0.1:3040 ПОЛЬЗОВАТЕЛЬ@СЕРВЕР`, затем http://localhost:3041 (вход обычным паролем трекера).
Проверить: доска, карточка, «Проверить сейчас» на одном заявлении, загрузка PDF, скриншот.

## 4. Копии базы в облако
На сервере нет папки Google Drive, поэтому копии отправляет rclone. Доступ к Google даёт владелец:
```bash
sudo -u tracker env HOME=/var/lib/tracker rclone config
```
Имя подключения `gdrive`, тип `drive`, права `drive.file`. Затем в `/opt/mygov-tracker/.env.local` строка
`BACKUP_REMOTE=gdrive:mygov-backup`. Без неё копии (03:00) лежат только на сервере, в
`/var/backups/mygov-tracker`. Об ошибке отправки трекер пишет в Telegram. Файл `.env.local` приходит
из архива, поэтому после шага 5 строку нужно добавить снова.

## 5. Переключение (перерыв до получаса)
1. На ПК остановить трекер и его автозапуск. **Два трекера сразу включать нельзя**: двойные проверки и спор за бота.
   ```powershell
   cd D:\utkirov\work\2026\AI\crm-invoices\.worktrees\codex-local-no-supabase
   npm.cmd run autostart:remove
   taskkill /PID (Get-Content data\supervisor.pid) /T /F
   ```
2. Собрать архив: та же команда, что в шаге 3, но без `--test`. Скопировать `tracker-data.tar.gz` и выполнить
   `import-data.sh` с ним. Добавить `BACKUP_REMOTE`, затем `sudo systemctl restart mygov-tracker`.
3. Cloudflare (делает владелец): создать **новый** туннель и выполнить на сервере показанную команду
   `cloudflared service install …`. У старого туннеля удалить только маршрут `tracker.turonproject.uz`,
   добавить его новому: `http://localhost:3040`. Маршруты `turonproject.uz` и `finance.turonproject.uz` не трогать.
4. Проверить: вход на сайте, вход и пуш в приложении, ссылка клиента, `/start` у бота.
5. Удалить архивы `tracker-data*.tar.gz` на ПК и на сервере.

**Вернуться назад:** `sudo systemctl disable --now mygov-tracker`, маршрут вернуть старому туннелю, на ПК
`npm.cmd run autostart` и `node scripts/background-server.mjs`. Данные ПК остаются на месте; изменения,
сделанные уже на сервере, туда не попадут.

## Каждый день
| Что | Команда |
|---|---|
| Состояние | `systemctl status mygov-tracker` |
| Перезапуск | `sudo systemctl restart mygov-tracker` |
| Лог | `tail -f /opt/mygov-tracker/logs/server.log` |
| Новая версия | `sudo bash /opt/mygov-tracker/deploy/update.sh` (не запустилась — вернётся прежняя) |
| Забыт пароль | `cd /opt/mygov-tracker && sudo -u tracker node scripts/reset-password.mjs utkirov`, затем перезапуск |

В офисной сети вход без пароля больше не работает: сервер доступен только через домен.

## Другие сайты на этом сервере (лендинг, затем ERP)
Каждый сайт — отдельный пользователь, папка в `/opt`, служба systemd со своим `MemoryMax`, порт только на
`127.0.0.1`; наружу — маршрутом в туннеле. Трекер требует вход и от программ этого сервера
(`REQUIRE_LOGIN=1` в службе): взломанный сосед не попадёт в него без пароля. Не отключать.
