// One latest sequence per changed item, including removals. A fresh session
// starts with a snapshot, subsequent responses only contain changed rows.
export function workDeltas(db,read){
  db.exec(`
    CREATE TABLE IF NOT EXISTS work_changes(
      seq INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, id TEXT NOT NULL,
      UNIQUE(kind,id)
    );
    CREATE TABLE IF NOT EXISTS work_epoch(id TEXT PRIMARY KEY);
    INSERT INTO work_epoch SELECT lower(hex(randomblob(12))) WHERE NOT EXISTS(SELECT 1 FROM work_epoch);
  `)
  for(const table of ['work','files']){
    for(const event of ['INSERT','UPDATE','DELETE']){
      const ref=event==='DELETE'?'OLD':'NEW'
      const kind=table==='work'?ref+'.kind':"'file'"
      db.exec(`CREATE TRIGGER IF NOT EXISTS delta_${table}_${event} AFTER ${event} ON ${table}
        BEGIN
          DELETE FROM work_changes WHERE kind=${kind} AND id=${ref}.id;
          INSERT INTO work_changes(kind,id) VALUES(${kind},${ref}.id);
        END`)
    }
  }
  const epoch=db.prepare('SELECT id FROM work_epoch').get().id
  const last=db.prepare('SELECT coalesce(max(seq),0) AS seq FROM work_changes')
  const changes=db.prepare('SELECT kind,id FROM work_changes WHERE seq>? ORDER BY seq LIMIT 1001')
  const item=db.prepare('SELECT rowid AS ord,data FROM work WHERE kind=? AND id=?')
  const file=db.prepare('SELECT rowid AS ord,id,name,mailbox,title,day,length(content) AS size FROM files WHERE id=?')
  return since=>{
    if(since==null)return read()
    const n=last.get().seq
    const cursor=epoch+'.'+n
    if(since===cursor)return {cursor,changes:[]}
    const start=Number(since.slice(epoch.length+1))
    if(!since.startsWith(epoch+'.')||!Number.isSafeInteger(start)||start<0||start>n)
      return {cursor,snapshot:read()}
    const rows=changes.all(start)
    if(rows.length>1000||rows.some(r=>['center','watch','capability'].includes(r.kind)))
      return {cursor,snapshot:read()}
    return {cursor,changes:rows.map(({id,kind})=>{
      const record=kind==='file'?file.get(id):item.get(kind,id)
      const data=kind==='file'?record:record&&JSON.parse(record.data)
      return {id,kind,ord:record?.ord,value:data&&!data.removed?data:null}
    })}
  }
}
