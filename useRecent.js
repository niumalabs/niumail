import {computed,ref,watch,onUnmounted} from 'vue'
import {api} from './local'
import {settings} from './workspace'
import {work,update} from './workflow'
import {classify} from './organize'

// Session only. Read one page of bodies per account, with at most three accounts
// in flight. A page of headers remains usable if body retrieval fails.
export function useRecent(accounts,active){
  const batches=ref([]),busy=ref(false),checked=ref(0)
  const recent=computed(()=>batches.value.flatMap(b=>b.rows))
  const extended=computed(()=>batches.value.some(b=>b.rows.length>20))
  let controller
  async function refresh(more=false){
    if(!active.value||!accounts.value.length||busy.value)return
    controller=new AbortController()
    const {signal}=controller
    const call=(op,data)=>api('mail/'+op,data,signal)
    busy.value=true
    const prior=new Map(recent.value.map(m=>[m.id,m]))
    if(!batches.value.length)batches.value=accounts.value.map(a=>({id:a.id,user:a.user,rows:[]}))
    const queue=batches.value.filter(b=>!more||b.more)
    async function load(batch){
      const {id}=batch
      const list=await call(more?'more':'list',{id,key:batch.key,folder:'inbox',days:31})
      if(signal.aborted)return
      batch.error=list.warning||(list.offline?'正在使用缓存':'')
      batch.offline=!!list.offline
      if(!list.offline)batch.lastOnline=Date.now()
      batch.key=list.key
      batch.more=!!list.more&&!list.offline
      const limit=more?batch.rows.length+20:20
      const needs=[]
      // /more returns all pages with a new list key. Refresh even old references.
      batch.rows=list.messages.slice(0,limit).filter(m=>m.origin).map(m=>{
        const canRead=settings.summaries&&!list.offline&&classify(work.rules,m.origin).priority!=='静音'
        const excerpt=canRead?prior.get(m.origin.id)?.excerpt:null
        if(canRead&&!excerpt&&(!more||!prior.has(m.origin.id)))needs.push(m.id)
        return {...m.origin,unread:m.unread,starred:m.starred,tracked:true,user:true,
          remote:{id,key:list.key,mid:m.id,offline:list.offline},...excerpt,excerpt}
      })
      if(!needs.length)return
      const data=await call('read',{id,key:list.key,overview:true,ids:needs})
      if(signal.aborted)return
      if(data.warnings?.length)batch.error=data.warnings.length+' 封正文未读取，可打开原信重试'
      const parts=new Map(data.parts.map(p=>[p.messageId,p]))
      for(const m of batch.rows){
        const part=parts.get(m.remote.mid)
        if(!part)continue
        const excerpt={body:part.body,clipped:part.clipped,attachmentCount:part.attachmentCount,attachmentNames:part.attachmentNames,unknown:part.unknown}
        Object.assign(m,excerpt,{excerpt})
      }
    }
    async function worker(){
      while(queue.length&&!signal.aborted){
        const batch=queue.shift()
        try{await load(batch)}
        catch(e){if(!signal.aborted)batch.error=e.message}
      }
    }
    try{
      await Promise.all([worker(),worker(),worker()])
      if(!signal.aborted)await update()
      if(!signal.aborted&&!more)checked.value=batches.value.some(b=>b.error||b.offline)?0:Date.now()
    }finally{if(!signal.aborted)busy.value=false}
  }
  function reset(){
    controller?.abort();busy.value=false;checked.value=0;batches.value=[]
  }
  watch([()=>JSON.stringify(accounts.value.map(a=>[a.id,a.box,a.user])),()=>settings.summaries],()=>{
    reset()
    if(active.value)refresh()
  },{immediate:true})
  watch(active,v=>{if(v)refresh()})
  const resume=()=>{if(!extended.value)refresh()}
  window.addEventListener('niumail-incoming',resume)
  window.addEventListener('online',resume)
  window.addEventListener('niumail-wake',resume)
  const timer=setInterval(()=>{if(!document.hidden&&active.value&&!extended.value)refresh()},300000)
  onUnmounted(()=>{clearInterval(timer);reset();window.removeEventListener('niumail-incoming',resume);window.removeEventListener('online',resume);window.removeEventListener('niumail-wake',resume)})
  return {batches,recent,busy,checked,extended,refresh}
}
