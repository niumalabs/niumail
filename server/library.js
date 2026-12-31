import {restoredMatter} from './matters.js'
import {dailyBackups} from './backups.js'
import {addressRecord} from './address.js'
import {scrypt,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto'
import {promisify} from 'node:util'
import {problem} from './reader.js'
import {searchIndex} from './search.js'
import {reportKey} from '../timeline.js'

const derive=promisify(scrypt)
const format='NiuMail-1'
async function key(password,salt){
  if(typeof password!=='string'||password.length<12||password.length>512)throw problem('备份密码需为 12 到 512 个字符')
  return derive(password,salt,32,{N:65536,r:8,p:1,maxmem:128*1024*1024})
}
async function seal(data,password){
  const salt=randomBytes(16),nonce=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',await key(password,salt),nonce)
  const bytes=Buffer.concat([cipher.update(JSON.stringify(data),'utf8'),cipher.final()])
  return Buffer.concat([salt,nonce,cipher.getAuthTag(),bytes]).toString('base64')
}
async function unseal(input,password){
  try{
    const bytes=Buffer.from(input,'base64')
    const cipher=createDecipheriv('aes-256-gcm',await key(password,bytes.subarray(0,16)),bytes.subarray(16,28))
    cipher.setAuthTag(bytes.subarray(28,44))
    const data=JSON.parse(Buffer.concat([cipher.update(bytes.subarray(44)),cipher.final()]))
    if(data.format!==format)throw Error()
    return data
  }catch{throw problem('密码错误或备份损坏，数据未导入')}
}

export function library(db,directory){
  db.exec(`CREATE TABLE IF NOT EXISTS boxprefs(box TEXT PRIMARY KEY,prefs TEXT);
    CREATE TABLE IF NOT EXISTS filetext(id TEXT PRIMARY KEY,body TEXT);`)
  const query=(sql,...args)=>db.prepare(sql).all(...args)
  const run=(sql,...args)=>db.prepare(sql).run(...args)
  const one=(sql,...args)=>db.prepare(sql).get(...args)
  const prefs=box=>JSON.parse(one('SELECT prefs FROM boxprefs WHERE box=?',box)?.prefs||'{}')
  function save(box,patch){
    const data={...prefs(box),...patch}
    run('INSERT OR REPLACE INTO boxprefs VALUES(?,?)',box,JSON.stringify(data))
    return data
  }
  function stats(){
    return {...one('SELECT COUNT(*) AS files,coalesce(sum(length(content)),0) AS bytes FROM files'),
      ...one('SELECT COUNT(*) AS cached,COUNT(content) AS bodies FROM cached_mail'),
      ...one('SELECT COUNT(*) AS reports FROM reports'),...one('SELECT COUNT(*) AS pending FROM pending_mail'),
      automatic:backups.status(),indexed:one('SELECT count(*) AS n FROM filetext').n}
  }
  function snapshot(){
    if(stats().bytes>60*1024*1024)throw problem('归档文件超过 60 MB，请使用离线数据库备份')
    const {subscriptions=[]}=JSON.parse(one('SELECT prefs FROM settings WHERE id=1').prefs)
    const data={format,settings:{subscriptions},
      reports:query('SELECT payload FROM reports').map(r=>JSON.parse(r.payload)),
      records:query("SELECT * FROM work WHERE kind IN ('task','rule','watch','project','draft','capability','contact','signature','matter')"),
      files:query('SELECT * FROM files').map(f=>({...f,content:Buffer.from(f.content).toString('base64')}))}
    if(Buffer.byteLength(JSON.stringify(data))>92*1024*1024)throw problem('资料超过导出上限，请使用离线数据库备份')
    return data
  }
  function restore(data,preview){
    const added={reports:0,records:0,files:0,skipped:0}
    db.exec('BEGIN IMMEDIATE')
    try{
      if(!Array.isArray(data.settings?.subscriptions)||!data.settings.subscriptions.every(v=>typeof v==='string')||
        ![data.reports,data.records,data.files].every(Array.isArray))throw Error()
      const known=new Set(query('SELECT payload FROM reports').map(r=>reportKey(JSON.parse(r.payload))))
      for(const m of data.reports){
        if(!m.user||![m.product,m.body,m.id,m.date].every(v=>typeof v==='string'&&v)||
          !Array.isArray(m.items)||!m.items.every(i=>typeof i?.text==='string'))throw Error()
        delete m.queueId
        if(known.has(reportKey(m))){added.skipped++;continue}
        const result=run('INSERT OR IGNORE INTO reports VALUES(?,?,?,?,?)',m.id,m.mailbox||'',m.product,m.date,JSON.stringify(m))
        if(result.changes){known.add(reportKey(m));added.reports++}else added.skipped++
      }
      for(const r of data.records){
        let record=JSON.parse(r.data)
        if(!['task','rule','watch','project','draft','capability','contact','signature','matter'].includes(r.kind)||record.id!==r.id||typeof r.id!=='string'||!r.id)throw Error()
        if(['contact','signature'].includes(r.kind)){
          record=addressRecord(r.kind,r.id,record,[])
          const key=r.kind==='contact'?'email':'mailbox'
          if(one('SELECT 1 FROM work WHERE kind=? AND json_extract(data,?)=?',r.kind,'$.'+key,record[key])){added.skipped++;continue}
        }
        if(r.kind==='matter')record=restoredMatter(record)
        if(r.kind==='draft'){
          // Never reattach a restored draft to an existing live follow-up implicitly.
          delete record.matterIds
          delete record.purpose
          if(!['title','to','body','cc','bcc'].every(k=>record[k]==null||typeof record[k]==='string'))throw Error()
          if(record.pending!==undefined&&(!Array.isArray(record.pending)||record.pending.length>10||record.pending.some(v=>typeof v!=='string'||v.length>200)))throw Error()
        }
        if(r.kind==='rule')record.enabled=false
        if(r.kind==='project')record.mute=true
        if(r.kind==='task'&&!/^[a-f0-9]{64}$/.test(r.id))throw Error()
        if(['watch','project','capability'].includes(r.kind)&&
          (typeof record.name!=='string'||typeof record.terms!=='string'||!Array.isArray(record.events)))throw Error()
        if(run('INSERT OR IGNORE INTO work VALUES(?,?,?)',r.id,r.kind,JSON.stringify(record)).changes)added.records++
        else added.skipped++
      }
      for(const f of data.files){
        const bytes=Buffer.from(f.content,'base64')
        if(!bytes.length||bytes.length>10485760||!/^[a-f0-9]{64}$/.test(f.id)||typeof f.name!=='string'||
          !f.name||/[\\/:\x00-\x1f]/.test(f.name)||['.','..'].includes(f.name))throw Error()
        if(run('INSERT OR IGNORE INTO files VALUES(?,?,?,?,?,?,?)',f.id,f.name,f.mailbox,f.category,f.title,f.day,bytes).changes)added.files++
        else added.skipped++
      }
      const current=JSON.parse(one('SELECT prefs FROM settings WHERE id=1').prefs)
      current.subscriptions=[...new Set([...(current.subscriptions||[]),...(data.settings.subscriptions||[])])]
      run('UPDATE settings SET prefs=?,revision=revision+1 WHERE id=1',JSON.stringify(current))
      db.exec(preview?'ROLLBACK':'COMMIT')
      return added
    }catch{db.exec('ROLLBACK');throw problem('备份内容无效，未写入数据')}
  }
  async function index(){
    const {parseFile}=await import('./document-pool.js')
    let ok=0,failed=0
    for(const {id,name} of query('SELECT id,name FROM files WHERE id NOT IN (SELECT id FROM filetext)')){
      const file=one('SELECT content FROM files WHERE id=?',id)
      if(!file)continue
      try{
        const parsed=await parseFile(name,Buffer.from(file.content))
        const body=parsed.parts.map(p=>p.body).join('\n').slice(0,200000)
        run('INSERT OR REPLACE INTO filetext SELECT id,? FROM files WHERE id=?',body,id)
        ok++
      }catch{failed++}
    }
    return {ok,failed}
  }
  const search=searchIndex(db)
  const backups=dailyBackups(directory,password=>seal(snapshot(),password))
  return {prefs,save,stop:backups.stop,async execute(input){
    switch(input.op){
      case 'stats':return stats()
      case 'startBackup':return backups.start(input.password,input.confirm)
      case 'stopBackup':backups.stop();return backups.status()
      case 'backup':return {data:await seal(snapshot(),input.password)}
      case 'preview':case 'restore':return restore(await unseal(input.data,input.password),input.op==='preview')
      case 'clear':
        if(input.confirm!==true)throw problem('请确认清理')
        db.exec("DELETE FROM cached_mail;DELETE FROM filetext;UPDATE boxprefs SET prefs=json_remove(prefs,'$.cursor')")
        return stats()
      case 'index':return index()
      case 'search':return {hits:search(input)}
      case 'body':{
        const row=one('SELECT content FROM cached_mail WHERE rowid=? AND json_array(box,folder,validity,mid)=?',input.id,input.identity||'')
        if(!row?.content)throw problem('没有缓存正文，请在线查看')
        return JSON.parse(row.content)
      }
      default:throw problem('未知操作')
    }
  }}
}
