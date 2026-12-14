const $=id=>document.getElementById(id);
const names={room:'Кабинет',computer:'Компьютер',monitor:'Монитор',printer:'Принтер / МФУ'};
const groups={
 room:[['Расположение', [['building','Корпус *'],['floor','Этаж *'],['department','Отделение'],['name','Название кабинета']]]],
 computer:[
  ['Учёт и размещение',[['room_id','Кабинет','room'],['inventory_number','Инвентарный номер'],['responsible','Материально ответственное лицо'],['condition','Состояние'],['default_printer_id','Принтер по умолчанию','printer'],['notes','Примечание','textarea']]],
  ['Компьютер',[['hostname','Имя компьютера'],['manufacturer','Производитель'],['model','Модель'],['serial_number','Серийный номер']]],
  ['Операционная система',[['os','Система'],['os_info','Версия и архитектура','detail']]],
  ['Процессор',[['cpu','Модель'],['cpu_info','Характеристики','detail']]],
  ['Оперативная память',[['memory_gb','Общий объём, ГиБ'],['memory_modules','Модули памяти','detail']]],
  ['Накопители',[['storage','Модель, объём и тип','textarea']]],
  ['Другие компоненты',[['motherboard','Материнская плата','detail'],['bios_info','BIOS / UEFI','detail'],['graphics_info','Видеокарты','detail'],['network_info','Сетевые адаптеры','detail'],['monitors_info','Обнаруженные мониторы','detail']]]],
 monitor:[['Подключение и устройство',[['computer_id','Подключён к компьютеру','computer'],['manufacturer','Производитель'],['model','Модель'],['serial_number','Серийный номер']]],['Учёт',[['inventory_number','Инвентарный номер'],['responsible','Материально ответственное лицо'],['condition','Состояние'],['notes','Примечание','textarea']]]],
 printer:[['Размещение и устройство',[['room_id','Кабинет','room'],['model','Модель'],['is_mfu','МФУ','bool']]],['Учёт',[['inventory_number','Инвентарный номер'],['responsible','Материально ответственное лицо'],['condition','Состояние'],['notes','Примечание','textarea']]]]};
