#!/usr/bin/env bash
# Gets a Let's Encrypt certificate for the car's host name and serves it to the phone.
# Made for a server that already runs other projects: it has its own folder, user, port and services, installs
# no packages and stops before the first change if any of these names is taken. Safe to run again.
#   ./setup.sh --check      only looks, changes nothing
#   ./uninstall.sh          removes everything this script created
set -euo pipefail
cd "$(dirname "$0")"

CAR_ADDRESS=100.99.7.7 # equal to AddressVpn.ADDRESS in the app
LEGO_VERSION=4.35.2
DIR=/etc/carscreen
DEFAULT_PORT=29443
RENEW_DAYS=30

UNITS=(carscreen-cert.service carscreen-renew.service carscreen-renew.timer)

stop() { echo "Остановлено, на сервере ничего не изменено: $1"; exit 1; }
port_free() {
  python3 -c 'import socket,sys
s = socket.socket(); s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1); s.bind(("", int(sys.argv[1])))' "$1" 2>/dev/null
}

[ "$(id -u)" = 0 ] || stop "запустите через sudo"
for tool in curl openssl python3 tar systemctl useradd sha256sum; do
  command -v "$tool" >/dev/null || stop "не хватает программы $tool. Сам скрипт ничего не устанавливает"
done
# The first installation leaves this mark; without it, anything with our names belongs to somebody else.
if [ ! -f "$DIR/installed-by-carscreen" ]; then
  [ ! -e "$DIR" ] || stop "папка $DIR уже существует"
  [ ! -e /usr/local/bin/carscreen-lego ] || stop "файл /usr/local/bin/carscreen-lego уже существует"
  ! id carscreen >/dev/null 2>&1 || stop "пользователь carscreen уже существует"
  for unit in "${UNITS[@]}"; do
    [ ! -e "/etc/systemd/system/$unit" ] || stop "служба $unit уже существует"
  done
fi

if [ "${1:-}" = --check ]; then
  port=$DEFAULT_PORT
  [ ! -f config.env ] || port=$(. ./config.env; echo "${CERT_PORT:-$DEFAULT_PORT}")
  if systemctl is-active --quiet carscreen-cert; then echo "Порт $port: служба уже установлена и работает"
  elif port_free "$port"; then echo "Порт $port: свободен"
  else stop "порт $port занят другой программой. Укажите другой в config.env"; fi
  cat <<TEXT
Совпадений с другими проектами нет. Установка создаст только это:
  папку        $DIR
  программу    /usr/local/bin/carscreen-lego
  пользователя carscreen (без входа)
  службы       ${UNITS[*]}
  порт         $port/tcp
Пакеты, Docker, nginx, базы, файрвол и чужие файлы не меняются. Проверка ничего не изменила.
TEXT
  exit 0
fi

if [ ! -f config.env ]; then
  read -rp "Домен (например mysite.com): " domain
  read -rp "Почта для Let's Encrypt: " email
  read -rsp "Ключ API Hetzner (не виден при вставке; нет ключа — просто Enter): " key; echo
  [[ "$domain" =~ ^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]] || stop "домен записан неверно"
  [[ "$email" =~ ^[^[:space:]\'\"\$\`]+@[A-Za-z0-9.-]+$ ]] || stop "почта записана неверно"
  [[ "$key" =~ ^[A-Za-z0-9_-]*$ ]] || stop "ключ записан неверно"
  provider=hetzner; [ -n "$key" ] || provider=manual
  (umask 077; printf '%s\n' "CAR_HOST=car.$domain" "CERT_HOST=cert.$domain" "CERT_PORT=$DEFAULT_PORT" \
    "ACME_EMAIL=$email" "DNS_PROVIDER=$provider" "HETZNER_API_TOKEN=$key" > config.env)
fi
set -a; . ./config.env; set +a
for name in CAR_HOST CERT_HOST CERT_PORT ACME_EMAIL DNS_PROVIDER; do
  [ -n "${!name:-}" ] || stop "в config.env не заполнено $name"
done
case "$CAR_HOST$CERT_HOST$ACME_EMAIL" in *example.com*) stop "в config.env остались адреса example.com";; esac
if ! systemctl is-active --quiet carscreen-cert; then
  port_free "$CERT_PORT" || stop "порт $CERT_PORT занят другой программой. Укажите другой в config.env"
fi

install -d -m 750 "$DIR"
touch "$DIR/installed-by-carscreen"

echo "1/4 Программа lego"
if ! /usr/local/bin/carscreen-lego --version 2>/dev/null | grep -q "$LEGO_VERSION"; then
  case "$(uname -m)" in x86_64) arch=amd64;; aarch64) arch=arm64;; *) echo "Неизвестный процессор"; exit 1;; esac
  work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
  base=https://github.com/go-acme/lego/releases/download/v$LEGO_VERSION
  file=lego_v${LEGO_VERSION}_linux_$arch.tar.gz
  curl -fsSL -o "$work/$file" "$base/$file"
  curl -fsSL -o "$work/sums" "$base/lego_${LEGO_VERSION}_checksums.txt"
  (cd "$work" && grep " $file\$" sums | sha256sum -c --quiet -)
  tar -xzf "$work/$file" -C "$work" lego
  install -m 755 "$work/lego" /usr/local/bin/carscreen-lego
fi

