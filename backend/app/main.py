import hmac
import ipaddress
import json
import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Literal

import psycopg
from psycopg.rows import dict_row
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.middleware.sessions import SessionMiddleware

ROOT = Path(__file__).parent
FRONTEND = ROOT.parent / 'frontend'
if not FRONTEND.exists(): FRONTEND = ROOT.parent.parent / 'frontend'

COMPONENTS = json.loads((FRONTEND / 'static' / 'component-schema.json').read_text(encoding='utf-8'))
SINGLE_COMPONENTS = {'motherboard', 'operating_system', 'processors', 'memory'}

def db(): return psycopg.connect(os.environ['DATABASE_URL'], row_factory=dict_row)
@asynccontextmanager
async def lifespan(app):
    with db() as c:
        c.execute((ROOT / 'schema.sql').read_text())
        c.execute("ALTER TABLE computer_network ADD COLUMN IF NOT EXISTS connection_type text NOT NULL DEFAULT ''")
        c.execute("ALTER TABLE computer_network ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT ''")
        # Fold the old manufacturer into the model before removing the redundant column.
        c.execute("""DO $$ BEGIN
          IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='computers' AND column_name='manufacturer') THEN
            UPDATE computers SET model = CASE
              WHEN trim(manufacturer) = '' THEN model
              WHEN trim(model) = '' THEN trim(manufacturer)
              WHEN position(lower(trim(manufacturer)) in lower(model)) > 0 THEN model
              ELSE trim(manufacturer) || ' ' || trim(model) END;
            ALTER TABLE computers DROP COLUMN manufacturer;
          END IF;
        END $$""")
    yield
app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None)
app.add_middleware(SessionMiddleware, secret_key=os.environ['SESSION_SECRET'], same_site='strict', https_only=os.getenv('HTTPS_ONLY') == 'true')
app.mount('/static', StaticFiles(directory=FRONTEND / 'static'), name='static')

def auth(request):
    if not request.session.get('admin'): raise HTTPException(401, 'Войдите с паролем администратора')
    origin = request.headers.get('origin')
    if request.method not in ('GET','HEAD') and origin and origin != str(request.base_url).rstrip('/'):
        raise HTTPException(403, 'Недопустимый источник запроса')

@app.get('/')
@app.get('/admin')
def page(): return FileResponse(FRONTEND / 'index.html', headers={'Cache-Control':'no-store'})
class Login(BaseModel): password: str
@app.post('/api/login')
def login(data: Login, request: Request):
    origin=request.headers.get('origin')
    if origin and origin != str(request.base_url).rstrip('/'): raise HTTPException(403, 'Недопустимый источник')
    if not hmac.compare_digest(data.password, os.environ['ADMIN_PASSWORD']): raise HTTPException(401,'Неверный пароль')
    request.session.clear(); request.session['admin']=True
    return {'ok':True}
@app.post('/api/logout')
def logout(request: Request):
    auth(request); request.session.clear(); return {'ok':True}

FIELDS = {
 'room': ['building','floor','department','name'],
 'computer': ['room_id','default_printer_id','inventory_number','responsible','condition','hostname','model','serial_number'],
 'monitor': ['computer_id','manufacturer','model','serial_number','inventory_number','responsible','condition','notes'],
 'printer': ['room_id','model','is_mfu','connection_type','ip_address','is_shared','shared_computer_id','inventory_number','responsible','condition','notes']}
TABLES = {'room':'rooms','computer':'computers','monitor':'monitors','printer':'printers'}
PREFIX = {'room':'','computer':'C','monitor':'M','printer':'P'}
class Batch(BaseModel):
    kind: Literal['room','computer','monitor','printer']
    count: int = Field(ge=1,le=100)
@app.post('/api/labels')
def issue(data: Batch, request: Request):
    auth(request)
    with db() as c:
        # Serialise issuers across app instances, then sample only unissued IDs.
        c.execute('SELECT pg_advisory_xact_lock(%s)', (71324861,))
        width = 4 if data.kind == 'room' else 5
        maximum = 10 ** width - 1
        candidates = c.execute("""
            SELECT candidate FROM (
                SELECT %s || lpad(n::text, %s, '0') AS candidate
                FROM generate_series(0, %s) AS n
            ) AS pool
            WHERE NOT EXISTS (SELECT 1 FROM labels WHERE id = pool.candidate)
            ORDER BY random() LIMIT %s
        """, (PREFIX[data.kind], width, maximum, data.count)).fetchall()
        if len(candidates) < data.count:
            raise HTTPException(409, 'Недостаточно свободных ID этого типа')
        return [c.execute('INSERT INTO labels(id,kind) VALUES (%s,%s) RETURNING *',
                          (row['candidate'],data.kind)).fetchone() for row in candidates]
