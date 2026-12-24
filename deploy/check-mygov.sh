#!/usr/bin/env bash
# Does my.gov.uz answer this server? Run it first — a foreign address may be blocked.
fail=0
for url in https://oldmy.gov.uz:4433/ru https://my.gov.uz/ru https://api.telegram.org https://fcm.googleapis.com; do
  # Any HTTP answer means the network path works; 000 means it does not.
  code=$(curl -s -o /dev/null -m 25 -w '%{http_code}' "$url")
  if [ "$code" = 000 ]; then
    echo "НЕТ СВЯЗИ  $url"; fail=1
  else
    echo "отвечает   $url (код $code)"
    if [[ "$url" == *oldmy.gov.uz* && "$code" != 200 ]]; then echo "           ожидался код 200 — похоже на блокировку"; fail=1; fi
  fi
done
exit $fail
