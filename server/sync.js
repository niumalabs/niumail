import {reportParts,weeklyTerms} from '../insights.js'
import {createHash,randomUUID} from 'node:crypto'
import {imapList,imapRead,problem} from './reader.js'
import {cloudList,cloudRead} from './cloud.js'
import {extractReport} from '../report.js'

export const digest=value=>createHash('sha256').update(value).digest('hex')
export const mailboxKey=a=>digest(JSON.stringify([a.provider,a.host||'',a.user]))
export const interval=15*60*1000

export function syncStore(db){
  db.exec(`
    CREATE TABLE IF NOT EXISTS remembered(owner TEXT,id TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS sync_rules(box TEXT PRIMARY KEY,rule TEXT);
    CREATE TABLE IF NOT EXISTS seen_mail(box TEXT,mid TEXT, PRIMARY KEY(box,mid));
    CREATE TABLE IF NOT EXISTS pending_mail(id TEXT PRIMARY KEY,box TEXT,mid TEXT,day TEXT,payload TEXT);
    CREATE INDEX IF NOT EXISTS pending_box ON pending_mail(box,day);
  `)
  return {
    profiles(owner){return db.prepare('SELECT id FROM remembered WHERE owner=?').all(owner).map(r=>r.id)},
    register(owner,id){db.prepare('INSERT OR IGNORE INTO remembered VALUES(?,?)').run(owner,id)},
    unregister(owner,id){db.prepare('DELETE FROM remembered WHERE owner=? AND id=?').run(owner,id)},
    rule(box){
      const row=db.prepare('SELECT rule FROM sync_rules WHERE box=?').get(box)
      return row?JSON.parse(row.rule):{enabled:false,subject:'周报',from:'',last:0,warnings:[]}
    },
    set(box,rule){db.prepare('INSERT OR REPLACE INTO sync_rules VALUES(?,?)').run(box,JSON.stringify(rule))},
    seen(box,mid){return !!db.prepare('SELECT 1 FROM seen_mail WHERE box=? AND mid=?').get(box,mid)},
    enqueue(box,mid,parts){
      db.exec('BEGIN IMMEDIATE')
      try{
        const inserted=db.prepare('INSERT OR IGNORE INTO seen_mail VALUES(?,?)').run(box,mid).changes
        if(inserted){
          for(const p of parts){
            const id=randomUUID()
            db.prepare('INSERT INTO pending_mail VALUES(?,?,?,?,?)').run(id,box,mid,p.date,JSON.stringify({...p,queueId:id}))
          }
        }
        db.exec('COMMIT')
        return inserted
      }catch(e){db.exec('ROLLBACK');throw e}
    },
    count(box){return db.prepare('SELECT count(*) n FROM pending_mail WHERE box=?').get(box).n},
    pending(box){
      return db.prepare('SELECT payload FROM pending_mail WHERE box=? ORDER BY day DESC,rowid LIMIT 20')
        .all(box).map(r=>JSON.parse(r.payload))
    },
    dismiss(box,id){db.prepare('DELETE FROM pending_mail WHERE box=? AND id=?').run(box,id)}
  }
}

export async function collect(store,account,create){
  const box=mailboxKey(account)
  const rule=store.rule(box)
  const query={seen:(validity,id)=>store.seen(box,JSON.stringify([validity,id])),subject:rule.subject,subjects:rule.smart?weeklyTerms:undefined,from:rule.from,since:new Date(Date.now()-31*86400000)}
  const warnings=[]
  let added=0
  const active=()=>!account.disconnected&&store.rule(box).version===rule.version
  try{
    const list=account.token?await cloudList(account,query):await imapList(account,query,create)
    if(list.more)warnings.push('本轮最多处理 20 封，后续归集会跳过已处理的邮件。若持续提示请缩小筛选范围。')
    const key=m=>JSON.stringify([list.validity||'',m.id])
    const fresh=list.messages.filter(m=>!store.seen(box,key(m))&&(!rule.smart||query.subjects.some(v=>m.title.includes(v))))
    if(fresh.length&&active()){
      const result=account.token?await cloudRead(account,fresh):await imapRead(account,fresh,list.validity,create)
      warnings.push(...result.warnings)
      for(const m of fresh){
        if(!active())return
        const parts=result.parts.filter(p=>p.messageId===m.id).flatMap(reportParts)
        if(!parts.length)continue
        if(parts.some(p=>p.body.length>100000)){
          warnings.push(m.title+' · 正文过长，请手动拆分')
          continue
        }
        if(store.enqueue(box,key(m),parts))added+=parts.length
      }
    }
  }catch(e){
    warnings.push(e.public?e.message:'归集失败，请检查连接。')
  }
  if(active())store.set(box,{...rule,last:Date.now(),added,warnings})
}

export function pendingReports(store,box){
  return store.pending(box).map(p=>({...p,count:extractReport(p.body).items.length}))
}

export function updateRule(store,box,input){
  const subject=input.smart===true?'周报':String(input.subject||'').trim()
  const from=String(input.from||'').trim()
  if(!subject||subject.length>100||from.length>160)throw problem('请填写有效的周报主题关键词。')
  store.set(box,{enabled:input.enabled===true,smart:input.smart===true,subject,from,last:0,version:randomUUID(),warnings:[]})
}
