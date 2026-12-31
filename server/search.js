// Trigram postings over interleaved code points keep one- and two-character
// Chinese queries indexable. The original text remains in its source table.
const encode=value=>' '+Array.from(String(value).normalize('NFC').toLowerCase().replace(/\0/g,' ')).join(' ')+' '
const sources=[
  ['cached_mail','缓存',`SELECT c.rowid AS ref,c.rowid AS id,json_array(c.box,c.folder,c.validity,c.mid) AS identity,json_extract(header,'$.title') AS title,
    json_extract(header,'$.from') AS sender,json_extract(header,'$.date') AS day,
    json_extract(p.prefs,'$.user') AS mailbox,c.folder,coalesce((SELECT group_concat(json_extract(value,'$.body'),char(10))
      FROM json_each(c.content,'$.parts')),'') AS body,'' AS extra
    FROM cached_mail c LEFT JOIN boxprefs p ON p.box=c.box`],
  ['files','附件',`SELECT f.rowid AS ref,f.id,f.name AS title,f.title AS sender,f.day,f.mailbox,
    '' AS folder,coalesce(t.body,'') AS body,'' AS extra FROM files f LEFT JOIN filetext t ON t.id=f.id`],
  ['reports','周报',`SELECT rowid AS ref,id,json_extract(payload,'$.title') AS title,json_extract(payload,'$.from') AS sender,
    day,json_extract(payload,'$.mailbox') AS mailbox,'' AS folder,json_extract(payload,'$.body') AS body,
    product||' '||coalesce(json_extract(payload,'$.sourceName'),'')||' '||coalesce((SELECT group_concat(json_extract(value,'$.text'),' ')
    FROM json_each(payload,'$.items')),'') AS extra FROM reports`],
  ['work','事项',`SELECT rowid AS ref,id,json_extract(data,'$.title') AS title,json_extract(data,'$.from') AS sender,
    json_extract(data,'$.date') AS day,json_extract(data,'$.mailbox') AS mailbox,'' AS folder,
    json_extract(data,'$.body') AS body,'' AS extra FROM work WHERE kind='task' AND NOT coalesce(json_extract(data,'$.removed'),0)`]
]
export function searchIndex(db){
  db.function('nm_encoded',{deterministic:true},encode)
  const exists=db.prepare("SELECT 1 FROM sqlite_master WHERE name='nm_fts'").get()
  const readers=new Map()
  db.exec('BEGIN IMMEDIATE')
  try{
    db.exec(`CREATE VIRTUAL TABLE IF NOT EXISTS nm_fts USING fts5(tokens,tokenize='trigram',content='',contentless_delete=1);
      CREATE TABLE IF NOT EXISTS nm_docs(id INTEGER PRIMARY KEY,kind TEXT,ref INTEGER,day TEXT,mailbox TEXT);`)
    sources.forEach(([table,kind,query],i)=>{
      const view='search_'+table
      db.exec('CREATE TEMP VIEW '+view+' AS '+query)
      readers.set(kind,db.prepare('SELECT * FROM '+view+' WHERE ref=?'))
      const insert=filter=>`INSERT INTO nm_docs SELECT ref*4+${i},'${kind}',ref,day,mailbox FROM ${view} ${filter};
        INSERT INTO nm_fts(rowid,tokens) SELECT ref*4+${i},nm_encoded(
        coalesce(title,'')||' '||coalesce(sender,'')||' '||coalesce(day,'')||' '||coalesce(mailbox,'')||' '||coalesce(body,'')||' '||extra)
        FROM ${view} ${filter};`
      const remove=ref=>`DELETE FROM nm_fts WHERE rowid=(${ref})*4+${i};
        DELETE FROM nm_docs WHERE id=(${ref})*4+${i};`
      if(!exists)db.exec(insert(''))
      const when=table==='cached_mail'?'WHEN OLD.header IS NOT NEW.header OR OLD.content IS NOT NEW.content':
        table==='work'?"WHEN OLD.kind='task' OR NEW.kind='task'":''
      db.exec(`CREATE TEMP TRIGGER add_${table} AFTER INSERT ON ${table} BEGIN ${insert('WHERE ref=NEW.rowid')} END;
        CREATE TEMP TRIGGER drop_${table} AFTER DELETE ON ${table} BEGIN ${remove('OLD.rowid')} END;
        CREATE TEMP TRIGGER edit_${table} AFTER UPDATE ON ${table} ${when} BEGIN
          ${remove('OLD.rowid')}${insert('WHERE ref=NEW.rowid')} END;`)
      if(table==='files')for(const event of ['INSERT','DELETE','UPDATE']){
        const id=(event==='DELETE'?'OLD':'NEW')+'.id'
        db.exec(`CREATE TEMP TRIGGER refresh_file_${event} AFTER ${event} ON filetext BEGIN
          ${remove('SELECT rowid FROM files WHERE id='+id)}${insert('WHERE id='+id)} END;`)
      }
    })
    db.exec('COMMIT')
  }catch(e){db.exec('ROLLBACK');throw e}
  return ({term,mailbox='',kind=''})=>{
    const words=String(term||'').trim().split(/\s+/).filter(Boolean)
    if(!words.length)return []
    if(words.length>48||term.length>1024)throw Object.assign(Error('请减少搜索关键词'),{status:422})
    const expression=words.map(w=>'"'+encode(w).replaceAll('"','""')+'"').join(' AND ')
    const rows=db.prepare(`SELECT d.kind,d.ref FROM nm_fts JOIN nm_docs d ON d.id=nm_fts.rowid
      WHERE nm_fts MATCH ? AND (?='' OR d.mailbox=?) AND (?='' OR d.kind=?)
      ORDER BY d.day DESC,d.id DESC LIMIT 200`).all(expression,mailbox,mailbox,kind,kind)
    return rows.flatMap(({kind,ref})=>{
      const row=readers.get(kind).get(ref)
      if(!row)return []
      const body=row.body||''
      const pos=Math.max(0,body.toLowerCase().indexOf(words[0].toLowerCase())-32)
      return [{kind,id:row.id,identity:row.identity,from:row.sender,title:row.title,mailbox:row.mailbox,date:row.day,folder:row.folder,body:body.slice(pos,pos+500)}]
    })
  }
}
