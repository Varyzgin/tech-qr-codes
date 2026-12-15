#!/bin/bash
# Local, read-only inventory. Python 3 and optional system tools must already be installed.
umask 077
if [ "$(id -u)" -ne 0 ]; then printf 'Administrator rights are required. Run: sudo bash %s\n' "$0" >&2; exit 1; fi
COMPUTER_ID="${1:-}"
DESTINATION="${2:-}"
if [ -z "$COMPUTER_ID" ]; then read -r -p 'Computer ID: ' COMPUTER_ID; fi
case "$COMPUTER_ID" in ''|*[\\/:*?\"\<\>\|]*|*.|*' ') echo 'Invalid computer ID' >&2; exit 1 ;; esac
if [ -z "$DESTINATION" ]; then read -r -p 'Destination folder (Enter for current folder): ' DESTINATION; fi
DESTINATION="${DESTINATION:-$PWD}"
if ! command -v python3 >/dev/null 2>&1; then echo 'Python 3 is required' >&2; exit 1; fi
OUT=$(mktemp "${TMPDIR:-/tmp}/inventory.XXXXXXXX") || exit 1
printf 'Collecting inventory...\n'
if ! INVENTORY_ID="$COMPUTER_ID" python3 - "$OUT" <<'PY'
import datetime, glob, ipaddress, json, os, re, shutil, socket, subprocess, sys
errors=[]
def read(path):
    try:
        with open(path, encoding='utf-8', errors='replace') as f: return f.read().strip() or None
    except (OSError, IOError): return None
def run(args, required=False):
    if not shutil.which(args[0]):
        if required: errors.append(args[0]+': command unavailable')
        return None
    try: return subprocess.check_output(args, stderr=subprocess.PIPE, universal_newlines=True, timeout=30)
    except (OSError, subprocess.SubprocessError) as e:
        errors.append(args[0]+': '+str(e)); return None
def number(v):
    try: return int(v)
    except (ValueError,TypeError): return None
def dmi(key): return read('/sys/class/dmi/id/'+key)
def parse_blocks(text):
    out=[]
    for block in re.split(r'\n\s*\n', text or ''):
        fields={}
        for line in block.splitlines():
            m=re.match(r'\s*([^:]+):\s*(.*?)\s*$',line)
            if m: fields[m.group(1).strip()]=m.group(2).strip()
        if fields: out.append(fields)
    return out
def dmifield(blocks, key):
    return next((b[key] for b in blocks if key in b and b.get('Size') not in ('No Module Installed', 'Not Installed')),None)
meminfo=read('/proc/meminfo') or ''
memtotal=re.search(r'^MemTotal:\s+(\d+)',meminfo,re.M)
cpus=parse_blocks(read('/proc/cpuinfo'))
cpu=cpus[0] if cpus else {}
ls=run(['lscpu','-p=SOCKET,CORE'])
cores=len(set(x for x in (ls or '').splitlines() if x and not x.startswith('#'))) or number(cpu.get('cpu cores'))
blocks=parse_blocks(run(['dmidecode','-t','17'],True))
modules=[]
for b in blocks:
    if 'Size' not in b or b['Size'] in ('No Module Installed','Not Installed'): continue
    m=re.match(r'(\d+)\s+(MB|GB|kB)',b['Size'],re.I)
    size=int(m.group(1))*{'kb':1024,'mb':1024**2,'gb':1024**3}[m.group(2).lower()] if m else None
    speed=lambda s: number(re.match(r'\d+',s or '').group()) if re.match(r'\d+',s or '') else None
    modules.append(dict(slot=b.get('Locator'),manufacturer=b.get('Manufacturer'),part_number=b.get('Part Number'),serial_number=b.get('Serial Number'),capacity_bytes=size,smbios_type=b.get('Type'),rated_speed_mts=speed(b.get('Speed')),configured_speed_mts=speed(b.get('Configured Memory Speed') or b.get('Configured Clock Speed'))))
storage=[]
for path in sorted(glob.glob('/sys/block/*')):
    name=os.path.basename(path)
    if name.startswith(('loop','ram','zram','dm-','md','sr')): continue
    sectors=number(read(path+'/size')); rotational=read(path+'/queue/rotational')
    storage.append(dict(model=read(path+'/device/model'),serial_number=read(path+'/device/serial'),capacity_bytes=sectors*512 if sectors is not None else None,interface=None,media_type={'0':'SSD','1':'HDD'}.get(rotational),health=None))
net=[]
for path in sorted(glob.glob('/sys/class/net/*')):
    name=os.path.basename(path)
    if name=='lo' or not os.path.exists(path+'/device'): continue
    ip=run(['ip','-o','addr','show','dev',name]) or ''
    interfaces=[ipaddress.ip_interface(x) for x in re.findall(r'\binet6?\s+([^\s]+)',ip)]
    addresses=[str(x.ip) for x in interfaces]
    masks=[str(x.netmask) for x in interfaces]
    speed=number(read(path+'/speed'))
    net.append(dict(name=name,mac_address=read(path+'/address'),speed_bps=speed*1000000 if speed and speed>0 else None,connected=read(path+'/operstate')=='up',ip_addresses=addresses,subnet_masks=masks))
monitors=[]
for path in sorted(glob.glob('/sys/class/drm/card*-*/edid')):
    try:
        with open(path,'rb') as f: b=f.read()
        if len(b)<128 or b[:8]!=b'\x00\xff\xff\xff\xff\xff\xff\x00': continue
        vendor=(b[8]<<8)|b[9]; manufacturer=''.join(chr(((vendor>>shift)&31)+64) for shift in (10,5,0))
        desc={}
        for i in range(54,126,18):
            d=b[i:i+18]
            if d[:3]==b'\x00\x00\x00': desc[d[3]]=d[5:18].split(b'\n')[0].decode('ascii','replace').strip(' \x00') or None
        monitors.append(dict(manufacturer=manufacturer,model=desc.get(0xfc),serial_number=desc.get(0xff),active=read(os.path.dirname(path)+'/status')=='connected',connection_type_code=os.path.basename(os.path.dirname(path))))
    except (OSError,IndexError): pass
osdata={}
for line in (read('/etc/os-release') or '').splitlines():
    if '=' in line:
        k,v=line.split('=',1); osdata[k]=v.strip('"')
printers=[]
for line in (run(['lpstat','-v']) or '').splitlines():
    m=re.match(r'device for (.*?):\s*(.*)',line)
    if m: printers.append(dict(name=m.group(1),driver=None,port=m.group(2),default=None,shared=None))
audio=[dict(name=x.strip(),manufacturer=None,status=None) for x in (read('/proc/asound/cards') or '').splitlines() if re.match(r'^\s*\d+\s+\[',x)]
cameras=[dict(name=read(p+'/name'),device_id=os.path.basename(p),status=None) for p in sorted(glob.glob('/sys/class/video4linux/video*'))]
graphics=[]
xrandr=run(['xrandr']) if os.environ.get('DISPLAY') else None
resolution=re.search(r'\bcurrent\s+(\d+)\s+x\s+(\d+)',xrandr or '')
# Restrict card nodes to cardN: cardN-connector entries otherwise repeat a GPU
# and can resolve to paths that are not valid PCI addresses.
seen_devices=set()
for card in sorted(glob.glob('/sys/class/drm/card*')):
    if not re.fullmatch(r'card[0-9]+',os.path.basename(card)): continue
    p=os.path.join(card,'device')
    if not os.path.exists(p): continue
    resolved=os.path.realpath(p)
    if resolved in seen_devices: continue
    seen_devices.add(resolved)
    vendor=read(p+'/vendor'); device=read(p+'/device')
    pci_address=os.path.basename(resolved)
    is_pci=bool(re.fullmatch(r'[0-9a-fA-F]{4}:[0-9a-fA-F]{2}:[0-9a-fA-F]{2}\.[0-7]',pci_address))
    pci_info=run(['lspci','-s',pci_address]) if is_pci and shutil.which('lspci') else None
    model=pci_info.strip().split(': ',1)[1] if pci_info and ': ' in pci_info else (('PCI '+str(vendor)+':'+str(device)) if vendor or device else None)
    if model: graphics.append(dict(model=model,driver_version=None,current_resolution=(resolution.group(1)+'x'+resolution.group(2)) if resolution else None))
report=dict(schema_version='1.0',collected_at=datetime.datetime.now().astimezone().isoformat(),inventory_id=os.environ['INVENTORY_ID'],collection_errors=errors,
 system=dict(hostname=socket.gethostname(),manufacturer=dmi('sys_vendor'),model=dmi('product_name'),version=dmi('product_version'),serial_number=dmi('product_serial'),uuid=dmi('product_uuid'),asset_tag=dmi('chassis_asset_tag'),chassis_manufacturer=dmi('chassis_vendor'),chassis_serial_number=dmi('chassis_serial'),chassis_types=[number(dmi('chassis_type'))] if number(dmi('chassis_type')) is not None else [],domain=None,domain_joined=None,current_user=os.environ.get('SUDO_USER') or os.environ.get('USER')),
 bios=dict(manufacturer=dmi('bios_vendor'),version=dmi('bios_version'),release_date=dmi('bios_date'),boot_mode='UEFI' if os.path.isdir('/sys/firmware/efi') else None),
 motherboard=dict(manufacturer=dmi('board_vendor'),model=dmi('board_name'),version=dmi('board_version'),serial_number=dmi('board_serial')),
 operating_system=dict(name=osdata.get('PRETTY_NAME'),version=osdata.get('VERSION_ID'),build=os.uname().release,architecture=os.uname().machine,installed_at=None),
 processors=[dict(model=cpu.get('model name'),manufacturer=cpu.get('vendor_id'),cores=cores,logical_processors=os.cpu_count(),max_speed_mhz=None)] if cpu else [],
 memory=dict(total_bytes=int(memtotal.group(1))*1024 if memtotal else None,modules=modules),storage=storage,graphics=graphics,monitors=monitors,network=net,printers=printers,audio=audio,cameras=cameras)
with open(sys.argv[1],'w',encoding='utf-8') as f: json.dump(report,f,ensure_ascii=False,indent=2); f.write('\n')
PY
then
    printf 'Collection failed; temporary file retained: %s\n' "$OUT" >&2
    exit 1
fi
REPORT_NAME="${COMPUTER_ID}_$(date +%Y%m%d_%H%M%S).json"
if cp -- "$OUT" "$DESTINATION/$REPORT_NAME"; then
    if [ "$(id -u)" = 0 ] && [ -n "${SUDO_UID:-}" ] && [ -n "${SUDO_GID:-}" ]; then
        chown "$SUDO_UID:$SUDO_GID" "$DESTINATION/$REPORT_NAME" || printf 'Could not change report ownership; check access to the saved file.\n' >&2
    fi
    rm -f -- "$OUT"
    printf 'Report saved: %s\n' "$DESTINATION/$REPORT_NAME"
else
    printf 'Could not save report. Local copy: %s\n' "$OUT" >&2
    exit 1
fi
