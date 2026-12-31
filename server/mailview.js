import {folderList} from './folders.js'
import {weeklyTerms} from '../insights.js'
import {manageMessage} from './manage.js'
import {source} from './work.js'
import {randomUUID} from 'node:crypto'
import {mailboxKey} from './sync.js'
import {ensureLogin} from './vault.js'
import {imapList,imapRead,problem} from './reader.js'
import {cloudList,cloudRead} from './cloud.js'

export async function mailboxView(session,a,action,input,env,create){
  const cache=session.store?.cache
  const box=mailboxKey(a)
  const enabled=()=>!!cache?.enabled(box)
  if(action==='cache'){
    if(a.scanning)await a.scanning
    delete a.scanState
    delete a.checked
    delete a.nextScan
    delete a.scanFailures
    cache.toggle(box,input.enabled===true)
    session.store.library?.save(box,{user:a.user,cursor:0})
    return {enabled:enabled()}
  }
  if(action==='folders'){
    await ensureLogin(a,session,env)
    return folderList(a,input,create)
  }
  if(input.folder&&(!['inbox','sent','archive','drafts','trash'].includes(input.folder)&&!a.folders?.has(input.folder)))throw problem('请刷新文件夹列表')
  a.lists??=new Map()
  const previous=a.lists.get(input.key)
  if(action==='list'||action==='more'){
    if(action==='more'&&(!previous||previous.offline))throw problem('请刷新列表后继续。')
    const days=[7,31,90,180,365].includes(input.days)?input.days:31
    const filter=action==='more'?previous.filter:{
      folder:['inbox','sent','archive','drafts','trash'].includes(input.folder)||a.folders?.has(input.folder)?input.folder:'inbox',
      subjects:input.weekly===true?weeklyTerms:undefined,subject:String(input.subject||'').trim().slice(0,120),from:String(input.from||'').trim().slice(0,160),
      since:new Date(Date.now()-days*86400000)
    }
    const folder=filter.folder
    let result
    if(!input.offline){
      const query={...filter}
      if(action==='more'){
        const ids=new Set(previous.messages.map(m=>m.id))
        query.seen=(_,id)=>ids.has(id)
      }
      try{
        await ensureLogin(a,session,env)
        result=a.token?await cloudList(a,query):await imapList(a,query,create)
      }catch(e){
        if(action==='more'||!enabled())throw e
        result={offline:true,warning:e.public?e.message:'读取失败，显示本地缓存'}
      }
    }
    if(!result||result.offline){
      if(!enabled())throw problem('此账号未启用缓存。')
      result={...result,offline:true,messages:cache.list(box,folder,filter)}
    }else{
      if(action==='more'&&previous.validity!==result.validity)throw problem('文件夹已变化，请刷新列表。')
      if(!a.disconnected&&folder==='inbox')session.store?.work?.observe(a,result)
      if(!a.disconnected&&enabled()){
        session.store.library?.save(box,{user:a.user})
        cache.save(box,folder,result)
      }
      if(action==='more')result.messages=[...previous.messages,...result.messages]
    }
    result.messages=result.messages.map(m=>({...m,origin:source(a,folder,result.validity,m)}))
    const key=randomUUID()
    const list={...result,filter,key,cache:enabled()}
    a.lists.set(key,list)
    if(a.lists.size>8)a.lists.delete(a.lists.keys().next().value)
    return list
  }
  if(!['read','manage'].includes(action))throw problem('未知请求')
  if(!previous||!Array.isArray(input.ids))throw problem('请重新查询收件箱。')
  const selected=previous.messages.filter(m=>input.ids.includes(m.id))
  if(!selected.length||selected.length!==input.ids.length||selected.length>20)throw problem('请从当前列表中选择 1 至 20 封邮件。')
  const {folder}=previous.filter
  if(action==='manage'){
    if(!a.manageEnabled||previous.offline||selected.length!==1||input.confirm!==true||input.mailbox!==a.user||
      input.origin!==selected[0].origin.id||a.disconnected||a.managing)throw problem('需开启管理权限并确认当前在线邮件')
    if(input.command==='archive'&&folder!=='inbox')throw problem('仅能归档收件箱中的邮件')
    if(input.command==='inbox'&&!['archive','trash'].includes(folder)&&!a.folders?.has(folder)||input.command==='trash'&&!['archive','inbox','sent'].includes(folder))throw problem('不支持从当前文件夹移动')
    if(typeof input.command!=='string')throw problem('无效的管理操作')
    if(input.command.startsWith('custom-')&&(folder!=='inbox'||!a.folders?.has(input.command)))throw problem('请重新选择目标文件夹')
    a.managing=true
    try{
      await ensureLogin(a,session,env)
      const patch=await manageMessage(a,folder,previous.validity,selected[0].id,input.command,create)
      for(const list of a.lists.values()){
        const m=list.messages.find(row=>row.origin.id===input.origin)
        if(!m)continue
        if(patch.archive||patch.move)list.messages=list.messages.filter(row=>row!==m)
        else Object.assign(m,patch)
      }
      if(enabled())cache.modify(box,folder,previous.validity,selected[0].id,patch)
      return patch
    }finally{a.managing=false}
  }
  if(previous.offline){
    const parts=[],warnings=[]
    for(const m of selected){
      const saved=cache.read(box,folder,m)
      if(!saved)throw problem('本地只有邮件标题，请联网后打开正文。')
      parts.push(...saved.parts)
      warnings.push(...saved.warnings)
    }
    return {parts,warnings}
  }
  await ensureLogin(a,session,env)
  const overview=input.overview===true
  const includeFiles=overview?'overview':input.preview===true&&selected.length===1
  const result=a.token?await cloudRead(a,selected,includeFiles):await imapRead(a,selected,previous.validity,create,folder,includeFiles)
  if(folder==='inbox'&&!a.disconnected&&session.store?.work?.matters){
    const bodies=new Map(result.parts.filter(p=>!p.attachment).map(p=>[String(p.messageId),p]))
    const read=selected.flatMap(m=>{
      const p=bodies.get(String(m.id))
      return p?.body?[{...m.origin,body:p.body,clipped:p.clipped,attachmentCount:p.attachmentCount||result.files?.length}]:[]
    })
    session.store.work.matters.inspect(box,read)
  }
  if(overview&&input.keepText===true&&enabled()&&!a.disconnected){
    result.saved=0
    for(const part of result.parts){
      if(!part.body||!selected.some(m=>m.id===part.messageId))continue
      result.saved+=cache.saveBody(box,folder,previous.validity,part.messageId,{parts:[part],warnings:[part.clipped?'离线节选已截断，请联网阅读完整邮件。':'离线正文不含附件和排版。']},true)||0
    }
  }
  if(!overview&&enabled()&&!a.disconnected&&selected.length===1&&result.parts.length)
    cache.saveBody(box,folder,previous.validity,selected[0].id,{parts:result.parts.map(({html,...part})=>part),warnings:result.warnings})
  return result
}
