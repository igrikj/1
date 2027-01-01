#!/usr/bin/env bash
# Removes what setup.sh created, and nothing else. DNS records stay.
set -euo pipefail
DIR=/etc/carscreen
[ "$(id -u)" = 0 ] || { echo "Запустите через sudo"; exit 1; }
[ -f "$DIR/installed-by-carscreen" ] || { echo "Здесь ничего не установлено: нет метки в $DIR"; exit 1; }
for unit in carscreen-renew.timer carscreen-renew.service carscreen-cert.service; do
  if [ -e "/etc/systemd/system/$unit" ]; then
    systemctl disable --now "$unit" >/dev/null 2>&1 || systemctl stop "$unit" || true
    rm -f "/etc/systemd/system/$unit"
  fi
done
systemctl daemon-reload
rm -f /usr/local/bin/carscreen-lego
for try in 1 2 3 4 5 6; do # its last process may need a moment to end
  if ! id carscreen >/dev/null 2>&1 || userdel carscreen 2>/dev/null; then break; fi
  [ "$try" != 6 ] || { echo "Пользователь carscreen ещё занят. Запустите ./uninstall.sh ещё раз через минуту"; exit 1; }
  sleep 2
done
rm -rf /etc/carscreen
echo "Удалено. Остались только эта папка со скриптами и config.env и записи car и cert в DNS."
echo "Ключ API отзовите в Hetzner Console."
