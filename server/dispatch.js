import {randomUUID} from 'node:crypto'
import {problem} from './reader.js'

// Reserve the exact saved revision before any network write. A process crash or
// lost response leaves an unresolved draft instead of silently enabling retries.
export function dispatches(db,matters){
  const active=new Set()
  const lookup=db.prepare("SELECT data FROM work WHERE id=? AND kind='draft'")
  const save=db.prepare("UPDATE work SET data=? WHERE id=? AND kind='draft' AND data=?")
  const clear=db.prepare("DELETE FROM work WHERE id=? AND kind='draft' AND data=?")
  const conflict=()=>problem('草稿已更改或处于发送核对中，请重新打开草稿。',409)
  return {
    guard(id,patch,expected){
      const data=lookup.get(id)?.data
      if(!data)return
      const draft=JSON.parse(data)
      if(active.has(id))throw problem('邮件正在发送，请稍后再试。',409)
      if(patch.remove)return
      if(patch.release){
        if(!draft.delivery||draft.delivery.id!==patch.release)throw conflict()
        delete draft.delivery
        draft.revision=randomUUID()
        if(!save.run(JSON.stringify(draft),id,data).changes)throw conflict()
        return true
      }
      if(draft.delivery||expected!==undefined&&expected!==(draft.revision||''))throw conflict()
    },
    start(input,box){
      const {draftId:id,revision}=input
      const raw=typeof id==='string'&&lookup.get(id)?.data
      if(!raw||!revision||active.has(id))throw conflict()
      const draft=JSON.parse(raw)
      if(draft.delivery||draft.revision!==revision||draft.mailbox!==input.from||draft.box&&draft.box!==box||
        ['to','cc','bcc','body','title','reply'].some(k=>(input[k]||'')!==draft[k])||
        JSON.stringify((input.attachments||[]).map(f=>f.name))!==JSON.stringify(draft.pending))throw conflict()
      draft.delivery={id:randomUUID(),time:Date.now(),state:'unknown'}
      const pending=JSON.stringify(draft)
      if(!save.run(pending,id,raw).changes)throw conflict()
      active.add(id)
      return result=>{
        active.delete(id)
        if(!result?.accepted?.length)return
        const commit=()=>{
          matters?.delivered(draft,result)
          if(!result.rejected?.length){
            if(!clear.run(id,pending).changes)throw conflict()
            return
          }
          const accepted=new Set(result.accepted.map(a=>a.toLowerCase()))
          for(const k of ['to','cc','bcc']){
            draft[k]=draft[k].split(/[,，;；]/).map(a=>a.trim()).filter(a=>!accepted.has(a.toLowerCase())).join(', ')
          }
          draft.delivery.state='partial'
          draft.delivery.accepted=result.accepted
          draft.revision=randomUUID()
          if(!save.run(JSON.stringify(draft),id,pending).changes)throw conflict()
        }
        if(matters)matters.atomic(commit)
        else commit()
      }
    }
  }
}
