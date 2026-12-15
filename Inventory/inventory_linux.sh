#!/bin/bash
# Capture raw system command output. No installed software is queried.
umask 077
if [ "$(id -u)" -ne 0 ]; then printf 'Administrator rights are required. Run: sudo bash %s\n' "$0" >&2; exit 1; fi
COMPUTER_ID="${1:-}"
DESTINATION="${2:-}"
if [ -z "$COMPUTER_ID" ]; then read -r -p 'Computer ID: ' COMPUTER_ID; fi
case "$COMPUTER_ID" in ''|*[!A-Za-z0-9_-]*) echo 'Invalid computer ID' >&2; exit 1 ;; esac
if [ -z "$DESTINATION" ]; then read -r -p 'Destination folder (Enter for current folder): ' DESTINATION; fi
DESTINATION="${DESTINATION:-$PWD}"
OUT=$(mktemp "${TMPDIR:-/tmp}/inventory.XXXXXXXX") || exit 1
export LC_ALL=C
{
 printf 'INVENTORY-RAW 1\nID: %s\nOS: linux\nCollected: %s\n' "$COMPUTER_ID" "$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
 capture() {
   section="$1"; shift
   printf '\n===== BEGIN %s =====\n' "$section"
   if command -v "$1" >/dev/null 2>&1; then "$@" 2>&1; result=$?; else printf 'Command unavailable: %s\n' "$1"; result=127; fi
   printf '\n===== END %s (exit %s) =====\n' "$section" "$result"
 }
 capture hostname hostname
 capture uname uname -a
 capture os_release cat /etc/os-release
 capture cpu lscpu
 capture memory cat /proc/meminfo
 capture dmi_system dmidecode -t 1
 capture dmi_baseboard dmidecode -t 2
 capture dmi_chassis dmidecode -t 3
 capture dmi_bios dmidecode -t 0
 capture dmi_processor dmidecode -t 4
 capture dmi_memory dmidecode -t 17
 capture chassis_type cat /sys/class/dmi/id/chassis_type
 capture disks lsblk -P -b -d -o NAME,MODEL,SERIAL,SIZE,ROTA,TRAN
 capture graphics lspci -nn
 capture network_routes ip -4 route show default
 capture network_physical sh -c 'for path in /sys/class/net/*; do [ -e "$path/device" ] && basename "$path"; done; true'
 capture network_wireless sh -c 'for path in /sys/class/net/*; do [ -d "$path/wireless" ] && basename "$path"; done; true'
 capture network_links ip -o link show
 capture network ip -o address show
 capture printers lpstat -v
 capture audio cat /proc/asound/cards
 capture video_devices sh -c 'if [ -d /dev/v4l/by-id ]; then ls -l /dev/v4l/by-id; fi'
} > "$OUT"
REPORT_NAME="${COMPUTER_ID}_$(date +%Y%m%d_%H%M%S).txt"
if cp -- "$OUT" "$DESTINATION/$REPORT_NAME"; then
 if [ -n "${SUDO_UID:-}" ] && [ -n "${SUDO_GID:-}" ]; then chown "$SUDO_UID:$SUDO_GID" "$DESTINATION/$REPORT_NAME" || printf 'Could not change report ownership.\n' >&2; fi
 rm -f -- "$OUT"
 printf 'Report saved: %s\n' "$DESTINATION/$REPORT_NAME"
else printf 'Could not save report. Local copy: %s\n' "$OUT" >&2; exit 1; fi
