import {computed,inject,onUnmounted,provide,ref,shallowRef,watch} from 'vue'
import {work,update} from './workflow'
import {api} from './local'
import {composer} from './workspace'
import {followingDay,freshBody,isOwn,plainTitle,proposals} from './executive'
import {refOf,viewOf,sameBox,rating,internalDraft,outwardDraft} from './briefing'
import {address} from './organize'
import {preference} from './preferences'
import {stamp} from './overview'

const executiveKey=Symbol('executive')
export const useDesk=()=>inject(executiveKey)
export function localSource(m){
  if(!m||m.session||!m.id||['trash','drafts'].includes(m.folder))return
  if(m.box&&m.mailbox)return m
  if(m.user&&!m.tracked)return {...m,box:'local:'+m.id,mailbox:m.mailbox||'本地导入',folder:'local'}
}
export const deskPref=box=>work.desk.find(p=>p.box===box)||{}
const allowedRoles={'动作':'reply','团队动作':'wait','知悉':'info'}
const asChange=role=>role==='unknown'?'change':role
export function groupItems(items){
  const grouped=new Map()
  for(const item of items){
    // A topic can contain a decision as well as an unassigned team action.
    const digest=item.preview&&item.role==='info'
    const series=digest?(item.origin.thread||[address(item.origin.from),plainTitle(item.origin.title).replace(/(pre-)?release\s+v?\d[\w.\s+-]*$/i,'Release')]):item.group
    const key=JSON.stringify([item.box,asChange(item.role),series,item.closed])
    if(!grouped.has(key))grouped.set(key,[])
    grouped.get(key).push(item)
  }
  return [...grouped.values()]
}
export function provideDesk({accounts,mails,account,today,now,open,batches,scanning}){
  const popup=shallowRef(),activeId=ref(''),sentBatches=ref([]),working=ref(false),message=ref('')
  const views=computed(()=>work.matters.map(t=>viewOf(t,work.drafts,today.value)))
  const sent=computed(()=>sentBatches.value.flatMap(b=>b.rows))
  const sources=computed(()=>[...mails.value,...sent.value].map(localSource).filter(Boolean))
  const cache=new WeakMap()
  const agendaReturn=shallowRef()
  function suggest(m){
    if(!m||m.session)return []
    const aliases=deskPref(m.box).aliases||''
    const previous=cache.get(m)
    if(previous&&previous.aliases===aliases&&previous.body===m.body&&previous.title===m.title)return previous.list
    const list=proposals(m,{aliases}).map(p=>{
      const o=refOf(m,p)
      return {...p,box:m.box,mailbox:m.mailbox,origin:o,group:m.id,closed:false,events:[],links:[],preview:true,
        id:'preview-'+m.id+'-'+p.start}
    })
    cache.set(m,{aliases,list,title:m.title,body:m.body})
    return list
  }
  function tip(m,p){
    if(!m||p.sensitive||['decision','mine'].includes(p.role))return
    const manual=allowedRoles[preference(m)]
    const similar=views.value.find(t=>sameBox(m,t)&&t.origin.id!==m.id&&!t.sensitive&&t.kind===p.kind&&
      address(t.origin.from)===address(m.from)&&plainTitle(t.origin.title)===plainTitle(m.title)&&
      t.role!==t.initial.role&&['wait','reply','info'].includes(t.role))
    const role=manual||similar?.role
    return role&&role!==p.role?{role,reason:manual?'来自你为同邮箱、发件人和主题设置的归属':'同邮箱、发件人和主题的相似事项曾由你调整'}:null
  }
  const previews=computed(()=>{
    const near=followingDay(today.value)
    const existingMine=views.value.filter(t=>t.origin.folder==='sent')
    const used=new Set(views.value.map(t=>JSON.stringify([t.box,t.origin.id,t.origin.start])))
    const questionKey=(s,question)=>JSON.stringify([s.box,s.id,question])
    const linked=new Set(views.value.flatMap(t=>t.links.filter(e=>e.ask&&e.question).map(e=>questionKey(e.source,e.question))))
    return sources.value.flatMap(m=>{
      if(m.priority==='静音'||m.state==='已完成'||m.later>now.value)return []
      return suggest(m).filter(p=>!(m.folder==='sent'&&existingMine.some(i=>sameBox(i,m)&&i.origin.quote===p.quote&&(
        i.origin.messageId&&i.origin.messageId===m.messageId||i.origin.title===m.title&&i.origin.stamp&&Math.abs(i.origin.stamp-m.stamp)<300000
      )))&&!used.has(JSON.stringify([p.box,m.id,p.start]))&&!(['decision','reply'].includes(p.role)&&linked.has(questionKey(m,p.quote)))).map(p=>{
        const due=p.role==='decision'?p.decision:p.dueDay
        return {...p,urgent:!!due&&due<=today.value&&['decision','mine'].includes(p.role),
          endOfDay:['decision','reply','mine'].includes(p.role)&&(!due||due<=near)}
      })
    })
  })
  const all=computed(()=>[...views.value,...previews.value].sort((a,b)=>rating(b)-rating(a)||(b.updated||stamp(b.origin))-(a.updated||stamp(a.origin))||a.origin.start-b.origin.start))
  const scoped=computed(()=>all.value.filter(t=>!account.value||t.mailbox===account.value))
  const selected=computed(()=>all.value.find(i=>i.id===activeId.value)||popup.value?.items?.find(i=>i.id===activeId.value))
  const siblings=computed(()=>{
    const t=selected.value
    if(!t)return []
    const rows=all.value.filter(v=>sameBox(t,v)&&v.group===t.group)
    const more=(popup.value?.items||[]).filter(v=>v.preview&&sameBox(t,v)&&(v.group===t.group||v.role==='info'&&t.role==='info')&&!rows.some(x=>x.origin.id===v.origin.id&&x.origin.start===v.origin.start))
    return [...rows,...more].sort((a,b)=>stamp(a.origin)-stamp(b.origin)||a.origin.start-b.origin.start)
  })
  function close(){agendaReturn.value=null;popup.value=null;message.value='';activeId.value=''}
  function panel(mode,extra={}){
    message.value=''
    popup.value={mode,...extra}
  }
  function seen(t){
    if(t?.changed&&!t.preview)update({op:'matter',item:{action:'seen',box:t.box,id:t.id,updated:t.updated}})
  }
  function detail(t,items=[],direction=''){
    if(!t)return
    activeId.value=t.id
    panel('detail',{items,direction})
    seen(t)
  }
  function prepare(m,parts,link=false,direction=''){
    if(!m){message.value='请先从原邮箱重新打开这封信，核对依据后再保存。';return}
    const rows=parts||suggest(m)
    if(!rows.length)return
    panel('prepare',{mail:m,items:rows,link,direction})
  }
  async function save(item){
    if(working.value)return false
    working.value=true;message.value=''
    try{
      if(await update({op:'matter',item}))return true
      message.value=work.error
      await update()
      return false
    }finally{working.value=false}
  }
  async function reconcile(mail){
    const relevant=sources.value.filter(m=>sameBox(m,mail)&&m.id!==mail.id&&m.folder==='inbox'&&m.body&&stamp(m)>=stamp(mail))
    // Send only metadata and a bounded current excerpt to the local store.
    const send=messages=>update({op:'reconcile',item:{box:mail.box,messages}})
    let messages=[],bytes=0
    const encoder=new TextEncoder()
    for(const m of relevant){
      const part={...refOf(m),body:freshBody(m).slice(0,32000),clipped:m.clipped,attachmentCount:m.attachmentCount}
      const size=encoder.encode(JSON.stringify(part)).length
      if(messages.length&&(messages.length>=20||bytes+size>230000)){
        if(!await send(messages))return false
        messages=[];bytes=0
      }
      messages.push(part);bytes+=size
    }
    return !messages.length||await send(messages)
  }
  async function create(rows,direction=''){
    const items=rows.map(t=>({...t,action:'create',id:crypto.randomUUID(),preview:undefined,events:undefined}))
    if(!items.length||!await save(items))return
    working.value=true
    const ok=await reconcile(items[0].origin).finally(()=>{working.value=false})
    if(agendaReturn.value){
      const ids=agendaReturn.value.ids.map(id=>items[rows.findIndex(r=>r.id===id)]?.id||id)
      agendaReturn.value={...agendaReturn.value,ids}
    }
    const matches=views.value.filter(t=>items.some(i=>i.id===t.id))
    const pick=matches.find(t=>t.id===items[0].id)||matches[0]
    detail(pick,[],pick?.role==='decision'&&!pick.reviewConflict&&!pick.last?direction:'')
    if(!ok)message.value='已保存跟进，部分近期来信未能核对。请刷新重试。'
    return matches
  }
  function action(t,kind,extra={}){
    return save({action:kind,...extra,id:t.id,box:t.box,revision:t.revision})
  }
  function sourceOf(s){
    return sources.value.find(m=>sameBox(s,m)&&(s.id===m.id||m.folder==='sent'&&s.folder==='sent'&&s.messageId&&s.messageId===m.messageId))
  }
  function original(s){
    const m=sourceOf(s)
    const exact=m?.body?.slice(s.start,s.start+s.quote.length)===s.quote
    const offset=exact?s.start:m?.body?.indexOf(s.quote)
    const item={text:s.quote,start:!s.attachment&&offset>=0?offset:s.start,subject:s.start<0,attachment:!!s.attachment,sourceName:s.attachment}
    close()
    if(m){
      const changed=!s.attachment&&s.start>=0&&offset<0
      return open(changed?{...m,quote:s.quote,evidenceOnly:!!m.remote,originalUnavailable:!m.remote}:m,item)
    }
    if(s.box.startsWith('local:'))return open({...s,originalUnavailable:true,body:s.quote,user:false},{...item,start:0})
    // No automatic search by subject or address alone. The parent verifies
    // the stable original id and the provisioned account before opening.
    open({...s,body:'',tracked:true,user:true,evidenceOnly:true},item)
  }
  async function draft(items,purpose){
    if(!items.length||working.value)return
    let t=items[0]
    if(t.preview){
      const created=await create([t])
      if(!created?.length)return
      items=created;t=items[0]
    }
    if(t.box.startsWith('local:')){message.value='本地导入材料没有关联发件邮箱，请在原邮箱复核。';return}
    if(items.some(i=>i.preview||!sameBox(t,i)||i.group!==t.group)){message.value='请先确认同一邮箱和议题的跟进项。';return}
    const outside=purpose==='outside'
    const body=outside?outwardDraft(t):internalDraft(items,purpose)
    if(!body){message.value='当前没有适合起草的内容。';return}
    const key=crypto.randomUUID(),mailbox=t.mailbox
    const message={key,box:t.box,mailbox,originalMailbox:mailbox,purpose,matterIds:items.map(t=>t.id),
      title:outside?'关于平台适配与验证安排':(purpose==='reply'?'Re: ':'请核对 · ')+t.topic,
      to:'',cc:'',bcc:'',body,reply:purpose==='reply'?t.origin.messageId:'',pending:[]}
    working.value=true
    try{
      if(!await update({op:'draft',item:message})){messageError();return}
      const saved=work.drafts.find(d=>d.id===key)
      if(saved){close();composer.data={...saved}}
    }finally{working.value=false}
  }
  function messageError(){message.value=work.error||'保存草稿失败'}
  let controller
  async function refreshSent(){
    controller?.abort()
    controller=new AbortController()
    const {signal}=controller
    const accountsToRead=accounts.value.filter(a=>deskPref(a.box).sent)
    sentBatches.value=accountsToRead.map(a=>({box:a.box,mailbox:a.user,loading:true,rows:[]}))
    for(const a of accountsToRead){
      if(signal.aborted)break
      const batch=sentBatches.value.find(b=>b.box===a.box)
      try{
        const list=await api('mail/list',{id:a.id,folder:'sent',days:31},signal)
        if(signal.aborted)return
        if(list.offline)throw Error('离线，未读取已发送')
        const rows=list.messages.filter(m=>m.origin?.box===a.box&&m.origin.folder==='sent').slice(0,20)
        if(!rows.length)continue
        const data=await api('mail/read',{id:a.id,key:list.key,ids:rows.map(m=>m.id),overview:true},signal)
        if(signal.aborted)return
        const parts=new Map(data.parts.map(p=>[p.messageId,p]))
        batch.rows=rows.map(m=>{
          const part=parts.get(m.id)
          return {...m.origin,body:part?.body||'',clipped:part?.clipped,attachmentCount:part?.attachmentCount,
            tracked:true,user:true,remote:{id:a.id,key:list.key,mid:m.id}}
        })
        batch.skipped=batch.rows.filter(m=>!m.body||!isOwn(m)).length
        batch.error=data.warnings?.length?'有正文未能读取':''
      }catch(e){if(!signal.aborted)batch.error=e.message}
      finally{batch.loading=false}
    }
  }
  watch(()=>JSON.stringify(accounts.value.map(a=>[a.id,a.box,!!deskPref(a.box).sent])),refreshSent,{immediate:true})
  watch(scanning,(yes,was)=>{if(!yes&&was&&sentBatches.value.length&&!sentBatches.value.some(b=>b.loading))refreshSent()})
  onUnmounted(()=>controller?.abort())
  const context={popup,agendaReturn,activeId,selected,siblings,views,previews,sources,all,scoped,accounts,account,today,now,batches,sentBatches,
    working,message,save,action,detail,prepare,create,panel,seen,close,original,draft,suggest,tip,sourceOf,refreshSent}
  provide(executiveKey,context)
  return context
}
