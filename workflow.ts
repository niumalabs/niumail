import type {MailSource,Task} from './core/records'
import {reactive} from 'vue'
import {api} from './local'
import {pinia,useWork} from './core/store'

export const work=useWork(pinia)
let queue:Promise<boolean>=Promise.resolve(true)
export function update(body?:unknown,path='work'){
  queue=queue.then(async()=>{
    try{
      const endpoint=path+(path.includes('?')?'&':'?')+'since='+encodeURIComponent(work.cursor)
      work.apply(await api(endpoint,body))
      return true
    }catch(e){work.error=e instanceof Error?e.message:'未能保存';return false}
  })
  return queue
}
export const track=(item:MailSource,patch:Partial<Task>)=>update({op:'task',id:item.id,item,patch})
export const saveFile=(meta:Record<string,string>,blob:Blob)=>update(blob,'files?'+new URLSearchParams(meta))
export const decode=(data:string)=>new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'application/octet-stream'})
export const profiles=reactive<Array<{id:string;model:string;key:string;base:string}>>([])
export const model=reactive({restricted:localStorage.getItem('ai-restricted')||'',base:localStorage.getItem('ai-base')||'http://127.0.0.1:11434/v1',model:localStorage.getItem('ai-model')||'',key:''})
