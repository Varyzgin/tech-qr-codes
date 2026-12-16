const $=id=>document.getElementById(id);
const names={room:'Кабинет',computer:'Компьютер',monitor:'Монитор',printer:'Принтер / МФУ'};
const groups={
 room:[['Расположение', [['building','Корпус *'],['floor','Этаж *'],['department','Отделение'],['name','Название кабинета']]]],
 computer:[
  ['Учёт и размещение',[['inventory_number','Инвентарный номер'],['room_id','Кабинет','room'],['responsible','Материально ответственное лицо'],['condition','Состояние']]],
  ['Основные сведения',[['hostname','Имя компьютера'],['model','Модель компьютера (если указана)'],['serial_number','Серийный номер компьютера / корпуса (если указан)']]],['Принтер по умолчанию',[['default_printer_id','Принтер по умолчанию (необязательно)','printer']]]],
 monitor:[['Подключение и устройство',[['computer_id','Подключён к компьютеру','computer'],['manufacturer','Производитель'],['model','Модель'],['serial_number','Серийный номер']]],['Учёт',[['inventory_number','Инвентарный номер'],['responsible','Материально ответственное лицо'],['condition','Состояние'],['notes','Примечание','textarea']]]],
 printer:[['Размещение и устройство',[['room_id','Кабинет','room'],['model','Модель'],['is_mfu','МФУ','bool']]],['Подключение',[['connection_type','Тип подключения','connection'],['ip_address','IP-адрес принтера'],['is_shared','Общий доступ','bool'],['shared_computer_id','Компьютер с общим доступом','computer']]],['Учёт',[['inventory_number','Инвентарный номер'],['responsible','Материально ответственное лицо'],['condition','Состояние'],['notes','Примечание','textarea']]]]};
