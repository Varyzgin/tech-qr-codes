"""Parse the raw command transcripts once, without changing the saved transcript."""
import re
import shlex

HEADER = re.compile(r'\AINVENTORY-RAW 1\r?\nID: ([A-Za-z0-9_-]+)\r?\nOS: (linux|windows)\r?\nCollected: ([^\r\n]+)\r?\n')
SECTION = re.compile(r'^===== BEGIN ([a-z_]+) =====\r?\n(.*?)\r?\n===== END \1 \(exit (\d+)\) =====\s*$', re.M | re.S)
BAD = re.compile(r'^(?:to be filled by o\.?e\.?m\.?|to be filled by manufacturer|default string|system (?:product name|manufacturer|serial number|version)|not (?:specified|available|applicable|provided|set|defined)|none|unknown|n/?a|o\.?e\.?m\.?)$', re.I)

def clean(x):
    s=str(x or '').strip()
    return '' if BAD.fullmatch(s) else s

def records(text):
    result=[]
    for block in re.split(r'\n\s*\n', text):
        data={}
        for line in block.splitlines():
            m=re.match(r'^\s*([^:]+?)\s*:\s*(.*?)\s*$',line)
            if m: data[m.group(1).strip().lower()]=m.group(2).strip()
        if data: result.append(data)
    return result

