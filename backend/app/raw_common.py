import re

BAD = re.compile(r'^(?:to be filled by o\.?e\.?m\.?|to be filled by manufacturer|default string|system (?:product name|manufacturer|serial number|version)|not (?:specified|available|applicable|provided|set|defined)|undefined|none|unknown|n/?a|o\.?e\.?m\.?)$', re.I)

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

def architecture(value):
    s=clean(value).lower()
    if re.search(r'arm|aarch64', s): return 'ARM'
    if re.search(r'64|x86_64|amd64', s): return '64'
    if re.search(r'32|i[3-6]86|x86', s): return '32'
    return ''