const specs=Object.fromEntries(Object.entries(groups).map(([k,sections])=>[k,sections.flatMap(([,fields])=>fields)]));
const placeholder=/^(?:to be filled by o\.?e\.?m\.?|to be filled by manufacturer|default string|system (?:product name|manufacturer|serial number|version)|not (?:specified|available|applicable|provided|set|defined)|none|unknown|n\/?a|o\.?e\.?m\.?|[fF]{8}(?:-[fF]{4}){3}-[fF]{12})$/i;
function clean(v){if(v===null||v===undefined)return '';const s=String(v).trim();return placeholder.test(s)?'':s}
let labels=[], options={}, current=null, report=null;
async function api(url, opts={}){const r=await fetch(url,{headers:{'Content-Type':'application/json'},...opts});if(!r.ok){let msg;try{msg=(await r.json()).detail}catch{}throw Error(typeof msg==='string'?msg:`Ошибка ${r.status}`)}return r.json()}
function error(e){$('message').textContent=e.message;window.scrollTo(0,0)}
function navigate(page){for(const id of ['manage','computer','manual'])$(id).hidden=id!==page;$('editor').hidden=true;$('upload-area').hidden=true;current=null;report=null}
function description(kind,x){if(kind==='room')return `${x.building}, этаж ${x.floor}${x.department?', '+x.department:''}${x.name?', '+x.name:''}`;return x.hostname||x.model||x.id}
function fillSelect(sel,items,kind){sel.replaceChildren();let empty=new Option('— Выберите —','');sel.add(empty);for(const x of items)sel.add(new Option(`${x.id} — ${kind?description(kind,x):(names[x.kind]+(x.title?' — '+x.title:''))}`,x.id))}
async function refresh(){[labels,options]=await Promise.all([api('/api/labels'),api('/api/options')]);fillSelect($('computer-select'),labels.filter(x=>x.kind==='computer'));fillSelect($('manual-select'),labels.filter(x=>x.kind!=='computer'));$('registry').replaceChildren();for(const x of labels){const tr=document.createElement('tr');for(const v of [x.id,names[x.kind],x.title||'—',x.filled?'Заполнено':'Требует заполнения']){let td=document.createElement('td');td.textContent=v;tr.append(td)}const td=document.createElement('td');for(const [title,fn] of [['Открыть',()=>open(x.id)],['QR',()=>showLabels([x])]]){const b=document.createElement('button');b.type='button';b.textContent=title;b.onclick=fn;td.append(b,' ')}tr.append(td);$('registry').append(tr)}}
function showLabels(items){$('labels').replaceChildren();const short={room:'Помещ.',computer:'Комп.',monitor:'Монит.',printer:'Принт.'};for(const x of items){const d=document.createElement('div');d.className='label';const q=document.createElement('div');q.className='qr';d.append(q);new QRCode(q,{text:x.id,width:256,height:256,correctLevel:QRCode.CorrectLevel.M});const t=document.createElement('div');t.className='labeltext';const kind=document.createElement('div');kind.className='kind';kind.textContent=short[x.kind];const number=document.createElement('div');number.className='number';number.textContent=x.id;t.append(kind,number);d.append(t);$('labels').append(d)}}
function formValues(){const result={},details={};for(const [key,,type] of specs[current.kind]){const e=$('f-'+key);if(type==='detail')details[key]=e.value;else result[key]=type==='bool'?e.checked:e.value}if(current.kind==='computer'){result.report=report;result.details=details}return result}
function missing(){if(current.kind!=='computer')return;const fields=[['room_id','кабинет'],['responsible','ответственное лицо'],['condition','состояние'],['hostname','имя компьютера'],['model','модель'],['serial_number','серийный номер'],['memory_modules','модули памяти']];const missing=fields.filter(([key])=>!$('f-'+key).value.trim());$('hint').textContent=missing.length?'Проверьте и при наличии заполните: '+missing.map(x=>x[1]).join(', ')+'.':'Основные поля заполнены. Проверьте собранные сведения.'}
function draw(data={}){
 $('fields').replaceChildren();
 const details=data.details||{};
 for(const [sectionTitle,fields] of groups[current.kind]){
  const section=document.createElement('fieldset');section.className='form-section';const legend=document.createElement('legend');legend.textContent=sectionTitle;section.append(legend);const grid=document.createElement('div');grid.className='field-grid';
  for(const [key,title,type] of fields){const label=document.createElement('label');label.textContent=title;let input;
   if(['room','computer','printer'].includes(type)){input=document.createElement('select');fillSelect(input,options[type]||[],type)}
   else{input=document.createElement(type==='detail'||type==='textarea'?'textarea':'input');if(type==='bool')input.type='checkbox';else if(type!=='detail'&&type!=='textarea'){const list=document.createElement('datalist');list.id='suggest-'+key;const vals=new Set((options[current.kind]||[]).map(x=>x[key]).filter(v=>typeof v==='string'&&clean(v)));for(const value of vals)list.append(new Option(value));input.setAttribute('list',list.id);label.append(list)}}
   input.id='f-'+key;if(type==='bool')input.checked=!!data[key];else input.value=clean(type==='detail'?details[key]:data[key]);if(type==='detail')input.rows=key==='memory_modules'?4:2;
   if(current.kind==='room'&&['building','floor'].includes(key))input.required=true;
   if(type==='detail')input.placeholder=key==='memory_modules'?'По одной планке на строку: слот, модель, объём, скорость':'Не определено — можно заполнить вручную';
   input.addEventListener('input',missing);input.addEventListener('change',missing);label.append(input);grid.append(label)
  }section.append(grid);$('fields').append(section)
 }
 if(current.kind==='computer')missing();else $('hint').textContent='Поля со звёздочкой обязательны. Подсказки берутся из существующих карточек.'
}
async function open(id){try{if(!id)throw Error('Выберите ID');const x=await api('/api/labels/'+encodeURIComponent(id));navigate(x.kind==='computer'?'computer':'manual');current=x;report=x.data?.report||null;$('editor').hidden=false;$('editor-title').textContent=names[x.kind];$('editor-id').textContent='ID: '+x.id;const data=x.data||{};if(x.kind==='computer'&&report&&(!data.details||Object.keys(data.details).length===0))data.details=collected(report).details;draw(data);if(x.kind==='computer'){$('computer-select').value=x.id;$('report-file').value='';$('script-id').textContent=x.id;setCommands(x.id);$('upload-area').hidden=false;$('report-preview').textContent=report?JSON.stringify(report,null,2):'Отчёт не загружен'}else $('manual-select').value=x.id;$('editor').scrollIntoView()}catch(e){error(e)}}
function scriptName(id, os){return `inventory_${id}.${os==='windows'?'ps1':'sh'}`}
function setCommands(id){
  $('windows-command').textContent=String.raw`powershell -NoProfile -Command "Start-Process powershell.exe -Verb RunAs -ArgumentList '-NoProfile -ExecutionPolicy Bypass -NoExit -File \"%USERPROFILE%\Downloads` + '\\' + scriptName(id,'windows') + String.raw`\"'"`;
  $('linux-command').textContent=`sudo bash ./${scriptName(id,'linux')}`;
}
async function downloadScript(os){
  try {
    if(!current || current.kind!=='computer' || !/^[A-Za-z0-9_-]+$/.test(current.id)) throw Error('Некорректный ID компьютера');
    const id=current.id;
    const response=await fetch(`/static/inventory_${os==='windows'?'windows.ps1':'linux.sh'}`);
    if(!response.ok) throw Error('Не удалось скачать скрипт');
    let source=await response.text();
    const marker=os==='windows'?'param([string]$ComputerId, [string]$Destination)':'COMPUTER_ID="${1:-}"';
    if(!source.includes(marker)) throw Error('Не удалось подготовить скрипт для ID');
    const replacement=os==='windows'?`param([string]$Destination)\n$ComputerId = '${id}'`:`COMPUTER_ID='${id}'`;
    source=source.replace(marker,replacement);
    const blob=new Blob([source],{type:'text/plain;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=scriptName(id,os);document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  } catch(e){error(e)}
}
$('download-windows').onclick=()=>downloadScript('windows');
$('download-linux').onclick=()=>downloadScript('linux');
function collected(r){
 const sys=r.system||{},os=r.operating_system||{},processors=Array.isArray(r.processors)?r.processors:[],mem=r.memory||{};
 const list=(v)=>Array.isArray(v)?v:[];const join=(values)=>values.map(clean).filter(Boolean).join(' · ');const gib=n=>Number(n)>0?`${Math.round(Number(n)/1024**3*10)/10} ГиБ`:'';
 const cpus=processors.map(x=>join([x.model])).filter(Boolean).join('; ');
 const modules=list(mem.modules).map(x=>join([x.slot,x.manufacturer,x.part_number,gib(x.capacity_bytes),x.smbios_type,x.rated_speed_mts?`${x.rated_speed_mts} MT/s`:'',x.configured_speed_mts?`${x.configured_speed_mts} MT/s (факт.)`:'',clean(x.serial_number)?`S/N ${clean(x.serial_number)}`:''])).filter(Boolean).join('\n');
 const disks=list(r.storage).map(x=>join([x.model,gib(x.capacity_bytes),x.media_type,x.interface,clean(x.serial_number)?`S/N ${clean(x.serial_number)}`:'',x.health])).filter(Boolean).join('\n');
 const board=r.motherboard||{},bios=r.bios||{};
 return {hostname:clean(sys.hostname),manufacturer:clean(sys.manufacturer),model:clean(sys.model),serial_number:clean(sys.serial_number),os:join([os.name]),cpu:cpus,memory_gb:Number(mem.total_bytes)>0?String(Math.round(Number(mem.total_bytes)/1024**3*10)/10):'',storage:disks,details:{
  memory_modules:modules,motherboard:join([board.manufacturer,board.model,board.version,clean(board.serial_number)?`S/N ${clean(board.serial_number)}`:'']),bios_info:join([bios.manufacturer,bios.version,bios.release_date,bios.boot_mode]),
  cpu_info:processors.map(x=>join([x.manufacturer,x.cores?`${x.cores} ядер`:'',x.logical_processors?`${x.logical_processors} потоков`:'',x.max_speed_mhz?`${x.max_speed_mhz} МГц`:''])).filter(Boolean).join('\n'),
  os_info:join([os.version,os.build?`сборка ${clean(os.build)}`:'',os.architecture]),
  graphics_info:list(r.graphics).map(x=>join([x.model,x.driver_version?`драйвер ${clean(x.driver_version)}`:'',x.current_resolution])).filter(Boolean).join('\n'),
  network_info:list(r.network).map(x=>join([x.name,x.mac_address,...list(x.ip_addresses)])).filter(Boolean).join('\n'),
  monitors_info:list(r.monitors).map(x=>join([x.manufacturer,x.model,clean(x.serial_number)?`S/N ${clean(x.serial_number)}`:''])).filter(Boolean).join('\n')
 }}
}
$('report-file').onchange=async e=>{try{const f=e.target.files[0];if(!f)return;if(f.size>5000000)throw Error('Файл больше 5 МБ');const r=JSON.parse((await f.text()).replace(/^\uFEFF/,''));if(!r||Array.isArray(r)||typeof r!=='object'||r.inventory_id!==current.id)throw Error('ID отчёта не совпадает с карточкой');const data=formValues();report=r;const found=collected(r);for(const [k,v] of Object.entries(found))if(k!=='details'&&v)data[k]=v;data.details={...data.details};for(const [k,v] of Object.entries(found.details))if(v)data.details[k]=v;draw(data);$('report-preview').textContent=JSON.stringify(report,null,2);$('message').textContent='Характеристики подставлены. Проверьте поля и сохраните.'}catch(err){e.target.value='';error(err)}};
$('edit-form').onsubmit=async e=>{e.preventDefault();try{await api('/api/labels/'+current.id,{method:'PUT',body:JSON.stringify({data:formValues()})});const id=current.id;await refresh();await open(id);$('message').textContent='Карточка сохранена.'}catch(err){error(err)}};
$('issue').onsubmit=async e=>{e.preventDefault();try{const result=await api('/api/labels',{method:'POST',body:JSON.stringify({kind:$('issue-kind').value,count:Number($('count').value)})});await refresh();showLabels(result);$('message').textContent='Идентификаторы выпущены.'}catch(err){error(err)}};
$('lookup-form').onsubmit=e=>{e.preventDefault();open($('lookup-id').value.trim().toUpperCase())};
$('open-computer').onclick=()=>open($('computer-select').value);$('open-manual').onclick=()=>open($('manual-select').value);$('print').onclick=()=>window.print();document.querySelectorAll('[data-page]').forEach(x=>x.onclick=()=>navigate(x.dataset.page));
async function start(){try{await refresh();$('login').hidden=true;$('app').hidden=false;let id=new URLSearchParams(location.search).get('id');if(id)await open(id)}catch(e){if(!e.message.includes('Войдите'))error(e)}}
$('login-form').onsubmit=async e=>{e.preventDefault();try{await api('/api/login',{method:'POST',body:JSON.stringify({password:$('password').value})});$('password').value='';$('message').textContent='';await start()}catch(e){error(e)}};
$('logout').onclick=async()=>{try{await api('/api/logout',{method:'POST'});location.href='/'}catch(e){error(e)}};start();