def pick(row, key): return clean(row.get(key.lower(),''))
def first(rows): return rows[0] if rows else {}
def parse(text, components):
    m=HEADER.match(text)
    if not m: raise ValueError('Неверный формат сырого отчёта')
    asset_id,os_name,collected=m.groups()
    sections={}
    for item in SECTION.finditer(text):
        name,body,status=item.groups()
        if name in sections: raise ValueError('Повторная секция отчёта')
        sections[name]=(body,int(status))
    if not sections: raise ValueError('В отчёте отсутствуют секции команд')
    def body(name): return sections.get(name,('',127))[0]
    result={name:([{}] if spec.get('single') else []) for name,spec in components.items()}
    def put(kind, rows):
        if kind in result: result[kind]=[{key:clean(row.get(key,'')) for key in components[kind]['fields']} for row in rows]
    errors=[{'message':f'{name}: код {status}; подробности в сыром отчёте'} for name,(_,status) in sections.items() if status]
    put('collection',[{'schema_version':'raw-1','collected_at':collected}]);put('collection_errors',errors)
    main={}
    if os_name=='windows':
        data={k:records(body(k)) for k in sections}
        sys=first(data.get('system',[]));product=first(data.get('product',[]));chassis=first(data.get('chassis',[]));bios=first(data.get('bios',[]));board=first(data.get('motherboard',[]));osinfo=first(data.get('os',[]))
        main={'hostname':pick(sys,'Name'),'manufacturer':pick(sys,'Manufacturer'),'model':pick(sys,'Model'),'serial_number':pick(product,'IdentifyingNumber')}
        put('system',[{'version':pick(product,'Version'),'uuid':pick(product,'UUID'),'asset_tag':pick(chassis,'SMBIOSAssetTag'),'chassis_manufacturer':pick(chassis,'Manufacturer'),'chassis_serial_number':pick(chassis,'SerialNumber'),'domain':pick(sys,'Domain'),'domain_joined':pick(sys,'PartOfDomain'),'current_user':pick(sys,'UserName')}])
        types=re.findall(r'\d+',pick(chassis,'ChassisTypes'));put('chassis_types',[{'type_code':x} for x in types])
        put('bios',[{'manufacturer':pick(bios,'Manufacturer'),'version':pick(bios,'SMBIOSBIOSVersion'),'release_date':pick(bios,'ReleaseDate')}])
        put('motherboard',[{'manufacturer':pick(board,'Manufacturer'),'model':pick(board,'Product'),'version':pick(board,'Version'),'serial_number':pick(board,'SerialNumber')}])
        put('operating_system',[{'name':pick(osinfo,'Caption'),'version':pick(osinfo,'Version'),'build':pick(osinfo,'BuildNumber'),'architecture':pick(osinfo,'OSArchitecture'),'installed_at':pick(osinfo,'InstallDate')}])
        put('memory',[{'total_bytes':pick(sys,'TotalPhysicalMemory')}])
        mappings={
          'processors':('processors',{'model':'Name','manufacturer':'Manufacturer','cores':'NumberOfCores','logical_processors':'NumberOfLogicalProcessors','max_speed_mhz':'MaxClockSpeed'}),
          'memory_modules':('memory',{'slot':'DeviceLocator','manufacturer':'Manufacturer','part_number':'PartNumber','serial_number':'SerialNumber','capacity_bytes':'Capacity','smbios_type':'SMBIOSMemoryType','rated_speed_mts':'Speed','configured_speed_mts':'ConfiguredClockSpeed'}),
          'storage':('disks',{'model':'Model','serial_number':'SerialNumber','capacity_bytes':'Size','interface':'InterfaceType'}),
          'graphics':('graphics',{'model':'Name','driver_version':'DriverVersion'}),
          'network':('network',{'name':'Name','mac_address':'MACAddress','speed_bps':'Speed','connected':'NetConnectionStatus'}),
          'printers':('printers',{'name':'Name','driver':'DriverName','port':'PortName','default':'Default','shared':'Shared'}),
          'audio':('audio',{'name':'Name','manufacturer':'Manufacturer','status':'Status'}),
          'cameras':('cameras',{'name':'Name','device_id':'DeviceID','status':'Status'})}
        for kind,(source,fields) in mappings.items(): put(kind,[{key:pick(row,field) for key,field in fields.items()} for row in data.get(source,[])])
        def decode_wmi(value):
            try: return bytes(int(x) for x in re.findall(r'\d+',value) if int(x)!=0).decode('ascii','replace').strip()
            except (ValueError, OverflowError): return ''
        put('monitors',[{'manufacturer':decode_wmi(pick(row,'ManufacturerName')),'model':decode_wmi(pick(row,'UserFriendlyName')),'serial_number':decode_wmi(pick(row,'SerialNumberID')),'active':pick(row,'Active')} for row in data.get('monitors',[])])
        addresses=[]
        for row in data.get('network_config',[]):
            ips=[x.strip() for x in pick(row,'IPAddress').strip('{}').split(',') if x.strip()]
            masks=[x.strip() for x in pick(row,'IPSubnet').strip('{}').split(',') if x.strip()]
            name=pick(row,'MACAddress')
            adapter_index=next((str(i+1) for i,a in enumerate(data.get('network',[])) if name and pick(a,'MACAddress')==name),'')
            if adapter_index:
                for i,ip in enumerate(ips): addresses.append({'adapter_index':adapter_index,'address':ip,'subnet_mask':masks[i] if i<len(masks) else ''})
        put('network_addresses',addresses)
    else:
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
        put('operating_system',[{'name':osinfo.get('PRETTY_NAME',''),'version':osinfo.get('VERSION_ID',''),'architecture':pick(cpu,'Architecture')}])
        put('processors',[{'model':pick(cpu,'Model name'),'manufacturer':pick(cpu,'Vendor ID'),'logical_processors':pick(cpu,'CPU(s)'),'max_speed_mhz':pick(cpu,'CPU max MHz')}])
        size=re.match(r'(\d+)',pick(mem,'MemTotal'));put('memory',[{'total_bytes':str(int(size.group(1))*1024) if size else ''}])
        modules=[]
        for x in records(body('dmi_memory')):
            if not x.get('size') or x['size'] in ('No Module Installed','Not Installed'): continue
            size=re.match(r'(\d+)\s+(KB|MB|GB|TB)',x['size'],re.I);capacity=str(int(size.group(1))*({'KB':1024,'MB':1024**2,'GB':1024**3,'TB':1024**4}[size.group(2).upper()])) if size else ''
            speed=lambda key: (re.match(r'\d+',x.get(key,'')) or [''])[0]
            modules.append({'slot':pick(x,'Locator'),'manufacturer':pick(x,'Manufacturer'),'part_number':pick(x,'Part Number'),'serial_number':pick(x,'Serial Number'),'capacity_bytes':capacity,'smbios_type':pick(x,'Type'),'rated_speed_mts':speed('speed'),'configured_speed_mts':speed('configured memory speed') or speed('configured clock speed')})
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
            if re.search(r'\b(?:VGA compatible controller|3D controller|Display controller)\b',line,re.I): graphics.append({'model':line.strip()})
        put('graphics',graphics)
        networks=[]; addresses=[];index={}
        for line in body('network').splitlines():
            m=re.match(r'\d+:\s+(\S+)\s+inet6?\s+(\S+)',line)
            if not m: continue
            name=m.group(1).split('@')[0]
            if name=='lo': continue
            if name not in index: index[name]=len(networks)+1;networks.append({'name':name})
            addresses.append({'adapter_index':str(index[name]),'address':m.group(2)})
        put('network',networks);put('network_addresses',addresses)
        printer=[]
        for line in body('printers').splitlines():
            m=re.match(r'device for (.*?):\s*(.*)',line)
            if m: printer.append({'name':m.group(1),'port':m.group(2)})
        put('printers',printer)
    return {'id':asset_id,'fields':main,'components':result}
