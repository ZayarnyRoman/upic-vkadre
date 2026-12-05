export const VERSION = '0.1.0';
export function uid() { return crypto.randomUUID(); }
export function parseNames(text) {
  const names = text.split(/\r?\n/).map(x => x.trim().replace(/\s+/g, ' ')).filter(Boolean);
  if (!names.length) throw new Error('Добавьте хотя бы одного участника.');
  const keys = names.map(x => x.toLocaleLowerCase('ru'));
  if (new Set(keys).size !== keys.length) throw new Error('Есть одинаковые имена. Дополните их отчеством или другим обозначением.');
  return names;
}
export function createProject(title, text, at = new Date().toISOString()) {
  return {id:uid(), title:title.trim() || 'Новая съёмка', createdAt:at, participants:parseNames(text).map(name=>({id:uid(),name})), intervals:[], events:[], active:null, sessionId:null, status:'ready'};
}
export function transition(project, action, at = new Date().toISOString()) {
  const p = structuredClone(project);
  const now = Date.parse(at);
  const last = p.events.at(-1);
  if (!Number.isFinite(now) || (last && now < Date.parse(last.at))) throw new Error('Часы телефона переведены назад. Верните правильное время перед продолжением.');
  const close = () => { if (p.active) { p.intervals.push({...p.active, end:at}); p.active=null; } };
  if (action.type === 'start') {
    if (p.status === 'shooting' || p.status === 'paused') throw new Error('Съёмка уже идёт.');
    p.sessionId=uid(); p.status='shooting';
  } else if (action.type === 'select') {
    if (!['shooting','paused'].includes(p.status)) throw new Error('Сначала откройте QR и начните съёмку.');
    if (!p.participants.some(x=>x.id===action.id)) throw new Error('Участник не найден.');
    if (p.active?.participantId===action.id) return p;
    close(); p.active={id:uid(), participantId:action.id, start:at, sessionId:p.sessionId}; p.status='shooting';
  } else if (action.type === 'pause') {
    if (p.status !== 'shooting') throw new Error('Съёмка не идёт.');
    close(); p.status='paused';
  } else if (action.type === 'finish') {
    if (!['shooting','paused'].includes(p.status)) throw new Error('Съёмка уже завершена.');
    close(); p.status='finished';
  } else if (action.type === 'add') {
    const name=parseNames(action.name)[0];
    if (p.participants.some(x=>x.name.toLocaleLowerCase('ru')===name.toLocaleLowerCase('ru'))) throw new Error('Такое имя уже есть. Уточните имя участника.');
    p.participants.push({id:uid(),name});
  } else if (action.type === 'rename') {
    const name=parseNames(action.name)[0];
    if (p.participants.some(x=>x.id!==action.id && x.name.toLocaleLowerCase('ru')===name.toLocaleLowerCase('ru'))) throw new Error('Такое имя уже есть. Уточните имя участника.');
    const person=p.participants.find(x=>x.id===action.id);
    if (!person) throw new Error('Участник не найден.');
    person.name=name;
  } else if (action.type === 'flag') {
    const interval = p.intervals.find(x=>x.id===action.id) || (p.active?.id===action.id ? p.active : null);
    if (!interval) throw new Error('Интервал не найден.');
    interval.note=action.note.trim(); interval.needsReview=true;
  } else if (action.type !== 'qr') throw new Error('Неизвестное действие.');
  p.events.push({id:uid(), ...action, at, utcOffsetMinutes:-new Date(at).getTimezoneOffset(), sessionId:p.sessionId});
  return p;
}
export function exportData(p) {
  return {format:'upic.onset', schemaVersion:1, appVersion:VERSION, exportedAt:new Date().toISOString(), timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone, intervalRule:'start-inclusive,end-exclusive', project:structuredClone(p)};
}
export function exportText(p) {
  const names = new Map(p.participants.map(x=>[x.id,x.name]));
  const intervals=[...p.intervals, ...(p.active?[{...p.active,end:null}]:[])];
  return ['Upic.НаСъёмке — '+p.title,'Время UTC. Начало включительно, конец не включительно.', '', ...intervals.map((x,i)=>`${i+1}. ${names.get(x.participantId)}\n${x.start} — ${x.end || 'НЕ ЗАВЕРШЁН'}${x.needsReview?'\nПРОВЕРИТЬ: '+(x.note||'Несколько участников'):''}`), '', 'Список участников:', ...p.participants.map(x=>x.name)].join('\n');
}