@app.get('/api/labels')
def labels(request: Request):
    auth(request)
    with db() as c:
        return c.execute('''SELECT l.*, CASE l.kind WHEN 'room' THEN r.id IS NOT NULL WHEN 'computer' THEN c.id IS NOT NULL WHEN 'monitor' THEN m.id IS NOT NULL ELSE p.id IS NOT NULL END AS filled,
        COALESCE(NULLIF(r.name,''), NULLIF(c.hostname,''), NULLIF(m.model,''), NULLIF(p.model,''), '') AS title
        FROM labels l LEFT JOIN rooms r ON r.id=l.id LEFT JOIN computers c ON c.id=l.id LEFT JOIN monitors m ON m.id=l.id LEFT JOIN printers p ON p.id=l.id ORDER BY l.issued_at DESC, l.id DESC''').fetchall()
@app.get('/api/computers/overview')
def computer_overview(request: Request):
    auth(request)
    with db() as c:
        rows=c.execute('''SELECT l.id, (c.id IS NOT NULL) AS filled, c.inventory_number,
            c.room_id, r.building, r.floor, r.name AS room_name, c.responsible, c.condition,
            c.hostname, c.model, c.serial_number, c.motherboard_manufacturer, c.motherboard_model,
            c.motherboard_serial_number, c.processors_model, c.processors_cores,
            c.processors_max_speed_mhz, c.memory_total_bytes, c.operating_system_name,
            c.operating_system_version, c.operating_system_architecture, c.default_printer_id,
            p.model AS printer_model
            FROM labels l LEFT JOIN computers c ON c.id=l.id
            LEFT JOIN rooms r ON r.id=c.room_id LEFT JOIN printers p ON p.id=c.default_printer_id
            WHERE l.kind='computer' ORDER BY l.id''').fetchall()
        by_id={row['id']:row for row in rows}
        for name in ('memory_modules','storage','graphics','network','monitors'):
            for row in rows: row[name]=[]
            fields=COMPONENTS[name]['fields']
            query='SELECT computer_id,'+','.join('"'+field+'"' for field in fields)+' FROM computer_'+name+' ORDER BY computer_id,position'
            for component in c.execute(query).fetchall():
                computer_id=component.pop('computer_id')
                if computer_id in by_id: by_id[computer_id][name].append(component)
        return rows

@app.get('/api/labels/{item_id}')
def get(item_id: str, request: Request):
    auth(request)
    with db() as c:
        label=c.execute('SELECT * FROM labels WHERE id=%s',(item_id,)).fetchone()
        if not label: raise HTTPException(404,'ID не выпускался')
        label['data']=c.execute('SELECT * FROM '+TABLES[label['kind']]+' WHERE id=%s',(item_id,)).fetchone()
        if label['kind']=='computer' and label['data']:
            data=label['data']
            data['components']={}
            for name,spec in COMPONENTS.items():
                fields=spec['fields']
                if name in SINGLE_COMPONENTS:
                    data['components'][name]=[{field:data.pop(name+'_'+field) for field in fields}]
                else:
                    data['components'][name]=c.execute('SELECT '+','.join('"'+f+'"' for f in fields)+' FROM computer_'+name+' WHERE computer_id=%s ORDER BY position',(item_id,)).fetchall()
        return label
@app.post('/api/labels/{item_id}/parse-raw')
async def parse_raw(item_id: str, request: Request):
    auth(request)
    from app.raw_parser import parse
    with db() as c:
        label=c.execute('SELECT kind FROM labels WHERE id=%s',(item_id,)).fetchone()
        if not label or label['kind']!='computer': raise HTTPException(404,'Компьютер не найден')
    body=await request.body()
    if len(body)>5_000_000: raise HTTPException(413,'Отчёт больше 5 МБ')
    try:
        text=body.decode('utf-8-sig')
        parsed=parse(text,COMPONENTS)
    except (ValueError, UnicodeDecodeError) as e: raise HTTPException(422,str(e))
    if parsed['id']!=item_id: raise HTTPException(422,'ID отчёта не совпадает с карточкой')
    return parsed

