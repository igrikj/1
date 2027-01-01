#!/usr/bin/env bash
# Gets a Let's Encrypt certificate for the car's host name and serves it to the phone.
# Uses its own port and folder, so a web server already running here is not touched. Safe to run again.
set -euo pipefail
cd "$(dirname "$0")"

CAR_ADDRESS=100.99.7.7 # equal to AddressVpn.ADDRESS in the app
LEGO_VERSION=4.35.2
DIR=/etc/carscreen

[ "$(id -u)" = 0 ] || { echo "Запустите через sudo"; exit 1; }
[ -f config.env ] || { echo "Сначала: cp config.example.env config.env — и заполните его"; exit 1; }
set -a; . ./config.env; set +a
for name in CAR_HOST CERT_HOST CERT_PORT ACME_EMAIL DNS_PROVIDER; do
  [ -n "${!name:-}" ] || { echo "В config.env не заполнено: $name"; exit 1; }
done
case "$CAR_HOST$CERT_HOST$ACME_EMAIL" in *example.com*) echo "В config.env остались адреса example.com"; exit 1;; esac
for tool in curl openssl python3 tar; do
  command -v "$tool" >/dev/null || { echo "Не хватает программы: $tool"; exit 1; }
done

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
install -m 755 make_bundle.sh serve_bundle.py "$DIR/"
if [ ! -s "$DIR/token" ]; then
  (umask 077; openssl rand -hex 24 > "$DIR/token")
fi
chown carscreen:carscreen "$DIR/token"

echo "3/4 Сертификат"
lego=(/usr/local/bin/carscreen-lego --accept-tos --email "$ACME_EMAIL" --dns "$DNS_PROVIDER"
  --domains "$CAR_HOST" --domains "$CERT_HOST" --path "$DIR/lego")
if [ -f "$DIR/lego/certificates/$CAR_HOST.crt" ]; then
  "${lego[@]}" renew --days 30 --no-random-sleep
else
  "${lego[@]}" run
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

[Install]
WantedBy=multi-user.target
UNIT
cat > /etc/systemd/system/carscreen-renew.service <<UNIT
[Unit]
Description=Renew the car screen certificate

[Service]
Type=oneshot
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
systemctl enable --now carscreen-renew.timer >/dev/null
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
line="carscreen|$CAR_HOST|https://$CERT_HOST:$CERT_PORT/bundle|$(cat "$DIR/token")"
echo
echo "Строка настройки для телефона. Это пароль: никому её не отправляйте."
echo "$line"
if command -v qrencode >/dev/null; then qrencode -t ansiutf8 "$line"; fi
