#!/bin/bash
set -euo pipefail
if (( EUID != 0 )); then echo 'Запустите скрипт через sudo.' >&2; exit 1; fi
nmcli device status
read -r -p 'Сетевой интерфейс [enp4s0]: ' IFACE
IFACE=${IFACE:-enp4s0}
CON=$(nmcli -g GENERAL.CONNECTION device show "$IFACE")
if [[ -z $CON || $CON == -- ]]; then echo 'У интерфейса нет активного профиля NetworkManager.' >&2; exit 1; fi
# Добавляем DNS и маршрут, сохраняя адрес, шлюз и остальные настройки профиля.
nmcli connection modify "$CON" +ipv4.dns '192.168.1.2' +ipv4.routes '172.16.0.0/16 192.168.220.1'
nmcli device reapply "$IFACE"
echo 'Настройки применены.'
