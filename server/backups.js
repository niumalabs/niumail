import {mkdir,writeFile,rename} from 'node:fs/promises'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {problem} from './reader.js'

// The passphrase lives only for the current run of this local service.
export function dailyBackups(directory,exportData,interval=86400000){
  let timer,running=false,last=0,error='',active=false,generation=0
  function stop(){
    generation++
    clearInterval(timer)
    timer=undefined
    active=false
  }
  const status=()=>({available:!!directory,active,running,last,error,directory})
  async function start(password,confirmed){
    if(!directory||confirmed!==true||running||active)throw problem('请确认本次自动备份设置')
    const token=++generation
    async function write(){
      if(running||generation!==token)return
      running=true
      try{
        const data=await exportData(password)
        if(generation!==token)return
        await mkdir(directory,{recursive:true,mode:0o700})
        const target=join(directory,'NiuMail-'+new Date().toISOString().replaceAll(':','-')+'-'+randomUUID()+'.nmbackup')
        await writeFile(target+'.tmp',data,{mode:0o600,flag:'wx',flush:true})
        await rename(target+'.tmp',target)
        last=Date.now()
        error=''
      }catch(e){
        error=e.public?e.message:'自动备份失败，请检查剩余空间与目录权限'
        throw problem(error)
      }finally{running=false}
    }
    await write()
    if(generation===token){
      active=true
      timer=setInterval(()=>write().catch(()=>{}),interval).unref()
    }
    return status()
  }
  return {status,stop,start}
}
