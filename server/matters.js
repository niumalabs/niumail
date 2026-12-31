import {randomUUID,createHash} from 'node:crypto'
import {problem} from './reader.js'
import {roles,validDay,proposals,sensitive,trimText} from '../executive.js'
import {evidenceNames,relate,refOf,activeEvents,viewOf,sameBox} from '../briefing.js'
import {dateKey} from '../mail.js'

const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex')
const text=(s,n=200)=>typeof s==='string'?s.trim().slice(0,n):''
const need=(s,n=200,label='内容')=>{
  if(!text(s,n)||s.trim().length>n)throw problem('请填写'+n+'字以内的'+label)
  return text(s,n)
}
const day=v=>{
  if(v&&!validDay(v))throw problem('日期无效，请重新选择')
  return v||''
}
const stamp=v=>Number.isSafeInteger(v)&&v>0&&v<8640000000000000?v:0
const uuid=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v)
const key=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)
const oneOf=(v,allowed)=>{if(!allowed.includes(v))throw problem('跟进字段无效');return v}
const maxEvents=500
const role=v=>oneOf(v,Object.keys(roles))
const list=v=>Array.isArray(v)?v:[]
function checkSource(s,box){
  if(!s||s.session||(!key(s.box)&&s.box!=='local:'+s.id)||!s.id||box&&!sameBox(s,box))throw problem('只能记录同一来源邮箱的邮件')
  const origin={id:need(s.id,200),box:s.box,mailbox:need(s.mailbox,254),provider:text(s.provider),folder:text(s.folder)||'inbox',
    title:text(s.title,500)||'（无主题）',from:text(s.from,500),date:day(s.date),stamp:stamp(s.stamp),to:text(s.to,1024),cc:text(s.cc,1024),
    messageId:text(s.messageId,1024),replyTo:text(s.replyTo,1024),thread:text(s.thread,1024),
    quote:typeof s.quote==='string'?s.quote.slice(0,1200):'',start:Number.isSafeInteger(s.start)&&s.start>=0?s.start:-1,
    attachment:text(s.attachment,240),page:text(s.page,64),incomplete:!!s.incomplete}
  if(!origin.quote.trim()||['drafts','trash'].includes(origin.folder))throw problem('请先选择一段原文')
  return origin
}
const fields=['topic','label','expected','owner','due','dueDay','review','request','plan','decision','need','role','group']
function values(v){
  const clean={}
  for(const k of fields){
    if(!Object.hasOwn(v,k))continue
    if(['request','plan','decision','review','dueDay'].includes(k))clean[k]=day(v[k])
    else if(k==='role')clean.role=role(v.role)
    else if(k==='group')clean.group=need(v.group,240)
    else if(k==='expected')clean.expected=need(v.expected,640,'预期结果')
    else if(['label','topic'].includes(k))clean[k]=need(v[k],200,'议题或事项')
    else clean[k]=text(v[k],k==='need'?500:140)
  }
  return clean
}
function make(v){
  const o=checkSource(v.origin)
  const id=v.id&&uuid(v.id)?v.id:randomUUID()
  const safe=values({...v,topic:trimText(v.topic||o.title,200),label:v.label||trimText(v.expected,64),role:v.role||'wait',expected:v.expected,group:v.group||o.id})
  const initial={...safe,owner:safe.owner||'',need:safe.need||'',review:safe.review||''}
  return {id,box:o.box,mailbox:o.mailbox,origin:o,...initial,initial,reason:text(v.reason),scene:text(v.scene,60),
    kind:oneOf(v.kind||'other',['scope','meeting','network','tuning','repro','product','other']),
    requestRaw:text(v.requestRaw,80),decisionRaw:text(v.decisionRaw,80),planRaw:text(v.planRaw,80),promised:!!v.promised,
    sensitive:!!v.sensitive||sensitive(o.title+' '+o.quote),
    milestones:list(v.milestones).slice(0,12).map(h=>({quote:typeof h.quote==='string'?h.quote.slice(0,400):'',stage:text(h.stage,40),start:Number.isSafeInteger(h.start)?h.start:-1})),
    events:[],created:Date.now(),updated:Date.now(),revision:1,seen:0}
}
const sourceActions=['observed','link']
const eventActions=['edit','decide','need','note','verify','cancel','reopen','unlink','accept','undo','link','join','split']
const types=Object.keys(evidenceNames)
const outcomes=['answer','reported','conflict','progress','promise','receipt']
function normalizeEvent(action,v,t){
  const e={action,id:randomUUID(),stamp:Date.now()}
  if(action==='edit'){
    e.fields=values(v)
    if('role' in e.fields)e.role=e.fields.role
  }else if(['join','split'].includes(action)){
    e.fields=values({group:v.group,topic:v.topic})
  }else if(action==='link'||action==='observed'){
    e.source=checkSource(v.source,t)
    e.type=oneOf(v.type,action==='link'?outcomes:types)
    e.reason=action==='link'?'本人选择的原文':text(v.reason)
    if(action==='observed'){
      e.ask=['decision','reply'].includes(v.ask)?v.ask:''
      e.question=text(v.question,640)
      e.scope=['in','out'].includes(v.scope)?v.scope:''
      if(v.suggested)e.suggested=oneOf(v.suggested,types)
    }
  }else if(['accept','unlink','undo'].includes(action)){
    e.target=need(v.target,80)
    if(action==='accept')e.type=oneOf(v.type,outcomes)
  }else if(['sent','partial'].includes(action)){
    e.messageId=text(v.messageId,1024);e.count=Number.isSafeInteger(v.count)?v.count:0
    e.mode=text(v.mode,30)
  }else if(action!=='reopen'){
    e.note=need(v.note,1000,action==='verify'?'核实依据':'记录内容')
    e.when=day(v.when)||dateKey()
    e.who=['note','decide'].includes(action)?need(v.who,100,'确认人'):text(v.who,100)||'我'
    e.basis=text(v.basis,500)
    if(action==='decide'||action==='need'){
      e.fields=values(v)
      if(action==='need')e.fields.need=e.note.slice(0,500)
      else e.fields.need=''
    }
    if(action==='verify')e.basedOn=text(v.basedOn,80)
  }
  return e
}
function reconstruct(t){
  const restored={...t}
  for(const k of fields)delete restored[k]
  Object.assign(restored,t.initial)
  for(const e of activeEvents(t))if(e.fields)Object.assign(restored,e.fields)
  return restored
}
function apply(t,action,v){
  const events=activeEvents(t),current=viewOf(t)
  const e=normalizeEvent(action,v,t)
  if(action==='verify'){
    if(current.reviewConflict)throw problem('请先重新确认意见或恢复跟进，再核实结果')
    if(current.closed)throw problem('事项已经结束')
    e.basedOn=current.proof?.id||''
  }
  if(action==='accept'||action==='unlink'){
    const target=events.find(x=>x.id===e.target&&sourceActions.includes(x.action))
    if(!target||action==='accept'&&(target.type!=='candidate'||events.some(x=>x.action==='accept'&&x.target===e.target)))throw problem('关联已更新，请重新打开')
  }
  if(action==='undo'){
    const prior=t.events.find(x=>x.id===e.target)
    if(!prior||['undo','observed','sent','partial'].includes(prior.action)||t.events.some(x=>x.action==='undo'&&x.target===e.target))throw problem('这条记录无法撤销')
  }
  if(action==='link'&&events.some(x=>x.source?.id===e.source.id&&x.source.quote===e.source.quote&&x.source.start===e.source.start))throw problem('这段依据已经在跟进中')
  if(t.events.length>=maxEvents)throw problem('记录较多，请另建跟进项')
  return reconstruct({...t,events:[...t.events,e]})
}
// Restores go through the same allowlist as live edits. No imported switch can
// turn on reading a mailbox, enable notification permissions or start a send.
export function restoredMatter(v){
  if(!uuid(v.id)||!v.initial||!Array.isArray(v.events)||v.events.length>maxEvents)throw problem('跟进记录无效')
  const t=make({...v,...values(v.initial)})
  if(!sameBox(t,v))throw problem('跟进账号不符')
  t.events=v.events.map(x=>{
    if(!uuid(x.id))throw problem('记录编号无效')
    const action=oneOf(x.action,[...eventActions,'observed','sent','partial'])
    const e=normalizeEvent(action,{...x,...values(x.fields||{})},t)
    return {...e,id:x.id,stamp:stamp(x.stamp)}
  })
  return reconstruct({...t,created:stamp(v.created),updated:stamp(v.updated),seen:stamp(v.seen),revision:1})
}

