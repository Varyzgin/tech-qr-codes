"""Parse the raw command transcripts once, without changing the saved transcript."""
import re
import shlex

HEADER = re.compile(r'\AINVENTORY-RAW 1\r?\nID: ([A-Za-z0-9_-]+)\r?\nOS: (linux|windows)\r?\nCollected: ([^\r\n]+)\r?\n')
SECTION = re.compile(r'^===== BEGIN ([a-z_]+) =====\r?\n(.*?)\r?\n===== END \1 \(exit (\d+)\) =====\s*$', re.M | re.S)
from .raw_common import clean
from . import raw_windows, raw_linux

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
    addresses=[]
    def put(kind, rows):
        if kind == 'network_addresses':
            addresses[:] = rows
            return
        if kind == 'network':
            network_rows[:] = rows
        if kind == 'storage':
            for row in rows:
                maker=clean(row.get('manufacturer', '')); model=clean(row.get('model', ''))
                row['model']=(maker+' '+model if maker and maker.lower() not in model.lower() else model or maker)
                row['model']=re.sub(r'\b(\S+)(?:\s+\1\b)+', r'\1', row['model'], flags=re.I)
        if kind in result: result[kind]=[{key:clean(row.get(key,'')) for key in components[kind]['fields']} for row in rows]
    errors=[{'message':f'{name}: код {status}; подробности в сыром отчёте'} for name,(_,status) in sections.items() if status]
    network_rows=[]
    main={ }
    main = (raw_windows if os_name == 'windows' else raw_linux).parse_sections(sections, put)
    maker=clean(main.pop('manufacturer', '')); model=clean(main.get('model', ''))
    main['model']=re.sub(r'\b(\S+)(?:\s+\1\b)+', r'\1', (maker+' '+model if maker and maker.lower() not in model.lower() else model or maker), flags=re.I)
    filtered=[]
    for i, row in enumerate(network_rows, 1):
        if row.get('physical') == 'Нет' or re.search(r'virtual|hyper-v|vmware|vbox|tunnel|\btap\b|vpn', row.get('name', ''), re.I): continue
        address=next((x for x in addresses if x.get('adapter_index')==str(i) and ':' not in x.get('address','')), {})
        filtered.append(dict(row, address=address.get('address',''), subnet_mask=address.get('subnet_mask','')))
    put('network', filtered)
    return {'id':asset_id,'fields':main,'components':result,'errors':[item['message'] for item in errors]}