const specs=Object.fromEntries(Object.entries(groups).map(([k,sections])=>[k,sections.flatMap(([,fields])=>fields)]));
const placeholder=/^(?:to be filled by o\.?e\.?m\.?|to be filled by manufacturer|default string|system (?:product name|manufacturer|serial number|version)|not (?:specified|available|applicable|provided|set|defined)|none|unknown|n\/?a|o\.?e\.?m\.?|[fF]{8}(?:-[fF]{4}){3}-[fF]{12})$/i;
function clean(v){if(v===null||v===undefined)return '';const s=String(v).trim();return placeholder.test(s)?'':s}
let labels=[], options={}, current=null, report=null, rawReport=null, componentSchema={}, componentValues={};
async function api(url, opts={}){const r=await fetch(url,{headers:{'Content-Type':'application/json'},...opts});if(!r.ok){let msg;try{msg=(await r.json()).detail}catch{}throw Error(typeof msg==='string'?msg:`Ошибка ${r.status}`)}return r.json()}
function error(e){$('message').textContent=e.message;window.scrollTo(0,0)}
function navigate(page){for(const id of ['manage','computer','manual','overview','setup'])$(id).hidden=id!==page;document.querySelectorAll('[data-page]').forEach(tab=>tab.setAttribute('aria-selected',String(tab.dataset.page===page)));$('editor').hidden=true;$('upload-area').hidden=true;current=null;report=null;rawReport=null;window.scrollTo(0,0);if(page==='overview')loadOverview()}
function description(kind,x){if(kind==='room')return `${x.building}, этаж ${x.floor}${x.department?', '+x.department:''}${x.name?', '+x.name:''}`;return x.hostname||x.model||x.id}
function fillSelect(sel,items,kind){sel.replaceChildren();let empty=new Option('— Выберите —','');sel.add(empty);for(const x of items)sel.add(new Option(`${x.id} — ${kind?description(kind,x):(names[x.kind]+(x.title?' — '+x.title:''))}`,x.id))}
async function refresh(){[labels,options]=await Promise.all([api('/api/labels'),api('/api/options')]);fillSelect($('computer-select'),labels.filter(x=>x.kind==='computer'));fillSelect($('manual-select'),labels.filter(x=>x.kind!=='computer'));renderRegistry()}
function renderRegistry(){$('registry').replaceChildren();const kind=registryKind;for(const x of labels.filter(item=>!kind||item.kind===kind)){const tr=document.createElement('tr');for(const v of [x.id,names[x.kind],x.title||'—',x.filled?'Заполнено':'Требует заполнения']){let td=document.createElement('td');td.textContent=v;tr.append(td)}const td=document.createElement('td');for(const [title,fn] of [['Открыть',()=>open(x.id)],['QR',()=>showLabels([x])]]){const b=document.createElement('button');b.type='button';b.textContent=title;b.onclick=fn;td.append(b,' ')}tr.append(td);$('registry').append(tr)}}
let registryKind='';
document.querySelectorAll('[data-registry-kind]').forEach(button=>button.addEventListener('click',()=>{registryKind=button.dataset.registryKind;document.querySelectorAll('[data-registry-kind]').forEach(item=>item.setAttribute('aria-pressed',String(item===button)));renderRegistry()}));
let overviewRows=[];
function joinParts(parts,separator=' · '){return parts.filter(x=>x!==null&&x!==undefined&&String(x).trim()).join(separator)}
function overviewCapacity(value){const n=Number(value);return value&&Number.isFinite(n)?`${Math.round(n/1073741824)} ГиБ`:''}
function overviewCells(c){
 const room=joinParts([c.room_id,c.building?`корпус ${c.building}`:'',c.floor?`этаж ${c.floor}`:'',c.room_name]);
 const board=joinParts([c.motherboard_manufacturer,c.motherboard_model,c.motherboard_serial_number]);
 const cpu=joinParts([c.processors_model,c.processors_cores?`${c.processors_cores} ядер`:'',c.processors_max_speed_mhz?`${Number(c.processors_max_speed_mhz)/1000} ГГц`:'']);
 const ram=joinParts([overviewCapacity(c.memory_total_bytes),...c.memory_modules.map(x=>joinParts([x.slot,overviewCapacity(x.capacity_bytes),x.smbios_type,x.rated_speed_mts?`${x.rated_speed_mts} MT/s`:'']))], '\n');
 const disks=c.storage.map(x=>joinParts([x.model,overviewCapacity(x.capacity_bytes),x.interface,x.media_type,x.power_on_hours?`${x.power_on_hours} ч`:'',x.health])).join('\n');
 const gpu=c.graphics.map(x=>joinParts([x.model,x.gpu_type])).join('\n');
 const os=joinParts([c.operating_system_name,c.operating_system_version,c.operating_system_architecture]);
 const net=c.network.map(x=>joinParts([x.name,x.connection_type,x.status,x.address,x.subnet_mask,x.mac_address])).join('\n');
 const monitors=c.monitors.map(x=>joinParts([x.manufacturer,x.model,x.serial_number])).join('\n');
 return [c.id,c.filled?'Заполнено':'Требует заполнения',c.inventory_number,room,c.responsible,c.condition,c.hostname,c.model,c.serial_number,board,cpu,ram,disks,gpu,os,net,monitors,joinParts([c.default_printer_id,c.printer_model])].map(x=>x||'');
}
function renderOverview(){
 const target=$('overview-rows');target.replaceChildren();const search=$('overview-search').value.trim().toLocaleLowerCase();let count=0;
 for(const c of overviewRows){const values=overviewCells(c);if(search&&!values.join(' ').toLocaleLowerCase().includes(search))continue;count++;const tr=document.createElement('tr');for(const value of values){const td=document.createElement('td');td.textContent=value||'—';tr.append(td)}const td=document.createElement('td');const button=document.createElement('button');button.type='button';button.textContent='Открыть';button.onclick=()=>open(c.id);td.append(button);tr.append(td);target.append(tr)}
 $('overview-count').textContent=`Показано: ${count} из ${overviewRows.length}`;
}
async function loadOverview(){try{overviewRows=await api('/api/computers/overview');renderOverview()}catch(e){error(e)}}
$('overview-search').addEventListener('input',renderOverview);
function showLabels(items){$('labels').replaceChildren();const short={room:'Помещ.',computer:'Комп.',monitor:'Монит.',printer:'Принт.'};for(const x of items){const d=document.createElement('div');d.className='label';const q=document.createElement('div');q.className='qr';d.append(q);new QRCode(q,{text:x.id,width:256,height:256,correctLevel:QRCode.CorrectLevel.M});const t=document.createElement('div');t.className='labeltext';const kind=document.createElement('div');kind.className='kind';kind.textContent=short[x.kind];const number=document.createElement('div');number.className='number';number.textContent=x.id;t.append(kind,number);d.append(t);$('labels').append(d)}}
function updateEmptyField(input){if(!input.matches('input:not([type=checkbox]), select, textarea'))return;input.classList.toggle('empty-field',!input.value.trim())}
function highlightEmptyFields(root){root.querySelectorAll('input:not([type=checkbox]), select, textarea').forEach(updateEmptyField)}
$('fields').addEventListener('input',e=>updateEmptyField(e.target));
$('fields').addEventListener('change',e=>updateEmptyField(e.target));
function blankRow(spec){return Object.fromEntries(Object.keys(spec.fields).map(k=>[k,'']))}
function formValues(){const result={};for(const [key,,type] of specs[current.kind]){const e=$('f-'+key);result[key]=type==='bool'?e.checked:e.value}if(current.kind==='computer')result.components=componentValues;return result}
function missing(){if(current.kind!=='computer')return;const fields=[['room_id','кабинет'],['responsible','ответственное лицо'],['condition','состояние'],['hostname','имя компьютера'],['model','модель'],['serial_number','серийный номер']];const missing=fields.filter(([key])=>!$('f-'+key).value.trim());$('hint').textContent=missing.length?'Проверьте и при наличии заполните: '+missing.map(x=>x[1]).join(', ')+'.':'Проверьте собранные сведения и дополнительные разделы.'}
function draw(data={}){
 $('fields').replaceChildren();
 for(const [sectionTitle,fields] of groups[current.kind]){
  if(current.kind==='computer' && sectionTitle==='Принтер по умолчанию') continue;
  const section=document.createElement('div');section.className='form-section section-layout';const legend=document.createElement('h3');legend.textContent=sectionTitle;section.append(legend);const grid=document.createElement('div');grid.className='field-grid';
  for(const [key,title,type] of fields){const label=document.createElement('label');label.textContent=title;let input;
   if(type==='connection'){input=document.createElement('select');for(const [value,title] of [['','— Не указано —'],['network','По сети'],['usb','USB']])input.add(new Option(title,value))}
   else if(['room','computer','printer'].includes(type)){input=document.createElement('select');fillSelect(input,options[type]||[],type)}
   else{input=document.createElement(type==='textarea'?'textarea':'input');if(type==='bool')input.type='checkbox';else if(type!=='textarea'){const list=document.createElement('datalist');list.id='suggest-'+key;const vals=new Set((options[current.kind]||[]).map(x=>x[key]).filter(v=>typeof v==='string'&&clean(v)));for(const value of vals)list.append(new Option(value));input.setAttribute('list',list.id);label.append(list)}}
   input.id='f-'+key;label.dataset.field=key;if(type==='bool')input.checked=!!data[key];else input.value=clean(data[key]);if(current.kind==='room'&&['building','floor'].includes(key))input.required=true;
   input.addEventListener('input',missing);input.addEventListener('change',missing);label.append(input);grid.append(label)
  }section.append(grid);$('fields').append(section)
 }
 if(current.kind==='computer'){renderComponents();const printerSection=document.createElement('div');printerSection.className='form-section section-layout';const printerTitle=document.createElement('h3');printerTitle.textContent='Принтер';printerSection.append(printerTitle);const printer=document.createElement('label');printer.textContent='Принтер по умолчанию (необязательно)';const select=document.createElement('select');select.id='f-default_printer_id';fillSelect(select,options.printer||[],'printer');select.value=data.default_printer_id||'';printer.append(select);const printerGrid=document.createElement('div');printerGrid.className='field-grid';printerGrid.append(printer);printerSection.append(printerGrid);$('fields').append(printerSection);missing();}else $('hint').textContent='Поля со звёздочкой обязательны. Подсказки берутся из существующих карточек.'
 if(current.kind==='printer'){const updateConnection=()=>{const type=$('f-connection_type').value;const shared=$('f-is_shared').checked;for(const [key,visible] of [['ip_address',type==='network'],['is_shared',type==='usb'],['shared_computer_id',type==='usb'&&shared]]){const label=$('fields').querySelector(`[data-field="${key}"]`);label.hidden=!visible}};$('f-connection_type').addEventListener('change',updateConnection);$('f-is_shared').addEventListener('change',updateConnection);updateConnection()}
 highlightEmptyFields($('fields'));
}
// Values stay in bytes until the user actually edits a capacity field.
function bytesToGb(value){if(value==='')return '';const n=Number(value);return Number.isFinite(n)&&n>=0?String(Math.round(n/1073741824*1000)/1000):value}
function gbToBytes(value){const str=value.trim().replace(',','.');if(!str)return '';if(!/^\d+(?:\.\d+)?$/.test(str))return null;const n=Number(str)*1073741824;return Number.isSafeInteger(Math.round(n))&&n>=0?String(Math.round(n)):null}
const chassisNames={1:'Другое',2:'Неизвестно',3:'Настольный компьютер',4:'Настольный компьютер, низкий корпус',5:'Плоский корпус',6:'Mini Tower',7:'Tower',8:'Переносной компьютер',9:'Ноутбук',10:'Ноутбук',11:'Карманный компьютер',12:'Док-станция',13:'Моноблок',14:'Компактный ноутбук',15:'Компактный корпус',17:'Серверный корпус',23:'Стоечный корпус',30:'Планшет',31:'Трансформер',32:'Съёмный экран',35:'Мини-ПК'};
function renderComponents(){
 let ramContent=null;
 const visible={motherboard:['manufacturer','model','serial_number'],processors:['model','cores','max_speed_mhz'],memory:['total_bytes'],memory_modules:['slot','capacity_bytes','smbios_type','rated_speed_mts'],storage:['model','capacity_bytes','interface','media_type','power_on_hours','health'],graphics:['model','gpu_type'],operating_system:['name','version','architecture'],network:['name','mac_address'],monitors:['manufacturer','model','serial_number','active']};
 for(const [kind,keys] of Object.entries(visible)){
  const spec=componentSchema[kind];
  if(kind==='network'){
   const group=document.createElement('div');group.className='form-section section-layout';const legend=document.createElement('h3');legend.textContent='Network';group.append(legend);const content=document.createElement('div');group.append(content);
   componentValues.network.forEach((adapter,index)=>{

    const box=document.createElement('div');box.className='component-row';const grid=document.createElement('div');grid.className='field-grid';
    const addr=adapter;
    for(const [caption,obj,key] of [['Адаптер',adapter,'name'],['Тип',adapter,'connection_type'],['Состояние',adapter,'status'],['IP-адрес',addr,'address'],['Маска',addr,'subnet_mask'],['MAC',adapter,'mac_address']]){const label=document.createElement('label');label.textContent=caption;const input=document.createElement('input');input.value=obj[key]||'';input.placeholder='Не определено';input.addEventListener('input',()=>obj[key]=input.value);label.append(input);grid.append(label)}
    box.append(grid);content.append(box);
   });$('fields').append(group);continue;
  }
  if(kind==='processors'&&!componentValues[kind].length)componentValues[kind].push(blankRow(spec));
  const group=document.createElement('div');group.className='component-section section-layout';
  const summary=document.createElement('h3');group.append(summary);
  const content=document.createElement('div');group.append(content);const rows=document.createElement('div');content.append(rows);
  function displayRows(){rows.replaceChildren();const titles={motherboard:'Board',processors:'CPU',memory:'RAM',memory_modules:'RAM — модули',storage:'Disk',graphics:'GPU',operating_system:'OS',monitors:'Monitors'};const single=spec.single||kind==='processors';summary.textContent=(titles[kind]||spec.title)+(single?'':` (${componentValues[kind].length})`);
   let matches=componentValues[kind].map((row,index)=>({row,index}));
   if(kind==='processors')matches=matches.slice(0,1);
   matches.forEach(({row,index})=>{const box=document.createElement('div');box.className='component-row';const title=document.createElement('strong');title.textContent=(spec.single||kind==='processors')?'':`Запись ${index+1}`;box.append(title);const grid=document.createElement('div');grid.className='field-grid';
    for(const key of keys){let caption=spec.fields[key];const label=document.createElement('label');label.textContent=caption;const input=document.createElement('input');const isDiskModel=kind==='storage'&&key==='model';if(isDiskModel)label.textContent='Производитель и модель';const isCapacity=(key==='capacity_bytes'||key==='total_bytes');const isCpuSpeed=kind==='processors'&&key==='max_speed_mhz';if(isCpuSpeed)label.textContent='Максимальная частота, ГГц';if(kind==='operating_system'&&key==='architecture'&&row[key]){const a=row[key].toLowerCase();row[key]=/arm|aarch64/.test(a)?'ARM':/64/.test(a)?'64':/32|i[3-6]86|x86/.test(a)?'32':''}const diskName=row.model||'';input.value=isDiskModel?diskName:isCapacity?(row[key] ? String(Math.round(Number(row[key])/1073741824)) : ''):isCpuSpeed?(row[key]?String(Number(row[key])/1000):''):row[key];input.placeholder='Не определено';if(isCapacity)input.inputMode='decimal';input.addEventListener('input',()=>{if(kind==='operating_system'&&key==='architecture'){const v=input.value.trim().toUpperCase();input.setCustomValidity(!v||['32','64','ARM'].includes(v)?'':'Укажите 32, 64 или ARM');if(!input.validationMessage)row[key]=v;return}if(isDiskModel){row.model=input.value;return}if(isCpuSpeed){const n=Number(input.value.replace(',','.'));input.setCustomValidity(input.value && (!Number.isFinite(n)||n<0)?'Укажите частоту в ГГц':'');if(!input.validationMessage)row[key]=input.value?String(n*1000):'';return}if(!isCapacity){row[key]=input.value;return}const result=gbToBytes(input.value);input.setCustomValidity(result===null?'Укажите неотрицательное число в ГБ':'');if(result!==null)row[key]=result});label.append(input);if(kind==='motherboard'&&key==='serial_number'){const hint=document.createElement('small');hint.textContent='Если система не сообщает номер, проверьте наклейку на плате или документацию.';label.append(hint)}
     if(kind==='chassis_types'&&key==='type_code'){const hint=document.createElement('small');const update=()=>{hint.textContent=chassisNames[Number(input.value)]||'Неизвестный или нестандартный тип'};input.addEventListener('input',update);update();label.append(hint)}grid.append(label)}box.append(grid);
    if(!spec.single&&kind!=='processors'){const remove=document.createElement('button');remove.type='button';remove.textContent='Удалить запись';remove.onclick=()=>{componentValues[kind].splice(index,1);displayRows()};box.append(remove)}rows.append(box)
   });
   highlightEmptyFields(rows);
  }
  displayRows();if(!spec.single&&kind!=='processors'){const add=document.createElement('button');add.type='button';add.textContent='Добавить запись';add.onclick=()=>{componentValues[kind].push(blankRow(spec));displayRows()};content.append(add)}if(kind==='memory'){ramContent=content;$('fields').append(group)}else if(kind==='memory_modules'&&ramContent){group.className='ram-modules';summary.textContent='Модули';ramContent.append(group)}else $('fields').append(group)
 }
}
async function open(id){try{$('collection-errors').textContent='';if(!id)throw Error('Выберите ID');const x=await api('/api/labels/'+encodeURIComponent(id));navigate(x.kind==='computer'?'computer':'manual');current=x;report=null;rawReport=null;$('editor').hidden=false;$('editor-title').textContent=names[x.kind];$('editor-id').textContent='ID: '+x.id;const data=x.data||{};if(x.kind==='computer'){componentValues=data.components || parseReport(report||{});for(const [kind,spec] of Object.entries(componentSchema))for(const row of componentValues[kind]||[])for(const key of Object.keys(spec.fields))if(row[key]===undefined||row[key]===null)row[key]='';}draw(data);if(x.kind==='computer'){$('computer-select').value=x.id;$('report-file').value='';$('script-id').textContent=x.id;setCommands(x.id);$('upload-area').hidden=false;$('report-preview').textContent=rawReport|| (report?'Ранее сохранённый JSON-отчёт (сырой вывод для него недоступен):\n'+JSON.stringify(report,null,2):'Отчёт не загружен')}else {$('manual-select').value=x.id;$('editor').scrollIntoView()}}catch(e){error(e)}}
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
function parseReport(){return Object.fromEntries(Object.entries(componentSchema).map(([name,spec])=>[name,spec.single?[blankRow(spec)]:[]]))}
$('report-file').onchange=async e=>{try{const f=e.target.files[0];if(!f)return;if(f.size>5000000)throw Error('Файл больше 5 МБ');const text=(await f.text()).replace(/^\uFEFF/,'');const response=await fetch('/api/labels/'+encodeURIComponent(current.id)+'/parse-raw',{method:'POST',headers:{'Content-Type':'text/plain; charset=utf-8'},body:text});const parsed=await response.json();if(!response.ok)throw Error(parsed.detail||'Не удалось разобрать отчёт');const data=formValues();rawReport=text;for(const [k,v] of Object.entries(parsed.fields))if(v)data[k]=v;for(const [kind,rows] of Object.entries(parsed.components)){const existing=componentValues[kind]||[];if(!rows.length)continue;if(rows.length===1&&existing.length===1){for(const [key,value] of Object.entries(rows[0]))if(value)existing[0][key]=value}else componentValues[kind]=rows}draw(data);$('collection-errors').textContent=(parsed.errors||[]).length?'Ошибки сбора: '+parsed.errors.join('; '):'';$('report-preview').textContent=text;$('message').textContent='Отчёт разобран. Проверьте поля и сохраните.'}catch(err){e.target.value='';error(err)}};
$('edit-form').onsubmit=async e=>{e.preventDefault();try{await api('/api/labels/'+current.id,{method:'PUT',body:JSON.stringify({data:formValues()})});const id=current.id;await refresh();await open(id);$('message').textContent='Карточка сохранена.'}catch(err){error(err)}};
$('issue').onsubmit=async e=>{e.preventDefault();try{const result=await api('/api/labels',{method:'POST',body:JSON.stringify({kind:$('issue-kind').value,count:Number($('count').value)})});await refresh();showLabels(result);$('message').textContent='Идентификаторы выпущены.'}catch(err){error(err)}};
$('lookup-form').onsubmit=e=>{e.preventDefault();open($('lookup-id').value.trim().toUpperCase())};
$('open-computer').onclick=()=>open($('computer-select').value);$('open-manual').onclick=()=>open($('manual-select').value);$('print').onclick=()=>window.print();document.querySelectorAll('[data-page]').forEach(x=>x.onclick=()=>navigate(x.dataset.page));
async function start(){try{const schemaResponse=await fetch('/static/component-schema.json');if(!schemaResponse.ok)throw Error('Не удалось загрузить описание компонентов');componentSchema=await schemaResponse.json();await refresh();$('login').hidden=true;$('app').hidden=false;let id=new URLSearchParams(location.search).get('id');if(id)await open(id)}catch(e){if(!e.message.includes('Войдите'))error(e)}}
$('login-form').onsubmit=async e=>{e.preventDefault();try{await api('/api/login',{method:'POST',body:JSON.stringify({password:$('password').value})});$('password').value='';$('message').textContent='';await start()}catch(e){error(e)}};
$('logout').onclick=async()=>{try{await api('/api/logout',{method:'POST'});location.href='/'}catch(e){error(e)}};start();
