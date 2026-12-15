import re
import shlex
import ipaddress
from .raw_common import records, pick, first, clean, architecture

def parse_sections(sections, put):
    def body(name): return sections.get(name, ('', 127))[0]
    sys=next((x for x in records(body('dmi_system')) if 'product name' in x),{})
    chassis=next((x for x in records(body('dmi_chassis')) if 'type' in x),{})
    board=next((x for x in records(body('dmi_baseboard')) if 'product name' in x),{})
    bios=next((x for x in records(body('dmi_bios')) if 'vendor' in x),{})
    cpu=first(records(body('cpu')));mem=first(records(body('memory')))
    osinfo={}
    for line in body('os_release').splitlines():
        if '=' in line:
            k,v=line.split('=',1);osinfo[k]=v.strip().strip('"')
    main={'hostname':clean(body('hostname')),'manufacturer':pick(sys,'Manufacturer'),'model':pick(sys,'Product Name'),'serial_number':pick(sys,'Serial Number')}
    put('system',[{'version':pick(sys,'Version'),'uuid':pick(sys,'UUID'),'chassis_manufacturer':pick(chassis,'Manufacturer'),'chassis_serial_number':pick(chassis,'Serial Number')}])
    put('bios',[{'manufacturer':pick(bios,'Vendor'),'version':pick(bios,'Version'),'release_date':pick(bios,'Release Date')}])
    put('motherboard',[{'manufacturer':pick(board,'Manufacturer'),'model':pick(board,'Product Name'),'version':pick(board,'Version'),'serial_number':pick(board,'Serial Number')}])
    put('operating_system',[{'name':osinfo.get('PRETTY_NAME',''),'version':osinfo.get('VERSION_ID',''),'architecture':architecture(pick(cpu,'Architecture'))}])
    processors=[x for x in records(body('dmi_processor')) if x.get('core count') and x.get('status','').lower().startswith('populated')]
    cores=pick(processors[0], 'Core Count') if len(processors)==1 else ''
    put('processors',[{'model':pick(cpu,'Model name'),'manufacturer':pick(cpu,'Vendor ID'),'cores':cores,'logical_processors':pick(cpu,'CPU(s)'),'max_speed_mhz':pick(cpu,'CPU max MHz')}])
    size=re.match(r'(\d+)',pick(mem,'MemTotal'));put('memory',[{'total_bytes':str(int(size.group(1))*1024) if size else ''}])
    modules=[]
    for x in records(body('dmi_memory')):
        if not x.get('size') or x['size'] in ('No Module Installed','Not Installed'): continue
        size=re.match(r'(\d+)\s+(KB|MB|GB|TB)',x['size'],re.I);capacity=str(int(size.group(1))*({'KB':1024,'MB':1024**2,'GB':1024**3,'TB':1024**4}[size.group(2).upper()])) if size else ''
        speed=lambda key: (re.match(r'\d+',x.get(key,'')) or [''])[0]
        modules.append({'slot':pick(x,'Locator'),'manufacturer':pick(x,'Manufacturer'),'part_number':pick(x,'Part Number'),'serial_number':pick(x,'Serial Number'),'capacity_bytes':capacity,'smbios_type':pick(x,'Type'),'rated_speed_mts':speed('speed'),'configured_speed_mts':speed('configured memory speed') or speed('configured clock speed'),'minimum_voltage_v':pick(x,'Minimum Voltage').removesuffix(' V'),'maximum_voltage_v':pick(x,'Maximum Voltage').removesuffix(' V'),'configured_voltage_v':pick(x,'Configured Voltage').removesuffix(' V')})
    put('memory_modules',modules)
    code=clean(body('chassis_type'))
    if code.isdigit(): put('chassis_types',[{'type_code':code}])
    disks=[]
    for line in body('disks').splitlines():
        try: fields=dict(part.split('=',1) for part in shlex.split(line) if '=' in part)
        except ValueError: continue
        if not fields.get('NAME') or fields['NAME'].startswith(('loop','ram','zram','sr','dm-','md')): continue
        disks.append({'model':fields.get('MODEL',''),'serial_number':fields.get('SERIAL',''),'capacity_bytes':fields.get('SIZE',''),'media_type':{'0':'SSD','1':'HDD'}.get(fields.get('ROTA',''),''),'interface':fields.get('TRAN','')})
    put('storage',disks)
    graphics=[]
    for line in body('graphics').splitlines():
        if re.search(r'\b(?:VGA compatible controller|3D controller|Display controller)\b',line,re.I): graphics.append({'model':re.sub(r'\s*\(rev [^)]+\)\s*$', '', re.sub(r'\s*\[[0-9a-f]{4}:[0-9a-f]{4}\]', '', line.split(': ',1)[-1])).strip()})
    put('graphics',graphics)
    physical=set(body('network_physical').splitlines())
    wireless=set(body('network_wireless').splitlines())
    networks=[]; addresses=[];index={}
    for line in body('network_links').splitlines():
        match=re.match(r'\d+:\s+([^:]+):.*?\blink/ether\s+([0-9a-f]{2}(?::[0-9a-f]{2}){5})\b', line, re.I)
        if not match: continue
        name=match.group(1).split('@')[0]
        if name == 'lo' or name in index: continue
        index[name]=len(networks)+1
        flags=re.search(r'<([^>]*)>',line); flags=set(flags.group(1).split(',')) if flags else set()
        status='Отключён' if 'UP' not in flags else ('Подключён' if 'LOWER_UP' in flags else 'Нет подключения')
        kind='Wireless' if name in wireless or re.match(r'^(wl|wlan)',name) else ('Ethernet' if name in physical and 'network_wireless' in sections else '')
        networks.append({'name':name,'mac_address':match.group(2).upper(),'status':status,'connection_type':kind,'physical':'Да' if name in physical else ('Нет' if 'network_physical' in sections else '')})
    for line in body('network').splitlines():
        m=re.match(r'\d+:\s+(\S+)\s+inet6?\s+(\S+)',line)
        if not m: continue
        name=m.group(1).split('@')[0]
        if name=='lo': continue
        if name not in index: index[name]=len(networks)+1;networks.append({'name':name,'physical':'Да' if name in physical else ('Нет' if 'network_physical' in sections else '')})
        try:
            addr=ipaddress.ip_interface(m.group(2))
            addresses.append({'adapter_index':str(index[name]),'address':str(addr.ip),'subnet_mask':str(addr.network.netmask) if addr.version==4 else str(addr.network.prefixlen)})
        except ValueError: pass
    routes=[]
    for line in body('network_routes').splitlines():
        dev=re.search(r'(?:^|\s)dev\s+(\S+)',line)
        metric=re.search(r'(?:^|\s)metric\s+(\d+)',line)
        if line.startswith('default ') and dev:
            routes.append((int(metric.group(1)) if metric else 0, dev.group(1).split('@')[0]))
    if routes:
        best=min(metric for metric,_ in routes)
        primary={name for metric,name in routes if metric==best}
        for adapter in networks: adapter['primary']='Да' if adapter['name'] in primary else 'Нет'
    put('network',networks);put('network_addresses',addresses)
    printer=[]
    for line in body('printers').splitlines():
        m=re.match(r'device for (.*?):\s*(.*)',line)
        if m: printer.append({'name':m.group(1),'port':m.group(2)})
    put('printers',printer)
    audio=[]
    for line in body('audio').splitlines():
        match=re.match(r'\s*\d+\s+\[([^]]+)\]:\s*(.*)',line)
        if match: audio.append({'name':match.group(2).strip() or match.group(1).strip()})
    put('audio',audio)
    cameras=[]
    for line in body('video_devices').splitlines():
        match=re.match(r'.*?\s([^/\s]+)\s+->\s+(\S+)$', line)
        if match: cameras.append({'name':match.group(1), 'device_id':match.group(2)})
    put('cameras',cameras)
    return main
