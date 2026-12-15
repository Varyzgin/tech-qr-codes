const $=id=>document.getElementById(id);
const names={room:'Кабинет',computer:'Компьютер',monitor:'Монитор',printer:'Принтер / МФУ'};
const groups={
 room:[['Расположение', [['building','Корпус *'],['floor','Этаж *'],['department','Отделение'],['name','Название кабинета']]]],
 computer:[
  ['Учёт и размещение',[['inventory_number','Инвентарный номер'],['room_id','Кабинет','room'],['responsible','Материально ответственное лицо'],['condition','Состояние']]],
  ['Основные сведения',[['hostname','Имя компьютера'],['manufacturer','Производитель компьютера (если указан)'],['model','Модель компьютера (если указана)'],['serial_number','Серийный номер компьютера / корпуса (если указан)']]],['Принтер по умолчанию',[['default_printer_id','Принтер по умолчанию (необязательно)','printer']]]],
 monitor:[['Подключение и устройство',[['computer_id','Подключён к компьютеру','computer'],['manufacturer','Производитель'],['model','Модель'],['serial_number','Серийный номер']]],['Учёт',[['inventory_number','Инвентарный номер'],['responsible','Материально ответственное лицо'],['condition','Состояние'],['notes','Примечание','textarea']]]],
 printer:[['Размещение и устройство',[['room_id','Кабинет','room'],['model','Модель'],['is_mfu','МФУ','bool']]],['Учёт',[['inventory_number','Инвентарный номер'],['responsible','Материально ответственное лицо'],['condition','Состояние'],['notes','Примечание','textarea']]]]};
