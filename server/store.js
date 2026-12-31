import {normalizeLine} from '../timeline.js'
import {pagedDatabase} from './paged-db.js'
import {privateDatabase} from './private-db.js'
import {library} from './library.js'
import {workStore} from './work.js'
import {mailCache} from './cache.js'
import {syncStore} from './sync.js'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname,join } from 'node:path'

export function openStore(filename,password,mode='') {
  if (filename !== ':memory:') mkdirSync(dirname(filename), {recursive:true, mode:0o700})
  if(mode&&mode!=='paged')throw Error('未知工作区模式')
  const db = mode==='paged'&&filename!==':memory:'?pagedDatabase(filename+'.paged',password):
    password===undefined||filename===':memory:'?new DatabaseSync(filename):privateDatabase(filename+'.encrypted',password)
  db.exec(`
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS settings(
      id INTEGER PRIMARY KEY, revision INTEGER NOT NULL, prefs TEXT NOT NULL
    );
    INSERT OR IGNORE INTO settings VALUES(1,0,'{}');
    CREATE TABLE IF NOT EXISTS reports(
      id TEXT PRIMARY KEY, account TEXT NOT NULL, product TEXT NOT NULL,
      day TEXT NOT NULL, payload TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS chronology ON reports(account,product,day);
  `)
  const config=db.prepare('SELECT * FROM settings WHERE id=1')
  const update=db.prepare('UPDATE settings SET revision=revision+1,prefs=? WHERE id=1 AND revision=?')
  const put=db.prepare(`INSERT INTO reports VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
    account=excluded.account,product=excluded.product,day=excluded.day,payload=excluded.payload WHERE reports.payload<>excluded.payload`)
  const sync={...syncStore(db),cache:mailCache(db),work:workStore(db)}
  sync.library=library(db,filename===':memory:'?null:join(dirname(filename),'backups'))
  return {
    sync,
    read(){
      const {revision,prefs}=config.get()
      const imports=db.prepare('SELECT payload FROM reports ORDER BY day DESC,rowid').all().map(r=>JSON.parse(r.payload))
      const settings=JSON.parse(prefs)
      delete settings.flags
      if(settings.subscriptions)settings.subscriptions=[...new Set(settings.subscriptions.map(normalizeLine))]
      return {...settings,revision,imports}
    },
    write({revision,imports,subscriptions,upserts,removals}){
      const patch=imports===undefined
      if(patch){
        if(!Array.isArray(upserts)||!Array.isArray(removals)||!Array.isArray(subscriptions))throw Error('Invalid patch')
        imports=upserts
      }
      db.exec('BEGIN IMMEDIATE')
      try{
        if(!update.run(JSON.stringify({subscriptions}),revision).changes)
          throw Object.assign(new Error('另一窗口已保存更新，请刷新页面后重试。'),{status:409})
        const keep=new Set(imports.map(m=>m.id))
        if(keep.size!==imports.length)throw Error('Duplicate record')
        const remove=db.prepare('DELETE FROM reports WHERE id=?')
        if(patch){
          for(const id of removals){
            if(typeof id!=='string'||keep.has(id))throw Error('Invalid removal')
            remove.run(id)
          }
        }else for(const {id} of db.prepare('SELECT id FROM reports').all())if(!keep.has(id))remove.run(id)
        for(const m of imports){
          if(!m.user||!Array.isArray(m.items)||!m.product||!m.body) throw new Error('Invalid report')
          if(m.queueId)db.prepare('DELETE FROM pending_mail WHERE id=?').run(m.queueId)
          put.run(m.id,m.mailbox||'',m.product,m.date,JSON.stringify(m))
        }
        db.exec('COMMIT')
        return {revision:revision+1}
      }catch(e){
        db.exec('ROLLBACK')
        throw e
      }
    },
    close(){sync.library.stop();db.close()}
  }
}
