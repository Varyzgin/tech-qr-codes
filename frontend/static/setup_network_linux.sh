#!/bin/bash
set -euo pipefail
if (( EUID != 0 )); then echo 'Запустите скрипт через sudo.' >&2; exit 1; fi
nmcli device status
read -r -p 'Сетевой интерфейс [enp4s0]: ' IFACE
IFACE=${IFACE:-enp4s0}
read -r -p 'Назначенный IP-адрес (192.168.220.x): ' IP
if [[ ! $IP =~ ^192\.168\.220\.([0-9]{1,3})$ ]] || (( 10#${BASH_REMATCH[1]:-0} < 1 || 10#${BASH_REMATCH[1]:-0} > 254 )); then echo 'Некорректный IP-адрес.' >&2; exit 1; fi
CON=$(nmcli -g GENERAL.CONNECTION device show "$IFACE")
if [[ -z $CON || $CON == -- ]]; then echo 'У интерфейса нет активного профиля NetworkManager.' >&2; exit 1; fi
nmcli connection modify "$CON" ipv4.method manual ipv4.addresses "$IP/16" ipv4.gateway '192.168.220.252' ipv4.dns '192.168.1.2' ipv4.routes '172.16.0.0/16 192.168.220.1' ipv4.ignore-auto-dns yes ipv4.ignore-auto-routes yes
nmcli device reapply "$IFACE"
echo 'Настройки применены.'