echo "2/4 Файлы"
id carscreen >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin carscreen
install -d -m 750 -o root -g carscreen "$DIR"
install -m 600 config.env "$DIR/config.env"
printf 'CAR_HOST=%q\n' "$CAR_HOST" > "$DIR/hosts.env"
install -m 755 make_bundle.sh serve_bundle.py show_record.sh "$DIR/"
if [ ! -s "$DIR/token" ]; then
  (umask 077; openssl rand -hex 24 > "$DIR/token")
fi
chown carscreen:carscreen "$DIR/token"

echo "3/4 Сертификат"
provider=$DNS_PROVIDER
if [ "$DNS_PROVIDER" = manual ]; then
  # No key: show_record.sh prints each record and lego waits until the person has added it.
  provider=exec
  export EXEC_PATH=$DIR/show_record.sh EXEC_PROPAGATION_TIMEOUT=1800 EXEC_POLLING_INTERVAL=10 EXEC_SEQUENCE_INTERVAL=1
fi
lego=(/usr/local/bin/carscreen-lego --accept-tos --email "$ACME_EMAIL" --dns "$provider"
  --domains "$CAR_HOST" --domains "$CERT_HOST" --path "$DIR/lego")
run_lego() {
  if [ "$DNS_PROVIDER" = manual ]; then
    echo "Нужно добавить в DNS домена две записи TXT. Они появятся здесь по очереди."
    echo "Добавьте первую и не закрывайте окно: скрипт сам её увидит и покажет вторую. Каждую ждёт до 30 минут."
    echo "Если запись с таким именем осталась с прошлого раза, замените её значение."
    "${lego[@]}" "$@" 2>&1 | sed -u '/\[INFO\]/d'
  else
    "${lego[@]}" "$@"
  fi
}
if [ -f "$DIR/lego/certificates/$CAR_HOST.crt" ]; then
  if openssl x509 -checkend $((RENEW_DAYS * 86400)) -noout -in "$DIR/lego/certificates/$CAR_HOST.crt" >/dev/null; then
    echo "Сертификат ещё свежий, обновлять рано"
  else
    run_lego renew --days "$RENEW_DAYS" --no-random-sleep
  fi
else
  run_lego run
fi
"$DIR/make_bundle.sh"

echo "4/4 Служба и обновление раз в сутки"
cat > /etc/systemd/system/carscreen-cert.service <<UNIT
[Unit]
Description=Certificate for the car screen
After=network-online.target
Wants=network-online.target

[Service]
User=carscreen
Environment=BUNDLE=$DIR/bundle.pem TOKEN_FILE=$DIR/token PORT=$CERT_PORT
ExecStart=/usr/bin/python3 $DIR/serve_bundle.py
Restart=on-failure
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
NoNewPrivileges=yes
MemoryMax=100M
CPUQuota=20%
TasksMax=50

[Install]
WantedBy=multi-user.target
UNIT
cat > /etc/systemd/system/carscreen-renew.service <<UNIT
[Unit]
Description=Renew the car screen certificate

[Service]
Type=oneshot
Nice=10
MemoryMax=300M
EnvironmentFile=$DIR/config.env
ExecStart=/usr/local/bin/carscreen-lego --accept-tos --email \${ACME_EMAIL} --dns \${DNS_PROVIDER} --domains \${CAR_HOST} --domains \${CERT_HOST} --path $DIR/lego renew --days 30 --renew-hook $DIR/make_bundle.sh
UNIT
cat > /etc/systemd/system/carscreen-renew.timer <<UNIT
[Unit]
Description=Renew the car screen certificate daily

[Timer]
OnCalendar=daily
RandomizedDelaySec=2h
Persistent=true

[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
if [ "$DNS_PROVIDER" = manual ]; then
  systemctl disable --now carscreen-renew.timer >/dev/null 2>&1 || true
else
  systemctl enable --now carscreen-renew.timer >/dev/null
fi
systemctl enable carscreen-cert >/dev/null 2>&1
systemctl restart carscreen-cert

echo
seen=$(getent ahostsv4 "$CAR_HOST" | awk 'NR==1{print $1}' || true)
if [ "$seen" != "$CAR_ADDRESS" ]; then
  echo "⚠ Добавьте в DNS A-запись: $CAR_HOST → $CAR_ADDRESS (сейчас: ${seen:-нет})"
fi
if [ -z "$(getent ahostsv4 "$CERT_HOST" || true)" ]; then
  echo "⚠ Добавьте в DNS A-запись: $CERT_HOST → IP этого сервера"
fi
echo "⚠ Откройте порт $CERT_PORT/tcp в Hetzner Firewall и в ufw, если они включены."
if [ "$DNS_PROVIDER" = manual ]; then
  until=$(openssl x509 -enddate -noout -in "$DIR/lego/certificates/$CAR_HOST.crt" | cut -d= -f2)
  echo
  echo "Записи _acme-challenge в DNS больше не нужны, их можно удалить."
  echo "Сертификат работает до $(date -d "$until" +%d.%m.%Y). Сам он не обновится: за 3 недели до этой даты"
  echo "запустите ./setup.sh ещё раз и снова добавьте две записи. Строка для телефона останется той же."
fi
line="carscreen|$CAR_HOST|https://$CERT_HOST:$CERT_PORT/bundle|$(cat "$DIR/token")"
echo
echo "Строка настройки для телефона. Это пароль: никому её не отправляйте."
echo "$line"
if command -v qrencode >/dev/null; then qrencode -t ansiutf8 "$line"; fi
