import re
import shlex
from .raw_common import records, pick, first, clean, architecture

def parse_sections(sections, put):
    def body(name): return sections.get(name, ('', 127))[0]
    def repair(value):
        # Some older reports contain UTF-8 bytes decoded as Windows-1251.
        try:
            fixed = value.encode('cp1251').decode('utf-8')
            return fixed if re.search('[А-Яа-я]', fixed) else value
        except (UnicodeError, AttributeError):
            return value
    data={k:[{key: repair(value) for key,value in row.items()} for row in records(body(k))] for k in sections}
    sys=first(data.get('system',[]));product=first(data.get('product',[]));chassis=first(data.get('chassis',[]));bios=first(data.get('bios',[]));board=first(data.get('motherboard',[]));osinfo=first(data.get('os',[]))
    main={'hostname':pick(sys,'Name'),'manufacturer':pick(sys,'Manufacturer'),'model':pick(sys,'Model'),'serial_number':pick(product,'IdentifyingNumber')}
    put('system',[{'version':pick(product,'Version'),'uuid':pick(product,'UUID'),'asset_tag':pick(chassis,'SMBIOSAssetTag'),'chassis_manufacturer':pick(chassis,'Manufacturer'),'chassis_serial_number':pick(chassis,'SerialNumber'),'domain':pick(sys,'Domain'),'domain_joined':pick(sys,'PartOfDomain'),'current_user':pick(sys,'UserName')}])
    types=re.findall(r'\d+',pick(chassis,'ChassisTypes'));put('chassis_types',[{'type_code':x} for x in types])
    put('bios',[{'manufacturer':pick(bios,'Manufacturer'),'version':pick(bios,'SMBIOSBIOSVersion'),'release_date':pick(bios,'ReleaseDate')}])
    put('motherboard',[{'manufacturer':pick(board,'Manufacturer'),'model':pick(board,'Product'),'version':pick(board,'Version'),'serial_number':pick(board,'SerialNumber')}])
    put('operating_system',[{'name':pick(osinfo,'Caption'),'version':pick(osinfo,'Version'),'build':pick(osinfo,'BuildNumber'),'architecture':architecture(pick(osinfo,'OSArchitecture')),'installed_at':pick(osinfo,'InstallDate')}])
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
    modules=[]
    for row in data.get('memory', []):
        fields={'slot':'DeviceLocator','manufacturer':'Manufacturer','part_number':'PartNumber','serial_number':'SerialNumber','capacity_bytes':'Capacity','smbios_type':'SMBIOSMemoryType','rated_speed_mts':'Speed','configured_speed_mts':'ConfiguredClockSpeed'}
        module={key:pick(row,value) for key,value in fields.items()}
        module['smbios_type']={'20':'DDR','21':'DDR2','24':'DDR3','26':'DDR4','34':'DDR5'}.get(module['smbios_type'],module['smbios_type'])
        for key,source in [('minimum_voltage_v','MinVoltage'),('maximum_voltage_v','MaxVoltage'),('configured_voltage_v','ConfiguredVoltage')]:
            value=pick(row,source)
            if value.isdigit() and int(value)>0: module[key]=str(int(value)/1000).rstrip('0').rstrip('.')
        modules.append(module)
    put('memory_modules', modules)
    put('graphics',[{'model':pick(row,'Name'),'driver_version':pick(row,'DriverVersion')} for row in data.get('graphics',[]) if not re.search(r'virtual|parsec|remote|indirect',pick(row,'Name'),re.I)])
    disks=[]
    physical=data.get('physical_disks', [])
    for row in data.get('disks', []):
        serial=pick(row, 'SerialNumber').casefold()
        matches=[x for x in physical if serial and pick(x, 'SerialNumber').casefold()==serial]
        if len(matches)!=1:
            model=pick(row, 'Model').casefold()
            matches=[x for x in physical if model and pick(x, 'Model').casefold()==model]
            if sum(pick(x, 'Model').casefold()==model for x in data.get('disks', []))!=1: matches=[]
        disk=matches[0] if len(matches)==1 else {}
        disks.append({'model':pick(row,'Model'),'serial_number':pick(row,'SerialNumber'),
            'capacity_bytes':pick(row,'Size'),'interface':pick(disk,'BusType') or pick(row,'InterfaceType'),
            'media_type':pick(disk,'MediaType'),'health':pick(disk,'HealthStatus'),'manufacturer':pick(disk,'Manufacturer')})
    put('storage',disks)
    statuses={'0':'Отключён','1':'Подключение','2':'Подключён','3':'Отключение','4':'Оборудование отсутствует','5':'Оборудование отключено','6':'Ошибка оборудования','7':'Кабель отключён','8':'Аутентификация','9':'Аутентификация успешна','10':'Ошибка аутентификации','11':'Недопустимый адрес','12':'Требуется авторизация'}
    adapters=[]
    for row in data.get('network',[]):
        speed=pick(row,'Speed')
        if speed.isdigit() and int(speed)>=2**63-1: speed=''
        status=pick(row,'NetConnectionStatus')
        if pick(row,'NetEnabled').lower() == 'false': status='0'
        adapters.append({'physical': 'Нет' if re.search(r'virtual|hyper-v|vmware|vbox|tunnel|tap|vpn',pick(row,'Name'),re.I) else ('Да' if pick(row,'PhysicalAdapter').lower()=='true' else ''),'name':pick(row,'Name'),'mac_address':pick(row,'MACAddress'),'speed_bps':speed,'connected':statuses.get(status,status),'status':statuses.get(status,''),'connection_type':('Wireless' if re.search(r'wireless|wi-?fi|802\.11|wlan',pick(row,'Name')+' '+pick(row,'NetConnectionID'),re.I) else ('Ethernet' if re.search(r'ethernet',pick(row,'Name')+' '+pick(row,'NetConnectionID'),re.I) else ''))})
    routes=data.get('network_routes', [])
    valid=[r for r in routes if pick(r,'InterfaceIndex').isdigit() and pick(r,'RouteMetric').isdigit() and pick(r,'InterfaceMetric').isdigit()]
    if valid:
        best=min(int(pick(r,'RouteMetric'))+int(pick(r,'InterfaceMetric')) for r in valid)
        indexes={pick(r,'InterfaceIndex') for r in valid if int(pick(r,'RouteMetric'))+int(pick(r,'InterfaceMetric'))==best}
        for adapter,row in zip(adapters,data.get('network', [])): adapter['primary']='Да' if pick(row,'InterfaceIndex') in indexes else 'Нет'
    put('network',adapters)
    put('processors',[{key:pick(row,field) for key,field in mappings['processors'][1].items()} for row in data.get('processors',[])[:1]])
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
    return main