export function matterStore(db,all,put){
  const get=db.prepare("SELECT data FROM work WHERE kind='matter' AND id=?")
  const exists=db.prepare('SELECT 1 FROM work WHERE id=?')
  const byBox=db.prepare("SELECT data FROM work WHERE kind='matter' AND json_extract(data,'$.box')=?")
  const any=db.prepare("SELECT 1 FROM work WHERE kind='matter' AND json_extract(data,'$.box')=? LIMIT 1")
  const read=id=>JSON.parse(get.get(id)?.data||'null')
  const rows=box=>byBox.all(box).map(r=>JSON.parse(r.data))
  const pref=box=>JSON.parse(db.prepare("SELECT data FROM work WHERE kind='desk' AND id=?").get('desk-'+box)?.data||'{}')
  function atomic(run){
    db.exec('BEGIN IMMEDIATE')
    try{const r=run();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}
  }
  function write(t,changed=true){
    const next={...t,updated:changed?Math.max(Date.now(),t.updated+1):t.updated,revision:t.revision+1}
    put('matter',next)
    return next
  }
  function add(v){
    const t=make(v)
    if(exists.get(t.id))throw problem('跟进项已存在，请重新打开',409)
    const same=rows(t.box).find(i=>i.origin.id===t.origin.id&&i.origin.start===t.origin.start&&i.origin.quote===t.origin.quote&&i.expected===t.expected)
    if(same)throw problem('这段原文已经跟进，请修改已有记录',409)
    put('matter',t)
    return t
  }
  function change(v){
    if(v.action==='create')return add(v)
    const t=uuid(v.id)&&read(v.id)
    if(!t||v.box!==t.box)throw problem('找不到本邮箱的跟进项，请刷新',409)
    if(v.action==='seen'){
      if(t.updated===v.updated&&t.seen<t.updated)put('matter',{...t,seen:t.updated})
      return
    }
    if(t.revision!==v.revision)throw problem('跟进项有新内容，请刷新后再确认',409)
    if(v.action==='remove'){
      if(all('draft').some(d=>d.matterIds?.includes(t.id)))throw problem('有关联草稿，请先在草稿箱处理')
      db.prepare("DELETE FROM work WHERE kind='matter' AND id=?").run(t.id)
      return
    }
    if(v.action==='join'){
      const other=uuid(v.with)&&read(v.with)
      if(!sameBox(t,other)||t.id===other.id)throw problem('只能合并同邮箱的其他议题')
      v={...v,group:other.group,topic:other.topic}
    }
    if(v.action==='split')v={...v,group:randomUUID(),topic:v.topic||t.topic}
    if(v.action==='edit'||v.action==='decide'||v.action==='need'){
      const {group,...safe}=v
      v=safe
    }
    return write(apply(t,oneOf(v.action,eventActions),v))
  }
  function edit(items){
    if(!Array.isArray(items)||!items.length||items.length>60)throw problem('请先选择跟进项')
    atomic(()=>items.forEach(change))
  }
  function options(item){
    if(!key(item.box))throw problem('请选择邮箱')
    const old=pref(item.box)
    if((item.revision||0)!==(old.revision||0))throw problem('邮箱选项有变化，请刷新再试',409)
    put('desk',{id:'desk-'+item.box,box:item.box,mailbox:need(item.mailbox,254),aliases:text(item.aliases,300),
      sent:item.sent===true,revision:(old.revision||0)+1})
  }
  function linked(item){
    const ids=list(item.matterIds)
    if(!ids.length)return {}
    if(ids.length>24||!ids.every(i=>uuid(i)&&sameBox(read(i),item)))throw problem('跟进草稿必须使用原邮箱，或先解除关联')
    return {matterIds:[...new Set(ids)],purpose:oneOf(item.purpose,['follow','ask','reply','direction','outside'])}
  }
  function delivered(draft,result){
    const partial=!!result.rejected?.length
    for(const id of list(draft.matterIds)){
      const t=read(id)
      if(!sameBox(t,draft)||t.events.length>=maxEvents)continue
      write(apply(t,partial?'partial':'sent',{count:result.accepted.length,mode:draft.purpose,messageId:result.messageId}))
    }
    if(partial||!draft.box||!pref(draft.box).sent)return
    const m={id:hash([draft.id,draft.revision]),box:draft.box,mailbox:draft.mailbox,folder:'sent',from:draft.mailbox,to:draft.to,
      title:draft.title,date:dateKey(),stamp:Date.now(),messageId:result.messageId||'',body:draft.body}
    for(const p of proposals(m).filter(x=>x.role==='mine')){
      if(rows(m.box).some(t=>t.origin.messageId&&t.origin.messageId===m.messageId&&t.origin.quote===p.quote))continue
      add({...p,origin:refOf(m,p)})
    }
  }
  function inspect(box,messages){
    if(!key(box)||!messages?.length)return
    const current=rows(box)
    if(!current.length)return
    const aliases=pref(box).aliases
    const pending=new Map()
    for(const m of messages.filter(m=>m?.box===box&&m.folder==='inbox'&&m.id).sort((a,b)=>(a.stamp||0)-(b.stamp||0))){
      for(const [i,prior] of current.entries()){
        const existing=prior.events.find(e=>e.action==='observed'&&(e.source.id===m.id||m.messageId&&e.source.messageId===m.messageId))
        if(existing?existing.type!=='header'||!m.body:prior.events.length>=maxEvents)continue
        const match=relate(prior,m,aliases,current)
        if(!match||existing&&match.type==='header')continue
        const e=normalizeEvent('observed',match,prior)
        const events=existing?prior.events.map(a=>a===existing?{...e,id:a.id}:a):[...prior.events,e]
        const next={...prior,events}
        current[i]=next;pending.set(next.id,next)
      }
    }
    if(pending.size)atomic(()=>{for(const t of pending.values())write(t)})
  }
  return {edit,options,inspect,linked,delivered,atomic,rows,pref,has:box=>!!any.get(box)}
}