const specs=Object.fromEntries(Object.entries(groups).map(([k,sections])=>[k,sections.flatMap(([,fields])=>fields)]));
const placeholder=/^(?:to be filled by o\.?e\.?m\.?|to be filled by manufacturer|default string|system (?:product name|manufacturer|serial number|version)|not (?:specified|available|applicable|provided|set|defined)|none|unknown|n\/?a|o\.?e\.?m\.?|[fF]{8}(?:-[fF]{4}){3}-[fF]{12})$/i;
function clean(v){if(v===null||v===undefined)return '';const s=String(v).trim();return placeholder.test(s)?'':s}
let labels=[], options={}, current=null, report=null, rawReport=null, componentSchema={}, componentValues={};
async function api(url, opts={}){const r=await fetch(url,{headers:{'Content-Type':'application/json'},...opts});if(!r.ok){let msg;try{msg=(await r.json()).detail}catch{}throw Error(typeof msg==='string'?msg:`Ошибка ${r.status}`)}return r.json()}
function error(e){$('message').textContent=e.message;window.scrollTo(0,0)}
function navigate(page){for(const id of ['manage','computer','manual'])$(id).hidden=id!==page;$('editor').hidden=true;$('upload-area').hidden=true;current=null;report=null;rawReport=null;window.scrollTo(0,0)}
function description(kind,x){if(kind==='room')return `${x.building}, этаж ${x.floor}${x.department?', '+x.department:''}${x.name?', '+x.name:''}`;return x.hostname||x.model||x.id}
function fillSelect(sel,items,kind){sel.replaceChildren();let empty=new Option('— Выберите —','');sel.add(empty);for(const x of items)sel.add(new Option(`${x.id} — ${kind?description(kind,x):(names[x.kind]+(x.title?' — '+x.title:''))}`,x.id))}
async function refresh(){[labels,options]=await Promise.all([api('/api/labels'),api('/api/options')]);fillSelect($('computer-select'),labels.filter(x=>x.kind==='computer'));fillSelect($('manual-select'),labels.filter(x=>x.kind!=='computer'));$('registry').replaceChildren();for(const x of labels){const tr=document.createElement('tr');for(const v of [x.id,names[x.kind],x.title||'—',x.filled?'Заполнено':'Требует заполнения']){let td=document.createElement('td');td.textContent=v;tr.append(td)}const td=document.createElement('td');for(const [title,fn] of [['Открыть',()=>open(x.id)],['QR',()=>showLabels([x])]]){const b=document.createElement('button');b.type='button';b.textContent=title;b.onclick=fn;td.append(b,' ')}tr.append(td);$('registry').append(tr)}}
function showLabels(items){$('labels').replaceChildren();const short={room:'Помещ.',computer:'Комп.',monitor:'Монит.',printer:'Принт.'};for(const x of items){const d=document.createElement('div');d.className='label';const q=document.createElement('div');q.className='qr';d.append(q);new QRCode(q,{text:x.id,width:256,height:256,correctLevel:QRCode.CorrectLevel.M});const t=document.createElement('div');t.className='labeltext';const kind=document.createElement('div');kind.className='kind';kind.textContent=short[x.kind];const number=document.createElement('div');number.className='number';number.textContent=x.id;t.append(kind,number);d.append(t);$('labels').append(d)}}
function blankRow(spec){return Object.fromEntries(Object.keys(spec.fields).map(k=>[k,'']))}
function formValues(){const result={};for(const [key,,type] of specs[current.kind]){const e=$('f-'+key);result[key]=type==='bool'?e.checked:e.value}if(current.kind==='computer'){for(const k of ['os','cpu','memory_gb','storage'])result[k]=current.data?.[k]||'';result.details=current.data?.details||{};result.notes=current.data?.notes||'';result.report=report;result.raw_report=current.data?.raw_report||null;result.components=componentValues}return result}
function missing(){if(current.kind!=='computer')return;const fields=[['room_id','кабинет'],['responsible','ответственное лицо'],['condition','состояние'],['hostname','имя компьютера'],['model','модель'],['serial_number','серийный номер']];const missing=fields.filter(([key])=>!$('f-'+key).value.trim());$('hint').textContent=missing.length?'Проверьте и при наличии заполните: '+missing.map(x=>x[1]).join(', ')+'.':'Проверьте собранные сведения и дополнительные разделы.'}
function draw(data={}){
 $('fields').replaceChildren();
 for(const [sectionTitle,fields] of groups[current.kind]){
  if(current.kind==='computer' && sectionTitle==='Принтер по умолчанию') continue;
  const section=document.createElement('fieldset');section.className='form-section';const legend=document.createElement('legend');legend.textContent=sectionTitle;section.append(legend);const grid=document.createElement('div');grid.className='field-grid';
  for(const [key,title,type] of fields){const label=document.createElement('label');label.textContent=title;let input;
   if(['room','computer','printer'].includes(type)){input=document.createElement('select');fillSelect(input,options[type]||[],type)}
   else{input=document.createElement(type==='textarea'?'textarea':'input');if(type==='bool')input.type='checkbox';else if(type!=='textarea'){const list=document.createElement('datalist');list.id='suggest-'+key;const vals=new Set((options[current.kind]||[]).map(x=>x[key]).filter(v=>typeof v==='string'&&clean(v)));for(const value of vals)list.append(new Option(value));input.setAttribute('list',list.id);label.append(list)}}
   input.id='f-'+key;if(type==='bool')input.checked=!!data[key];else input.value=clean(data[key]);if(current.kind==='room'&&['building','floor'].includes(key))input.required=true;
   input.addEventListener('input',missing);input.addEventListener('change',missing);label.append(input);grid.append(label)
  }section.append(grid);$('fields').append(section)
 }
 if(current.kind==='computer'){const legacy={...(data.details||{})};for(const k of ['os','cpu','memory_gb','storage'])if(data[k])legacy[k]=data[k];if(Object.keys(legacy).length){const old=document.createElement('details');old.className='component-section';const title=document.createElement('summary');title.textContent='Ранее сохранённые сводные сведения';const pre=document.createElement('pre');pre.textContent=JSON.stringify(legacy,null,2);old.append(title,pre);$('fields').append(old)}renderComponents();const printer=document.createElement('label');printer.textContent='Принтер по умолчанию (необязательно)';const select=document.createElement('select');select.id='f-default_printer_id';fillSelect(select,options.printer||[],'printer');select.value=data.default_printer_id||'';printer.append(select);$('fields').append(printer);missing();}else $('hint').textContent='Поля со звёздочкой обязательны. Подсказки берутся из существующих карточек.'
}
// Values stay in bytes until the user actually edits a capacity field.
function bytesToGb(value){if(value==='')return '';const n=Number(value);return Number.isFinite(n)&&n>=0?String(Math.round(n/1073741824*1000)/1000):value}
function gbToBytes(value){const str=value.trim().replace(',','.');if(!str)return '';if(!/^\d+(?:\.\d+)?$/.test(str))return null;const n=Number(str)*1073741824;return Number.isSafeInteger(Math.round(n))&&n>=0?String(Math.round(n)):null}
const chassisNames={1:'Другое',2:'Неизвестно',3:'Настольный компьютер',4:'Настольный компьютер, низкий корпус',5:'Плоский корпус',6:'Mini Tower',7:'Tower',8:'Переносной компьютер',9:'Ноутбук',10:'Ноутбук',11:'Карманный компьютер',12:'Док-станция',13:'Моноблок',14:'Компактный ноутбук',15:'Компактный корпус',17:'Серверный корпус',23:'Стоечный корпус',30:'Планшет',31:'Трансформер',32:'Съёмный экран',35:'Мини-ПК'};
function renderComponents(){
 const visible={motherboard:['manufacturer','model','serial_number'],processors:['model','cores','max_speed_mhz'],memory:['total_bytes'],memory_modules:['slot','capacity_bytes','smbios_type','rated_speed_mts'],storage:['manufacturer','model','capacity_bytes','interface','media_type','power_on_hours','health'],graphics:['model','gpu_type'],operating_system:['name','version','architecture'],network:['name','primary','mac_address'],network_addresses:['adapter_index','address','subnet_mask'],monitors:['manufacturer','model','serial_number','active']};
 for(const [kind,keys] of Object.entries(visible)){
  const spec=componentSchema[kind];
  const group=document.createElement('details');group.className='component-section';group.open=true;
  const summary=document.createElement('summary');group.append(summary);
  const rows=document.createElement('div');group.append(rows);
  function displayRows(){rows.replaceChildren();summary.textContent=`${spec.title} (${componentValues[kind].length})`;
   let matches=componentValues[kind].map((row,index)=>({row,index}));
   const primaryIndexes=new Set(componentValues.network.map((row,index)=>row.primary==='Да'?String(index+1):null).filter(Boolean));
   if(kind==='network'&&primaryIndexes.size)matches=matches.filter(({index})=>primaryIndexes.has(String(index+1)));
   if(kind==='network_addresses')matches=matches.filter(({row})=>!row.address.includes(':')&&(!primaryIndexes.size||primaryIndexes.has(row.adapter_index)));
   matches.forEach(({row,index})=>{const box=document.createElement('div');box.className='component-row';const title=document.createElement('strong');title.textContent=spec.single?'Данные':`Запись ${index+1}`;box.append(title);const grid=document.createElement('div');grid.className='field-grid';
    for(const key of keys){let caption=spec.fields[key];const label=document.createElement('label');label.textContent=caption;const input=document.createElement('input');const isCapacity=(key==='capacity_bytes'||key==='total_bytes');const isCpuSpeed=kind==='processors'&&key==='max_speed_mhz';if(isCpuSpeed)label.textContent='Максимальная частота, ГГц';input.value=isCapacity?(row[key] ? String(Math.round(Number(row[key])/1073741824)) : ''):isCpuSpeed?(row[key]?String(Number(row[key])/1000):''):row[key];input.placeholder='Не определено';if(isCapacity)input.inputMode='decimal';input.addEventListener('input',()=>{if(isCpuSpeed){const n=Number(input.value.replace(',','.'));input.setCustomValidity(input.value && (!Number.isFinite(n)||n<0)?'Укажите частоту в ГГц':'');if(!input.validationMessage)row[key]=input.value?String(n*1000):'';return}if(!isCapacity){row[key]=input.value;return}const result=gbToBytes(input.value);input.setCustomValidity(result===null?'Укажите неотрицательное число в ГБ':'');if(result!==null)row[key]=result});label.append(input);if(kind==='motherboard'&&key==='serial_number'){const hint=document.createElement('small');hint.textContent='Если система не сообщает номер, проверьте наклейку на плате или документацию.';label.append(hint)}
     if(kind==='chassis_types'&&key==='type_code'){const hint=document.createElement('small');const update=()=>{hint.textContent=chassisNames[Number(input.value)]||'Неизвестный или нестандартный тип'};input.addEventListener('input',update);update();label.append(hint)}grid.append(label)}box.append(grid);
    if(!spec.single){const remove=document.createElement('button');remove.type='button';remove.textContent='Удалить запись';remove.onclick=()=>{componentValues[kind].splice(index,1);displayRows()};box.append(remove)}rows.append(box)
   });
  }
  displayRows();if(!spec.single){const add=document.createElement('button');add.type='button';add.textContent='Добавить запись';add.onclick=()=>{componentValues[kind].push(blankRow(spec));displayRows()};group.append(add)}$('fields').append(group)
 }
}
async function open(id){try{$('collection-errors').textContent='';if(!id)throw Error('Выберите ID');const x=await api('/api/labels/'+encodeURIComponent(id));navigate(x.kind==='computer'?'computer':'manual');current=x;report=x.data?.report||null;rawReport=x.data?.raw_report||null;$('editor').hidden=false;$('editor-title').textContent=names[x.kind];$('editor-id').textContent='ID: '+x.id;const data=x.data||{};if(x.kind==='computer'){componentValues=data.components || parseReport(report||{});for(const [kind,spec] of Object.entries(componentSchema))for(const row of componentValues[kind]||[])for(const key of Object.keys(spec.fields))if(row[key]===undefined||row[key]===null)row[key]='';if(data.details && Object.keys(data.details).length && !data.components) $('message').textContent='Ранее сохранённые сводные сведения оставлены в базе. Проверьте разобранные поля перед сохранением.';}draw(data);if(x.kind==='computer'){$('computer-select').value=x.id;$('report-file').value='';$('script-id').textContent=x.id;setCommands(x.id);$('upload-area').hidden=false;$('report-preview').textContent=rawReport|| (report?'Ранее сохранённый JSON-отчёт (сырой вывод для него недоступен):\n'+JSON.stringify(report,null,2):'Отчёт не загружен')}else {$('manual-select').value=x.id;$('editor').scrollIntoView()}}catch(e){error(e)}}
function scriptName(id, os){return `inventory_${id}.${os==='windows'?'ps1':'sh'}`}
function setCommands(id){
  $('windows-command').textContent=String.raw`powershell -NoProfile -Command "Start-Process powershell.exe -Verb RunAs -ArgumentList '-NoProfile -ExecutionPolicy Bypass -NoExit -File \"%USERPROFILE%\Downloads` + '\\' + scriptName(id,'windows') + String.raw`\"'"`;
  $('linux-command').textContent=`su -\napt-get update && apt-get install dmidecode\nexit\nsudo bash ./${scriptName(id,'linux')}`;
}
async function downloadScript(os){
  try {
    if(!current || current.kind!=='computer' || !/^[A-Za-z0-9_-]+$/.test(current.id)) throw Error('Некорректный ID компьютера');
    const id=current.id;
    const response=await fetch(`/static/inventory_${os==='windows'?'windows.ps1':'linux.sh'}`,{cache:'no-store'});
    if(!response.ok) throw Error('Не удалось скачать скрипт');
    let source=await response.text();
    const marker=os==='windows'?'param([string]$ComputerId, [string]$Destination)':'COMPUTER_ID="${1:-}"';
    if(!source.includes(marker)) throw Error('Не удалось подготовить скрипт для ID');
    const replacement=os==='windows'?`param([string]$Destination)\n$ComputerId = '${id}'`:`COMPUTER_ID='${id}'`;
    source=source.replace(marker,replacement);
    if(os==='linux')source=source.replace(/\r\n?/g,'\n');
    const blob=new Blob([new TextEncoder().encode(source)],{type:'application/octet-stream'}),url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=scriptName(id,os);document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  } catch(e){error(e)}
}
$('download-windows').onclick=()=>downloadScript('windows');
$('download-linux').onclick=()=>downloadScript('linux');
function parseReport(reportData){
 const r=reportData&&typeof reportData==='object'?reportData:{};const result={};
 const unusedVisible={motherboard:['manufacturer','model','serial_number'],processors:['model','cores','max_speed_mhz'],memory:['total_bytes'],memory_modules:['slot','capacity_bytes','smbios_type','rated_speed_mts'],storage:['manufacturer','model','capacity_bytes','interface','media_type','power_on_hours','health'],graphics:['model','gpu_type'],operating_system:['name','version','architecture'],network:['name','primary','mac_address'],network_addresses:['adapter_index','address','subnet_mask'],monitors:['manufacturer','model','serial_number','active']};
 for(const [kind,spec] of Object.entries(componentSchema)){
  let value=kind==='memory_modules'?(r.memory?.modules):r[kind];
  if(kind==='collection')value={schema_version:r.schema_version,collected_at:r.collected_at};
  if(kind==='collection_errors')value=(Array.isArray(r.collection_errors)?r.collection_errors:[]).map(message=>({message}));
  if(kind==='chassis_types')value=(Array.isArray(r.system?.chassis_types)?r.system.chassis_types:[]).map(type_code=>({type_code}));
  if(kind==='network_addresses')value=(Array.isArray(r.network)?r.network:[]).flatMap((a,i)=>{const ips=Array.isArray(a.ip_addresses)?a.ip_addresses:[],masks=Array.isArray(a.subnet_masks)?a.subnet_masks:[];return Array.from({length:Math.max(ips.length,masks.length)},(_,j)=>({adapter_index:String(i+1),address:ips[j],subnet_mask:masks[j]}))});
  const rows=spec.single?[value||{}]:(Array.isArray(value)?value:[]);
  result[kind]=rows.map(x=>{x=x&&typeof x==='object'?x:{};return Object.fromEntries(Object.keys(spec.fields).map(k=>[k,Array.isArray(x[k])?x[k].map(clean).filter(Boolean).join(', '):clean(x[k])]));});
 }
 return result;
}
function collected(r){const sys=r.system||{};return {hostname:clean(sys.hostname),manufacturer:clean(sys.manufacturer),model:clean(sys.model),serial_number:clean(sys.serial_number)}}
$('report-file').onchange=async e=>{try{const f=e.target.files[0];if(!f)return;if(f.size>5000000)throw Error('Файл больше 5 МБ');const text=(await f.text()).replace(/^\uFEFF/,'');const response=await fetch('/api/labels/'+encodeURIComponent(current.id)+'/parse-raw',{method:'POST',headers:{'Content-Type':'text/plain; charset=utf-8'},body:text});const parsed=await response.json();if(!response.ok)throw Error(parsed.detail||'Не удалось разобрать отчёт');const data=formValues();rawReport=text;for(const [k,v] of Object.entries(parsed.fields))if(v)data[k]=v;for(const [kind,rows] of Object.entries(parsed.components)){if(kind==='collection_errors')continue;const existing=componentValues[kind]||[];if(!rows.length)continue;if(rows.length===1&&existing.length===1){for(const [key,value] of Object.entries(rows[0]))if(value)existing[0][key]=value}else componentValues[kind]=rows}componentValues.collection_errors=[];draw(data);$('collection-errors').textContent=(parsed.errors||[]).length?'Ошибки сбора: '+parsed.errors.join('; '):'';$('report-preview').textContent=text;$('message').textContent='Отчёт разобран. Проверьте поля и сохраните.'}catch(err){e.target.value='';error(err)}};
$('edit-form').onsubmit=async e=>{e.preventDefault();try{await api('/api/labels/'+current.id,{method:'PUT',body:JSON.stringify({data:formValues()})});const id=current.id;await refresh();await open(id);$('message').textContent='Карточка сохранена.'}catch(err){error(err)}};
$('issue').onsubmit=async e=>{e.preventDefault();try{const result=await api('/api/labels',{method:'POST',body:JSON.stringify({kind:$('issue-kind').value,count:Number($('count').value)})});await refresh();showLabels(result);$('message').textContent='Идентификаторы выпущены.'}catch(err){error(err)}};
$('lookup-form').onsubmit=e=>{e.preventDefault();open($('lookup-id').value.trim().toUpperCase())};
$('open-computer').onclick=()=>open($('computer-select').value);$('open-manual').onclick=()=>open($('manual-select').value);$('print').onclick=()=>window.print();document.querySelectorAll('[data-page]').forEach(x=>x.onclick=()=>navigate(x.dataset.page));
async function start(){try{const schemaResponse=await fetch('/static/component-schema.json');if(!schemaResponse.ok)throw Error('Не удалось загрузить описание компонентов');componentSchema=await schemaResponse.json();await refresh();$('login').hidden=true;$('app').hidden=false;let id=new URLSearchParams(location.search).get('id');if(id)await open(id)}catch(e){if(!e.message.includes('Войдите'))error(e)}}
$('login-form').onsubmit=async e=>{e.preventDefault();try{await api('/api/login',{method:'POST',body:JSON.stringify({password:$('password').value})});$('password').value='';$('message').textContent='';await start()}catch(e){error(e)}};
$('logout').onclick=async()=>{try{await api('/api/logout',{method:'POST'});location.href='/'}catch(e){error(e)}};start();
