import {DatabaseSync} from 'node:sqlite'
import {createCipheriv,createDecipheriv,randomBytes,scryptSync} from 'node:crypto'
import {existsSync,readFileSync,renameSync,writeFileSync,unlinkSync,statSync} from 'node:fs'

// Separate opt-in workspace. SQLite operates in memory, only authenticated ciphertext goes to disk.
export function privateDatabase(path,password){
  if(typeof DatabaseSync.prototype.serialize!=='function'||typeof DatabaseSync.prototype.deserialize!=='function')
    throw new Error('加密工作区需要支持 SQLite 序列化的 Node 版本')
  if(typeof password!=='string'||password.length<12||password.length>512)throw new Error('加密工作区密码需为 12 到 512 个字符')
  const signature=Buffer.from('NiuMailDB1')
  const db=new DatabaseSync(':memory:')
  const lock=path+'.lock'
  const mark=()=>existsSync(path)?statSync(path,{bigint:true}).mtimeNs:null
  let revision=mark()
  const data=revision===null?null:readFileSync(path)
  const salt=data?data.subarray(10,26):randomBytes(16)
  const key=scryptSync(password,salt,32,{N:65536,r:8,p:1,maxmem:128*1024*1024})
  if(data){
    try{
      if(!signature.equals(data.subarray(0,10)))throw Error()
      const cipher=createDecipheriv('aes-256-gcm',key,data.subarray(26,38))
      cipher.setAuthTag(data.subarray(38,54))
      db.deserialize(Buffer.concat([cipher.update(data.subarray(54)),cipher.final()]))
      if(db.prepare('PRAGMA quick_check').get().quick_check!=='ok')throw Error()
    }catch{db.close();key.fill(0);throw new Error('工作区密码错误或文件已损坏')}
  }
  db.exec('PRAGMA temp_store=MEMORY')
  let fault
  function commit(){
    if(db.isTransaction)return
    if(fault)throw fault
    const nonce=randomBytes(12)
    const cipher=createCipheriv('aes-256-gcm',key,nonce)
    const tmp=path+'.'+nonce.toString('hex')+'.tmp'
    try{
      writeFileSync(lock,String(process.pid),{flag:'wx',mode:0o600})
      try{
        if(mark()!==revision)throw new Error('工作区发生外部修改')
        const body=Buffer.concat([cipher.update(db.serialize()),cipher.final()])
        writeFileSync(tmp,Buffer.concat([signature,salt,nonce,cipher.getAuthTag(),body]),{flag:'wx',mode:0o600,flush:true})
        renameSync(tmp,path)
        revision=mark()
      }finally{unlinkSync(lock)}
    }catch(e){
      fault=Object.assign(new Error('加密工作区无法写入，检查磁盘或其他实例后重新打开。'),{status:503})
      throw fault
    }
  }
  return {
    exec(sql){
      if(fault)throw fault
      db.exec(sql)
      if(!/^\s*(BEGIN|ROLLBACK)/i.test(sql))commit()
    },
    function(...args){db.function(...args)},
    prepare(sql){
      const stmt=db.prepare(sql)
      return {
        all:(...args)=>stmt.all(...args),iterate:(...args)=>stmt.iterate(...args),get:(...args)=>stmt.get(...args),
        run(...args){
          if(fault)throw fault
          const result=stmt.run(...args)
          if(result.changes)commit()
          return result
        }
      }
    },
    close(){db.close();key.fill(0)}
  }
}
