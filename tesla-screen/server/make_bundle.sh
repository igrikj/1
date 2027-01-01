#!/usr/bin/env bash
# Joins the key and the certificate into the single file that the phone expects.
set -euo pipefail
DIR=/etc/carscreen
. "$DIR/hosts.env"
umask 077
new=$(mktemp "$DIR/bundle.XXXXXX")
openssl pkcs8 -topk8 -nocrypt -in "$DIR/lego/certificates/$CAR_HOST.key" > "$new"
cat "$DIR/lego/certificates/$CAR_HOST.crt" >> "$new"
chown carscreen:carscreen "$new"
mv "$new" "$DIR/bundle.pem"
if systemctl is-active --quiet carscreen-cert; then systemctl restart carscreen-cert; fi
