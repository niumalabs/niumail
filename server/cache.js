export function mailCache(db){
  db.exec(`
    CREATE TABLE IF NOT EXISTS cache_settings(box TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS cached_mail(
      box TEXT,folder TEXT,validity TEXT,mid TEXT,stamp INTEGER,
      header TEXT,content TEXT,updated INTEGER,
      PRIMARY KEY(box,folder,validity,mid)
    );
    CREATE INDEX IF NOT EXISTS cached_order ON cached_mail(box,folder,stamp DESC);
  `)
  const upsert=db.prepare(`INSERT INTO cached_mail(box,folder,validity,mid,stamp,header,updated)
    VALUES(?,?,?,?,?,?,?) ON CONFLICT(box,folder,validity,mid)
    DO UPDATE SET header=excluded.header,stamp=excluded.stamp,updated=excluded.updated`)
  const enabled=box=>!!db.prepare('SELECT 1 FROM cache_settings WHERE box=?').get(box)
  return {
    enabled,
    toggle(box,on){
      if(on)db.prepare('INSERT OR IGNORE INTO cache_settings VALUES(?)').run(box)
      else {
        db.prepare('DELETE FROM cache_settings WHERE box=?').run(box)
        db.prepare('DELETE FROM cached_mail WHERE box=?').run(box)
      }
    },
    save(box,folder,{validity='',messages}){
      if(!enabled(box))return
      db.exec('BEGIN')
      try{
        db.prepare('DELETE FROM cached_mail WHERE box=? AND folder=? AND validity<>?').run(box,folder,validity)
        for(const m of messages)upsert.run(box,folder,validity,m.id,m.stamp||Date.parse(m.date),JSON.stringify(m),Date.now())
        db.prepare(`DELETE FROM cached_mail WHERE rowid IN (
          SELECT rowid FROM cached_mail WHERE box=? AND folder=? ORDER BY stamp DESC LIMIT -1 OFFSET 500)`).run(box,folder)
        db.exec('COMMIT')
      }catch(e){db.exec('ROLLBACK');throw e}
    },
    modify(box,folder,validity,id,patch){
      const keys=[box,folder,validity||'',id]
      if(patch.archive||patch.move)db.prepare('DELETE FROM cached_mail WHERE box=? AND folder=? AND validity=? AND mid=?').run(...keys)
      else db.prepare('UPDATE cached_mail SET header=json_patch(header,?) WHERE box=? AND folder=? AND validity=? AND mid=?').run(JSON.stringify(patch),...keys)
    },
    saveBody(box,folder,validity,id,result,missingOnly=false){
      const text=JSON.stringify(result)
      if(enabled(box)&&Buffer.byteLength(text)<512*1024)
        return db.prepare('UPDATE cached_mail SET content=? WHERE box=? AND folder=? AND validity=? AND mid=?'+(missingOnly?' AND content IS NULL':''))
          .run(text,box,folder,validity||'',id).changes
    },
    list(box,folder,{since,subject,subjects,from}){
      const rows=db.prepare(`SELECT header,validity,updated,content IS NOT NULL AS readable FROM cached_mail
        WHERE box=? AND folder=? AND stamp>=? ORDER BY stamp DESC`).all(box,folder,+since)
      return rows.map(r=>({...JSON.parse(r.header),validity:r.validity,updated:r.updated,readable:!!r.readable}))
        .filter(m=>(subjects?subjects.some(t=>m.title.includes(t)):m.title.toLowerCase().includes(subject.toLowerCase()))&&m.from.toLowerCase().includes(from.toLowerCase()))
    },
    read(box,folder,m){
      const row=db.prepare('SELECT content FROM cached_mail WHERE box=? AND folder=? AND validity=? AND mid=?').get(box,folder,m.validity,m.id)
      return row?.content?JSON.parse(row.content):null
    }
  }
}