class Values(BaseModel): data: dict[str, Any]
@app.put('/api/labels/{item_id}')
def save(item_id: str, payload: Values, request: Request):
    auth(request)
    with db() as c:
        label=c.execute('SELECT * FROM labels WHERE id=%s FOR UPDATE',(item_id,)).fetchone()
        if not label: raise HTTPException(404,'ID не выпускался')
        kind=label['kind']; data=payload.data
        unknown=set(data)-set(FIELDS[kind])-({'components'} if kind=='computer' else set())
        if unknown: raise HTTPException(422,'Неизвестные поля: '+', '.join(unknown))
        if kind == 'room' and (not str(data.get('building','')).strip() or not str(data.get('floor','')).strip()): raise HTTPException(422,'Заполните корпус и этаж')
        if kind == 'printer':
            connection=data.get('connection_type', '')
            if connection not in ('', 'network', 'usb'): raise HTTPException(422, 'Некорректный тип подключения принтера')
            shared=data.get('is_shared', False)
            if not isinstance(shared, bool): raise HTTPException(422, 'Некорректный признак общего доступа')
            if connection != 'network': data['ip_address']=''
            if connection != 'usb': data['is_shared']=False
            if connection != 'usb' or not shared: data['shared_computer_id']=None
            if data.get('ip_address'):
                try: ipaddress.IPv4Address(data['ip_address'].strip())
                except (ValueError, AttributeError): raise HTTPException(422, 'Укажите корректный IPv4-адрес принтера')
        components=data.get('components') if kind=='computer' else None
        if components is not None:
            if not isinstance(components,dict) or set(components)!=set(COMPONENTS): raise HTTPException(422,'Некорректный список разделов компонентов')
            for name, spec in COMPONENTS.items():
                rows=components[name]
                if not isinstance(rows,list) or len(rows)>(1 if spec.get('single') else 10000): raise HTTPException(422,'Некорректное количество записей: '+name)
                for row in rows:
                    if not isinstance(row,dict) or set(row)!=set(spec['fields']) or any(not isinstance(v,str) or len(v)>4000 for v in row.values()): raise HTTPException(422,'Некорректные поля компонента: '+name)
        values=[]
        for field in FIELDS[kind]:
            value=data.get(field)
            if field in ('is_mfu','is_shared'):
                if value is not None and not isinstance(value,bool): raise HTTPException(422,'Ожидается да или нет: '+field)
                value=bool(value)
            elif field.endswith('_id'): value=value or None
            else:
                if value is not None and not isinstance(value,str): raise HTTPException(422,'Некорректное значение поля '+field)
                value=(value or '').strip()
                if len(value)>4000: raise HTTPException(422,'Слишком длинное значение поля '+field)
            values.append(value)
        fields=list(FIELDS[kind]); table=TABLES[kind]
        if kind=='computer':
            for name in SINGLE_COMPONENTS:
                row=(components or {}).get(name, [{}])
                row=row[0] if row else {}
                for field in COMPONENTS[name]['fields']:
                    fields.append(name+'_'+field); values.append(row.get(field,'').strip())
        try:
            c.execute('INSERT INTO '+table+' (id,'+','.join(fields)+') VALUES ('+','.join(['%s']*(len(fields)+1))+') ON CONFLICT(id) DO UPDATE SET '+','.join(f+'=excluded.'+f for f in fields),[item_id]+values)
        except psycopg.errors.ForeignKeyViolation: raise HTTPException(422,'Указанный связанный объект не заполнен или не существует')
        if components is not None:
            for name,spec in COMPONENTS.items():
                if name in SINGLE_COMPONENTS: continue
                c.execute('DELETE FROM computer_'+name+' WHERE computer_id=%s',(item_id,))
                fields=list(spec['fields'])
                query='INSERT INTO computer_'+name+' (computer_id,position,'+','.join('"'+f+'"' for f in fields)+') VALUES ('+','.join(['%s']*(len(fields)+2))+')'
                for pos,row in enumerate(components[name]): c.execute(query,[item_id,pos]+[row[f].strip() for f in fields])
    return {'ok':True}
@app.get('/api/options')
def options(request: Request):
    auth(request)
    with db() as c:
        return {name:c.execute('SELECT id,'+','.join(f for f in FIELDS[name])+' FROM '+table+' ORDER BY id').fetchall() for name,table in TABLES.items()}
