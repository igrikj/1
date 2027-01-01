#!/usr/bin/env bash
# Called by lego as: present|cleanup <name.> <value>. Used when there is no DNS key.
out=/dev/tty; { : > "$out"; } 2>/dev/null || out=/dev/stderr
case "$1" in
  present) printf '\n  Тип:       TXT\n  Имя:       %s\n  Значение:  %s\n\n  Жду эту запись…\n' "${2%.}" "$3" >> "$out";;
  cleanup) printf '  Проверка закончена: %s\n' "${2%.}" >> "$out";;
esac
