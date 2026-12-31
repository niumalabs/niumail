import {matterStore} from './matters.js'
import {dispatches} from './dispatch.js'
import {isWeekly,isReply} from '../insights.js'
import {addressRecord} from './address.js'
import {workDeltas} from './deltas.js'
import {defaultCenter,validateCenter,matchesEntryFilter,matchesMailbox} from '../intelligence.js'
import {normalizeLine} from '../timeline.js'
import {eventOf} from '../projects.js'
import {randomUUID} from 'node:crypto'
import {digest,mailboxKey} from './sync.js'
import {problem} from './reader.js'
import {classify,address} from '../organize.js'
import {dateKey} from '../mail.js'

const clean=(v,n=200)=>String(v??'').trim().slice(0,n)
export function source(a,folder,validity,m){
  const box=mailboxKey(a)
  const id=digest(JSON.stringify([box,folder,m.validity||validity||'',m.id]))
  return {id,box,folder,mailbox:a.user,title:m.title,from:m.from,to:m.to,cc:m.cc,date:m.date,
    provider:a.provider,thread:m.thread,replyTo:m.replyTo,messageId:m.messageId,stamp:m.stamp}
}
export function workStore(db){
  db.exec(`CREATE TABLE IF NOT EXISTS work(id TEXT PRIMARY KEY,kind TEXT,data TEXT);
    CREATE INDEX IF NOT EXISTS work_kind ON work(kind);
    CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY,name TEXT,mailbox TEXT,category TEXT,title TEXT,day TEXT,content BLOB)`)
  const all=kind=>db.prepare('SELECT data FROM work WHERE kind=? ORDER BY rowid DESC').all(kind).map(r=>JSON.parse(r.data))
  const put=(kind,item)=>db.prepare('INSERT INTO work VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE kind=excluded.kind').run(item.id,kind,JSON.stringify(item))
  const normalizeWatch=w=>({...w,line:normalizeLine(w.line)})
  const center=()=>all('center')[0]||defaultCenter()
  const subscriptions=()=>center().entries.filter(e=>e.visible&&e.collect)
  const read=()=>({matters:all('matter'),desk:all('desk'),center:center(),contacts:all('contact'),signatures:all('signature'),watches:all('watch').map(normalizeWatch),projects:all('project'),drafts:all('draft'),capabilities:all('capability').map(normalizeWatch),rules:all('rule'),tasks:all('task').filter(t=>!t.removed),files:db.prepare('SELECT id,name,mailbox,title,day,length(content) AS size FROM files ORDER BY rowid DESC').all()})
  const matters=matterStore(db,all,put)
  const dispatch=dispatches(db,matters)
  const delta=workDeltas(db,read)
  function change({op,id,item={},patch={}},since){
    if(op==='matter')matters.edit(Array.isArray(item)?item:[item])
    else if(op==='desk')matters.options(item)
    else if(op==='reconcile'){
      if(!item.box||!Array.isArray(item.messages)||item.messages.length>20)throw problem('请按邮箱重新核对')
      matters.inspect(item.box,item.messages)
    }else if(op==='center'){
      const existing=center()
      if(item.version!==existing.version)throw problem('栏目设置已在另一窗口更新，请关闭后重新编辑。',409)
      let config
      try{config=validateCenter(item)}catch(e){throw problem(e.message)}
      put('center',{...config,id:'center',version:existing.version+1})
    }else if(['project','watch','draft','capability','contact','signature'].includes(op)){
      const key=id||(op==='draft'&&/^[a-f0-9-]{36}$/i.test(item.key)?item.key:randomUUID())
      if(!id&&op==='draft'&&db.prepare('SELECT 1 FROM work WHERE id=?').get(key))throw problem('草稿已存在，请重新打开')
      if(id&&!all(op).some(x=>x.id===key))throw problem('记录不存在，请刷新')
      if(op==='draft'&&id&&dispatch.guard(id,patch,item.expected))return delta(since)
      if(patch.remove)db.prepare('DELETE FROM work WHERE kind=? AND id=?').run(op,key)
      else if(['contact','signature'].includes(op))put(op,addressRecord(op,key,item,all(op)))
      else if(op==='draft'){
        if((item.body||'').length>60000||(item.title||'').length>500||[item.to,item.cc,item.bcc].some(v=>v?.length>1000))throw problem('草稿过长，请缩短正文、主题或收件人')
        put(op,{id:key,...matters.linked(item),revision:randomUUID(),mailbox:clean(item.mailbox),box:clean(item.box),originalMailbox:clean(item.originalMailbox),to:clean(item.to,1000),cc:clean(item.cc,1000),bcc:clean(item.bcc,1000),pending:(item.pending||[]).slice(0,10).map(n=>String(n).slice(0,200)),title:clean(item.title,500),body:String(item.body??""),reply:clean(item.reply,1024),updated:Date.now()})
      }else{
        const name=clean(item.name)
        if(!name)throw problem('名称不能为空')
        put(op,{id:key,name,terms:clean(item.terms,500),line:clean(item.line,1000),mute:!!item.mute,events:Array.isArray(item.events)?item.events.map(e=>clean(e)):[],since:Number(item.since)||Date.now()})
      }
    }else if(op==='rule'){
      const r={id:id||randomUUID(),mailbox:clean(item.mailbox),sender:clean(item.sender),subject:clean(item.subject),
        tag:clean(item.tag,32),enabled:item.enabled!==false,exact:!!item.exact,action:item.action}
      if(id&&!all('rule').some(x=>x.id===id))throw problem('规则不存在')
      if(!r.sender&&!r.subject&&!r.mailbox)throw problem('请至少填写一个匹配条件')
      if(!['关注','静音','待处理','分类'].includes(r.action)||r.action==='分类'&&!r.tag)throw problem('请填写分类标签并选择动作')
      put('rule',r)
    }else if(op==='deleteRule')db.prepare("DELETE FROM work WHERE id=? AND kind='rule'").run(id)
    else if(op==='deleteFile'){
      db.prepare('DELETE FROM filetext WHERE id=?').run(id)
      db.prepare('DELETE FROM files WHERE id=?').run(id)
    }
    else if(op==='task'||op==='remove'){
      if(!/^[a-f0-9]{64}$/.test(id))throw problem('邮件标识无效，请刷新')
      const old=JSON.parse(db.prepare("SELECT data FROM work WHERE kind='task' AND id=?").get(id)?.data||'null')
      if(op==='remove')put('task',{id,removed:true})
      else{
        if((!old||old.removed)&&(!item.box||!item.title||!item.mailbox))throw problem('请重新打开邮件')
        const t=old&&!old.removed?old:{id,box:clean(item.box),title:clean(item.title,500),mailbox:clean(item.mailbox),
          stamp:Number(item.stamp)||0,provider:clean(item.provider),folder:clean(item.folder),to:clean(item.to,2000),cc:clean(item.cc,2000),from:clean(item.from),date:clean(item.date),thread:clean(item.thread,1024),replyTo:clean(item.replyTo,1024),messageId:clean(item.messageId,1024),state:'',body:''}
        if(item.body)t.body=clean(item.body,32000)
        if(Number.isSafeInteger(patch.later)&&patch.later>=0)t.later=patch.later
        if(patch.state==='已完成')t.later=0
        if(typeof patch.star==='boolean')t.star=patch.star
        if(patch.due===''||/^\d{4}-\d{2}-\d{2}$/.test(patch.due))t.due=patch.due
        if(['','待处理','等回复','已完成'].includes(patch.state)){
          if(patch.state==='等回复'&&t.state!=='等回复'){t.since=Date.now();delete t.reply}
          t.state=patch.state
        }
        put('task',t)
      }
    }else throw problem('无效操作')
    return delta(since)
  }
  const waiting=box=>db.prepare("SELECT data FROM work WHERE kind='task' AND json_extract(data,'$.state')='等回复' AND json_extract(data,'$.box')=?").all(box).map(row=>JSON.parse(row.data))
  return {read,change,delta,dispatch,matters,rules:()=>all('rule'),
    start(a,now){
      const since=waiting(mailboxKey(a)).reduce((start,t)=>Math.min(start,t.since),now-86400000)
      return new Date(since-300000)
    },
    needed(a){return matters.has(mailboxKey(a))||subscriptions().some(e=>matchesMailbox(e,a.user))||all('project').some(r=>!r.mute)||waiting(mailboxKey(a)).length||all('rule').some(r=>r.enabled&&['关注','待处理'].includes(r.action)&&(!r.mailbox||address(r.mailbox)===address(a.user)))},
    observe(a,{messages,validity}){
      const box=mailboxKey(a)
      matters.inspect(box,messages.map(m=>source(a,'inbox',validity,m)))
      const topics=subscriptions(),projects=all('project'),rules=all('rule'), waits=waiting(mailboxKey(a))
      for(const m of [...messages].sort((a,b)=>(b.stamp||0)-(a.stamp||0))){
        const item=source(a,'inbox',validity,m)
        const {priority,todo,tags}=classify(rules,item)
        const subscribed=topics.some(e=>matchesEntryFilter(e,{...item,tags}))
        const event=eventOf(item)
        const project=event&&projects.find(p=>p.name.toLowerCase()===event.project.toLowerCase())
        const followed=project&&!project.mute&&(!project.events.length||project.events.includes(event.type))
        if((priority==='关注'||(todo||followed||subscribed)&&priority!=='静音')&&!db.prepare('SELECT 1 FROM work WHERE id=?').get(item.id)){
          put('task',{...item,state:todo?'待处理':'',body:''})
        }
        if(address(m.from)===address(a.user)||!m.stamp)continue
        for(const t of waits){
          if(t.state!=='等回复'||m.stamp<=t.since||item.id===t.id)continue
          if(isWeekly(m.title)&&!isReply(m.title))continue
          if(!(t.thread&&m.thread===t.thread||t.messageId&&m.replyTo===t.messageId))continue
          t.state='待处理'
          t.later=0
          t.reply={id:item.id,stamp:m.stamp,title:m.title,from:m.from,date:m.date}
          put('task',t)
        }
      }
    },
    save(meta,content,since){
      const name=clean(meta.name).replace(/[\\/:\x00-\x1f]/g,'_')
      if(!name||!content.length||content.length>10485760)throw problem('请选择 10 MB 以内的非空文件')
      const mailbox=clean(meta.mailbox),title=clean(meta.title)
      const ref=clean(meta.source),hash=digest(content)
      // Older file identifiers included a label. Keep the original ID and index on re-archive.
      const prior=db.prepare("SELECT id,category FROM files WHERE name=? AND mailbox=? AND title=? AND category<>''").all(name,mailbox,title)
      if(prior.some(f=>f.id===digest(JSON.stringify([name,mailbox,title,f.category,ref,hash]))))return delta(since)
      const id=digest(JSON.stringify([name,mailbox,title,ref,hash]))
      db.prepare('INSERT OR IGNORE INTO files VALUES(?,?,?,?,?,?,?)').run(id,name,mailbox,'',title,clean(meta.day)||dateKey(),content)
      return delta(since)
    },
    file(id){
      const f=db.prepare('SELECT name,content FROM files WHERE id=?').get(id)
      if(!f)throw problem('附件不存在',404)
      return {name:f.name,data:Buffer.from(f.content).toString('base64')}
    }
  }
}
