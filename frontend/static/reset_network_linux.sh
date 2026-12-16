#!/bin/bash
set -euo pipefail
if (( EUID != 0 )); then echo 'Запустите скрипт через sudo.' >&2; exit 1; fi
nmcli device status
read -r -p 'Сетевой интерфейс [enp4s0]: ' IFACE
IFACE=${IFACE:-enp4s0}
OLD=$(nmcli -g GENERAL.CONNECTION device show "$IFACE")
nmcli device disconnect "$IFACE"
if [[ -n $OLD && $OLD != -- ]]; then nmcli connection delete "$OLD"; fi
ip -4 addr flush dev "$IFACE"
ip -4 route flush dev "$IFACE"
ip neigh flush dev "$IFACE"
echo '===== IP ====='
ip -4 addr show "$IFACE"
echo '===== Маршруты ====='
ip -4 route
echo '===== Активные подключения ====='
nmcli connection show --active
