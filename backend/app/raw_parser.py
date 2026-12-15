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
    def put(kind, rows):
        if kind in result: result[kind]=[{key:clean(row.get(key,'')) for key in components[kind]['fields']} for row in rows]
    errors=[{'message':f'{name}: код {status}; подробности в сыром отчёте'} for name,(_,status) in sections.items() if status]
    put('collection',[{'schema_version':'raw-1','collected_at':collected}])
    put('collection_errors', [])
    main={}
    main = (raw_windows if os_name == 'windows' else raw_linux).parse_sections(sections, put)
    return {'id':asset_id,'fields':main,'components':result,'errors':[item['message'] for item in errors]}
