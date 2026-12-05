import {VERSION,createProject,transition,exportData,exportText} from './core.js';
const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const KEY='upic.onset.v1';
let store={projects:[],selected:null}, page='home', qrTimer, timer, storageBroken=false, installPrompt;
try { const raw=localStorage.getItem(KEY); if(raw){store=JSON.parse(raw);if(!Array.isArray(store.projects))throw Error('Неверный формат данных');} }
catch {storageBroken=true;showError('Не удалось прочитать сохранённые данные. Не очищайте данные браузера. Сохраните резервную копию кнопкой ниже.');}
function showError(message){$('#error').textContent=message;$('#error').hidden=false;}
function toast(message){$('#toast').textContent=message;$('#toast').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('#toast').hidden=true,4500);}
function save(next){if(storageBroken)throw Error('Сохранённые данные повреждены. Запись остановлена, чтобы не потерять их.');try{localStorage.setItem(KEY,JSON.stringify(next));}catch{throw Error('Не удалось сохранить данные на телефоне. Действие НЕ записано. Освободите место и выгрузите журнал.');}store=next;}
function project(){return store.projects.find(p=>p.id===store.selected);}
function act(action){const next=structuredClone(store),i=next.projects.findIndex(p=>p.id===next.selected);next.projects[i]=transition(next.projects[i],action);save(next);}
function go(next){page=next;render();window.scrollTo(0,0);}
function button(label,action,cls='',extra=''){return `<button class="${cls}" data-action="${action}" ${extra}>${label}</button>`;}
function time(iso){return new Date(iso).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});}
function done(p,id){return p.intervals.some(x=>x.participantId===id);}
function number(p,id){const order=[...new Set([...p.intervals.map(x=>x.participantId),...(p.active?[p.active.participantId]:[])])];return order.indexOf(id)+1 || '—';}
function render(){
  clearInterval(qrTimer);
  const p=project();let html='';
  if(storageBroken){$('#app').innerHTML='<h1>Нужна проверка данных</h1>'+button('Скачать сохранённые данные','raw','primary wide');return;}
  if(page==='home'){
    html='<h1>Всё готово к съёмке?</h1><p class="muted">Список, выбор участника и время — в одном месте.</p>'+button('Новая съёмка','new','primary wide')+store.projects.map(p=>`<button class="project" data-action="open" data-id="${p.id}"><strong>${esc(p.title)}</strong><small>${p.participants.length} участников · ${p.intervals.length} интервалов${p.active?' · запись продолжается':''}</small></button>`).join('')+'<p class="footer">Данные хранятся только в этом браузере. После съёмки сохраняйте журнал в файл. Очистка данных сайта удалит локальные проекты.</p><div id="install-slot"></div>';
  }else if(page==='new'){
    html=button('К проектам','home','compact')+'<h1>Новая съёмка</h1><label for="title">Название проекта</label><input id="title" maxlength="120" placeholder="Например: Портреты · 6 декабря"><label for="roster-file">Загрузить готовый список (.txt)</label><input id="roster-file" type="file" accept=".txt,text/plain"><label for="names">Участники — по одному на строку</label><textarea id="names" placeholder="Вставьте список сюда"></textarea><p class="muted">Можно вставить список из сообщения. Имена должны отличаться.</p>'+button('Сохранить список','create','primary wide');
  }else if(!p){page='home';return render();
  }else if(page==='project'){
    html=button('К проектам','home','compact')+`<h1>${esc(p.title)}</h1><div class="card"><span class="eyebrow">Участники</span><h2 style="margin-top:10px">${p.participants.length} в списке · ${p.participants.filter(x=>done(p,x.id)).length} отснято</h2><p class="muted">${p.active?'Есть текущий участник. Запись времени продолжается.':'Сначала сфотографируйте QR камерой, затем выбирайте участников.'}</p></div>`+button(['shooting','paused'].includes(p.status)?'Продолжить съёмку':'Показать QR и начать','begin','primary wide')+`<div class="row">${button('Проверить журнал','review')}${button('Выгрузить','export')}</div><details><summary>Список участников</summary>${p.participants.map(x=>`<div class="log"><strong>${esc(x.name)}</strong>${button('Исправить имя','rename','',`data-id="${x.id}"`)}</div>`).join('')}</details>`+button('Добавить участника','add','wide');
  }else if(page==='qr'){
    html=button('К проекту','project','compact')+'<h1>Сфотографируйте QR</h1><p>Снимите этот экран <strong>той камерой, которой будете снимать участников</strong>. Сохраните контрольный кадр вместе с фотографиями.</p><div class="qr" id="qr"></div><div class="clock" id="qr-clock"></div><p class="hint">Код обновляется каждую секунду. В нём время UTC.</p>'+button('Сфотографировал · к участникам','shoot','primary wide')+'<p class="footer">PhotoSorter сможет использовать контрольный кадр для определения разницы часов. Автоматический импорт этого прототипа в PhotoSorter пока не реализован.</p>';
  }else if(page==='shoot'){
    const current=p.participants.find(x=>x.id===p.active?.participantId), remaining=p.participants.filter(x=>!done(p,x.id));
    const ordered=[...p.participants].sort((a,b)=>Number(done(p,a.id))-Number(done(p,b.id)));
    html=`<div class="row">${button('К проекту','project','compact')}${button('Контрольный QR','qr','compact')}</div><div class="active"><div class="eyebrow">${p.status==='paused'?'Пауза — время никому не назначается':'Сейчас снимаем'}</div><h2>${current?esc(current.name):'Выберите участника'}</h2><p>${current?'№ '+number(p,current.id)+' · начало '+time(p.active.start):'Нажмите на имя перед первым кадром'}</p></div><div class="row">${button('Пауза','pause','',p.status==='paused'?'disabled':'')}${button('Завершить','finish')}</div><div class="count">Осталось: ${remaining.length} из ${p.participants.length}</div><label class="sr" for="search">Найти участника</label><input id="search" type="search" placeholder="Имя или фамилия" autocomplete="off"><div id="people">${ordered.map(x=>`<button class="person ${done(p,x.id)?'done':''} ${current?.id===x.id?'current':''}" data-action="select" data-id="${x.id}" data-name="${esc(x.name.toLocaleLowerCase('ru'))}" ${current?.id===x.id?'disabled':''}><span class="number">${done(p,x.id)?'✓':number(p,x.id)}</span><span class="name">${esc(x.name)}<br><small>${current?.id===x.id?'Текущий участник':done(p,x.id)?'Отснят · можно снять ещё раз':'Выбрать для съёмки'}</small></span></button>`).join('')}</div><div class="row">${button('Добавить участника','add')}${button('Проверить журнал','review')}</div><p class="footer">Выбор сохраняется сразу. Текущий участник входит в число оставшихся до завершения его интервала.</p>`;
  }else if(page==='review'){
    const all=[...p.intervals,...(p.active?[{...p.active,end:null}]:[])];
    html=button('К проекту','project','compact')+'<h1>Проверка журнала</h1><p class="muted">Исправление имени не меняет время. Если забыли переключить участника, пометьте интервал для проверки.</p>'+(['shooting','paused'].includes(p.status)?button('Вернуться к съёмке','shoot','primary wide'):'')+all.map((x,i)=>`<div class="log"><strong>${i+1}. ${esc(p.participants.find(y=>y.id===x.participantId)?.name)}</strong><small>${time(x.start)} — ${x.end?time(x.end):'сейчас · интервал открыт'}</small>${x.needsReview?`<p>⚑ Проверить: ${esc(x.note||'Несколько участников')}</p>`:''}${button('Исправить имя','rename','',`data-id="${x.participantId}"`)}${button('Здесь несколько участников','flag','',`data-id="${x.id}"`)}</div>`).join('')+(!all.length?'<p class="empty">Записей пока нет.</p>':'')+`<div class="row">${button('Выгрузить журнал','export','primary')}</div>`;
  }else if(page==='export'){
    html=button('К проекту','project','compact')+'<h1>Сохраните результат</h1>'+ (p.active?'<div class="notice">Съёмка ещё идёт. В выгрузке текущий интервал будет отмечен как незавершённый.</div>':'')+`<div class="card"><h2>${esc(p.title)}</h2><p>${p.participants.length} участников · ${p.intervals.length} завершённых интервалов</p><p class="muted">JSON содержит точное время, идентификаторы и журнал действий. Текст удобно прочитать или переслать сообщением.</p></div>`+button('Скачать журнал JSON','json','primary wide')+`<div class="row">${button('Скачать текст','txt')}${button('Скопировать текст','copy')}</div>`+button('Поделиться файлом','share','wide')+'<p class="muted">Выберите Telegram в меню телефона. Без сети сохраните файл, а отправьте его позже. Если меню недоступно, прикрепите скачанный файл вручную.</p><p class="footer">Храните контрольный кадр QR вместе с исходными фотографиями. Формат обмена прототипа ещё не подключён к PhotoSorter.</p>';
  }
  $('#app').innerHTML=html;
  if(page==='qr'){updateQR();qrTimer=setInterval(updateQR,1000);}
  if(page==='home'&&installPrompt)$('#install-slot').innerHTML=button('Установить приложение','install','wide');
}
function updateQR(){try{const p=project(),at=new Date();const data={format:'upic.onset.clock',v:1,projectId:p.id,sessionId:p.sessionId,utc:at.toISOString(),offsetMinutes:-at.getTimezoneOffset()};const code=qrcode(0,'M');code.addData(JSON.stringify(data));code.make();$('#qr').innerHTML=code.createSvgTag({cellSize:4,margin:16,scalable:true});$('#qr svg').setAttribute('aria-label','Контрольный QR со временем');$('#qr-clock').textContent=at.toLocaleString('ru-RU');}catch(e){showError('Не удалось создать QR: '+e.message);}}
function download(content,name,type){const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
function filename(ext){return 'Upic-OnSet-'+project().id.slice(0,8)+'-'+new Date().toISOString().replace(/[:.]/g,'-')+'.'+ext;}
$('#app').addEventListener('input',e=>{if(e.target.id==='search'){const term=e.target.value.trim().toLocaleLowerCase('ru');document.querySelectorAll('.person').forEach(el=>el.hidden=!el.dataset.name.includes(term));}});
$('#app').addEventListener('change',async e=>{if(e.target.id==='roster-file'){try{const file=e.target.files[0];if(file){if(file.size>1000000)throw Error('Файл слишком большой. Выберите текстовый список до 1 МБ.');$('#names').value=await file.text();}}catch(err){showError(err.message);}}});
$('#app').addEventListener('click',async e=>{const b=e.target.closest('[data-action]');if(!b)return;$('#error').hidden=true;try{const action=b.dataset.action,p=project();
  if(['home','new','project','shoot','review','export'].includes(action)){go(action);return;}
  if(action==='raw'){download(localStorage.getItem(KEY)||'','upic-recovery.txt','text/plain');return;}
  if(action==='create'){const p=createProject($('#title').value,$('#names').value);save({...store,projects:[...store.projects,p],selected:p.id});go('project');}
  if(action==='open'){save({...store,selected:b.dataset.id});go('project');}
  if(action==='begin'){if(['shooting','paused'].includes(p.status))go('shoot');else{act({type:'start'});act({type:'qr'});go('qr');}requestPersistence();}
  if(action==='qr'){if(p.active){if(!confirm('Текущий интервал будет закрыт и начнётся пауза. Показать QR?'))return;act({type:'pause'});}act({type:'qr'});go('qr');}
  if(action==='select'){act({type:'select',id:b.dataset.id});render();}
  if(action==='pause'){act({type:'pause'});render();}
  if(action==='finish'){if(!confirm('Завершить съёмку? Можно будет продолжить в этом проекте позже.'))return;act({type:'finish'});go('review');}
  if(action==='add'){const name=prompt('Имя нового участника:');if(name===null)return;act({type:'add',name});render();}
  if(action==='rename'){const person=p.participants.find(x=>x.id===b.dataset.id),name=prompt('Уточните имя. Время всех интервалов останется прежним.',person.name);if(name===null)return;act({type:'rename',id:person.id,name});render();}
  if(action==='flag'){const note=prompt('Кто ещё попал в этот интервал? Напишите имена или пояснение. Точное время знать необязательно.');if(note===null)return;act({type:'flag',id:b.dataset.id,note});render();}
  if(action==='json')download(JSON.stringify(exportData(p),null,2),filename('json'),'application/json');
  if(action==='txt')download(exportText(p),filename('txt'),'text/plain;charset=utf-8');
  if(action==='copy'){try{await navigator.clipboard.writeText(exportText(p));toast('Текст скопирован');}catch{download(exportText(p),filename('txt'),'text/plain;charset=utf-8');toast('Буфер недоступен — текст сохранён в файл');}}
  if(action==='share'){const file=new File([JSON.stringify(exportData(p),null,2)],filename('json'),{type:'application/json'});if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file],title:p.title});}catch(e){if(e.name!=='AbortError')throw e;}}else{download(JSON.stringify(exportData(p),null,2),filename('json'),'application/json');toast('Файл сохранён. Прикрепите его в Telegram вручную.');}}
  if(action==='install'){await installPrompt.prompt();installPrompt=null;render();}
}catch(err){showError(err.message);}});
async function requestPersistence(){try{await navigator.storage?.persist?.();}catch{}}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;if(page==='home')render();});
render();
async function offlineSetup(){const box=$('#offline');if(!('serviceWorker'in navigator)||!isSecureContext){box.textContent='Для установки и работы без сети откройте приложение по HTTPS или на localhost.';return;}try{const reg=await navigator.serviceWorker.register('./sw.js');await navigator.serviceWorker.ready;const ready=()=>{box.textContent='✓ Готово к работе без интернета';box.classList.add('ready');};if(navigator.serviceWorker.controller)ready();else navigator.serviceWorker.addEventListener('controllerchange',ready,{once:true});if(reg.waiting)toast('Обновление готово. Закройте все окна приложения и откройте снова после выгрузки журнала.');}catch(e){box.textContent='Офлайн-подготовка не завершена. Не отключайте сеть: '+e.message;}}
offlineSetup();
if(['localhost','127.0.0.1'].includes(location.hostname)&&!storageBroken&&!store.projects.length){try{const response=await fetch('./local-roster.txt');if(response.ok){const p=createProject('Пробная съёмка · 31 участник',await response.text());if(!store.projects.length){save({...store,projects:[p],selected:p.id});render();}}}catch{/* Local roster is optional and never included in public assets. */}}
