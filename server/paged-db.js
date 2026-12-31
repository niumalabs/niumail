import {createRequire} from 'node:module'
import {closeSync,existsSync,openSync} from 'node:fs'

const require=createRequire(import.meta.url)
// Independent opt-in file. Never open an existing plain or snapshot workspace
// with this driver, and never fall back to unencrypted SQLite on failure.
export function pagedDatabase(path,password){
  if(typeof password!=='string'||password.length<12||password.length>512)
    throw Error('分页加密工作区需要 12 至 512 字符的密码')
  const Database=require('better-sqlite3-multiple-ciphers')
  if(!existsSync(path))closeSync(openSync(path,'wx',0o600))
  const db=new Database(path)
  const key=Buffer.from(password,'utf8')
  try{
    db.pragma("cipher='sqlcipher'")
    db.pragma('legacy=4')
    if(db.pragma('cipher',{simple:true})!=='sqlcipher')throw Error()
    db.key(key)
    db.pragma('temp_store=MEMORY')
    db.prepare('SELECT count(*) FROM sqlite_master').get()
    db.pragma('journal_mode=DELETE')
    db.pragma('synchronous=FULL')
    return db
  }catch{
    db.close()
    throw Error('无法打开分页加密工作区，请检查密码和文件')
  }finally{key.fill(0)}
}
