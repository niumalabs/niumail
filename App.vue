<script setup>
import {ref,computed,watch,onMounted,onUnmounted} from 'vue'
import {useNotices} from './useNotices'
import TrialTimer from './TrialTimer.vue'
import {trialClock} from './trialClock'
import {nextTick} from 'vue'
import ExtraReader from './ExtraReader.vue'
import {reviewAttachments} from './archive'
import {corrected} from './preferences'
import Explorer from './Explorer.vue'
import ReadingPane from './ReadingPane.vue'
import {homeOrderSettings,settings,setPreference,composer,compose,webmail} from './workspace'
import WindowList from './WindowList.vue'
import Library from './Library.vue'
import LocalSearch from './LocalSearch.vue'
import ProjectFeed from './ProjectFeed.vue'
import Knowledge from './Knowledge.vue'
import PendingReports from './PendingReports.vue'
import MailFormat from './MailFormat.vue'
import MailNotes from './MailNotes.vue'
import TopicDigest from './TopicDigest.vue'
import {extractNotes,category,rank,stamp,queryFor,fact} from './overview'
import {conversations} from './conversations'
import {useRecent} from './useRecent'
import {RefreshCw,MessagesSquare} from 'lucide-vue-next'
import Morning from './Morning.vue'
import ExecutiveDesk from './ExecutiveDesk.vue'
import FollowEntry from './FollowEntry.vue'
import DeskDialog from './DeskDialog.vue'
import {provideDesk} from './useDesk'
import {digestAt} from './workspace'
import {focusItems,notify} from './morning'
import Composer from './Composer.vue'
import Snooze from './Snooze.vue'
import Tools from './Tools.vue'
import Assistant from './Assistant.vue'
import {work,update,track,saveFile,decode} from './workflow'
import {classify} from './organize'
import CenterEditor from './CenterEditor.vue'
import {matchesEntryFilter} from './intelligence'
import {eventOf} from './projects'
import {Folder,Settings,BookMarked,AlarmClock,PenLine,Columns2,Paperclip,SlidersHorizontal,Sparkles,Sun,Inbox,CircleCheck,Clock3,Star,Newspaper,GitFork,Search,Plus,History,Mail,Menu,X,ChevronLeft,ChevronRight,PanelLeft,Rows2,Rows3,ArrowDownWideNarrow,CalendarDays,Trash2,BookOpen} from 'lucide-vue-next'
import {defaultBox} from './providers'
import Mailboxes from './Mailboxes.vue'
import ProductHistory from './ProductHistory.vue'
import BatchImport from './BatchImport.vue'
import {api} from './local'
import {reportPatch} from './core/records'
import {productKey,linesOf} from './timeline'
import ReportImport from './ReportImport.vue'
import {highlights} from './report'
import {weekOptions,ranges,entries,matchesEntry} from './weekly'
import WeekCompare from './WeekCompare.vue'
import BriefExcerpt from './BriefExcerpt.vue'
import Brand from './Brand.vue'
import BriefPanel from './BriefPanel.vue'
import {dateKey,weekStart,stages} from './mail'
const compact=window.matchMedia('(max-width: 620px)')
const narrow=ref(compact.matches)
function resizeSearch(){narrow.value=compact.matches}
compact.addEventListener('change',resizeSearch)
onUnmounted(()=>compact.removeEventListener('change',resizeSearch))
const today=ref(dateKey()), monday=computed(()=>weekStart(today.value))
const mainNav=[['今日速览',Sun],['主题查阅',BookOpen],['我的邮箱',Mail],['全部邮件',Inbox],['待处理',CircleCheck],['等回复',Clock3],['稍后再看',AlarmClock],['我的收藏',Star],['全局搜索',Search]]
const utilities=[['分类规则',SlidersHorizontal],['附件中心',Paperclip],['模型设置',Sparkles],['偏好与数据',Settings]]
const icons={'产品简报':Newspaper,'产品知识库':BookMarked,'产品时间线':History,'开源动态':GitFork,'邮件列表':Folder}
const editor=ref(false)
const entryFor=id=>work.center.entries.find(e=>e.id===id)
const labelFor=id=>entryFor(id)?.name||id
const groupTitle=computed(()=>work.center.title==='情报中心'?'关注主题':work.center.title)
const sections=computed(()=>[
  ...mainNav,
  ...work.center.entries.filter(e=>e.visible).map(e=>[e.id,icons[e.layout]]),
  ...utilities
])
const now=ref(Date.now())
const isLater=m=>m.later>now.value
const drafting=computed(()=>!!composer.data)
const utility=computed(()=>utilities.slice(0,3).some(([name])=>page.value===name))
let ticker
async function refreshWork(){
  if(!live.value&&connected.value.some(a=>!a.remember&&a.expires<=Date.now())){
    const before=mailStatus.value
    try{
      const next=await api('mail/status',{})
      if(!live.value&&mailStatus.value===before)mailStatus.value=next
    }catch(e){error.value=e.message}
  }
  today.value=dateKey()
  now.value=Date.now()
  await update()
}
onMounted(()=>{refreshWork();ticker=setInterval(refreshWork,60000);window.addEventListener('focus',refreshWork)})
onUnmounted(()=>{clearInterval(ticker);window.removeEventListener('focus',refreshWork)})
async function removeTask(m){
  if(confirm('仅移除本地记录？原邮件不受影响。')&&await update({op:'remove',id:m.id}))modal.value.close()
}
const collapsed=ref(localStorage.getItem('nm-sidebar')==='compact')
const dense=ref(localStorage.getItem('nm-density')==='dense')
const sort=ref('优先级')
watch(collapsed,v=>localStorage.setItem('nm-sidebar',v?'compact':'full'))
watch(dense,v=>localStorage.setItem('nm-density',v?'dense':'full'))
const route=ref(location.hash==='#mail'?'我的邮箱':'今日速览'),account=ref(''),q=ref(''),menu=ref(false),filter=ref('全部'),period=ref('本周')
const channel=computed(()=>entryFor(route.value))
const page=computed(()=>channel.value?.layout||route.value)
const custom=computed(()=>route.value.startsWith('topic-'))
function afterEdit(){
  if(custom.value&&!channel.value?.visible)go('今日速览')
  else if(channel.value)go(route.value)
}
watch(()=>work.center.version,()=>{
  if(custom.value&&!channel.value?.visible)go('今日速览')
})
const {initial:saved}=defineProps(['initial'])
const mailStatus=ref(saved.mailStatus)
const connected=computed(()=>mailStatus.value.accounts)
const overview=computed(()=>['今日速览','邮件列表'].includes(page.value))
const scan=computed(()=>overview.value||settings.summaries&&work.matters.some(t=>connected.value.some(a=>t.box===a.box))||['主题查阅','开源动态','全部邮件','全局搜索','待处理','等回复','稍后再看','我的收藏'].includes(page.value))
const {recent,batches,checked,extended,refresh,busy:scanning}=useRecent(connected,scan)
const boxes=computed(()=>connected.value.filter(a=>!account.value||a.user===account.value))
const shownBatches=computed(()=>batches.value.filter(b=>!account.value||b.user===account.value))
const selectedBox=ref(defaultBox(connected.value))
const selectedAccount=computed(()=>connected.value.find(a=>a.id===selectedBox.value))
function openBox(id){
  go('我的邮箱')
  selectedBox.value=id
}
const mails=ref(saved.imports)
const subscriptions=ref(saved.subscriptions||[])
let revision=saved.revision
const error=ref(''),busy=ref(false),batch=ref(false),product=ref('')
async function commit(next,following=subscriptions.value){
  if(busy.value)return false
  busy.value=true
  try{
    const result=await api('state',reportPatch(mails.value,next,revision,following))
    revision=result.revision
    mails.value=next
    subscriptions.value=following
    error.value=''
    return true
  }catch(e){error.value=e.message;return false}
  finally{busy.value=false}
}
const undo=ref()
let undoTimer
onUnmounted(()=>clearTimeout(undoTimer))
async function finish(m){
  if(!await changeFlag(m,{state:'已完成'}))return
  undo.value=m
  clearTimeout(undoTimer)
  undoTimer=setTimeout(()=>undo.value=null,6000)
}
async function restore(){
  const m=undo.value
  await changeFlag(m,{state:m.state||''})
}
async function snooze(m,t){
  const patch={later:t}
  if(t&&(!m.state||m.state==='已完成'))patch.state='待处理'
  if(await changeFlag(m,patch))modal.value.close()
}
async function changeFlag(m,patch){
  if(patch.state==='已完成')patch.later=0
  if(patch.state!==undefined&&undo.value?.id===m.id)undo.value=null
  if(m.tracked){
    const item=m.remote&&!m.saved?{...m,body:m.body?.slice(0,32000),notes:undefined,excerpt:undefined,remote:undefined}:{id:m.id}
    if(!await track(item,patch))return false
    if(current.value?.id===m.id){
      const fresh=allItems.value.find(i=>i.id===m.id)||m
      current.value=full.value?{...fresh,body:m.body,notes:m.notes}:fresh
    }
    return true
  }
  const next=mails.value.map(item=>item.id===m.id?{...item,...patch}:item)
  if(!await commit(next))return false
  if(current.value?.id===m.id)current.value=mails.value.find(i=>i.id===m.id)
  return true
}
function follow(line){
  const list=subscriptions.value.filter(id=>id!==line.id)
  if(!line.follow)list.push(line.id)
  commit(mails.value,list)
}
const noteCache=new WeakMap()
function annotate(m){
  const cached=noteCache.get(m)
  const notes=cached&&cached.body===m.body&&cached.title===m.title?cached.notes:extractNotes(m)
  if(notes!==cached?.notes)noteCache.set(m,{notes,body:m.body,title:m.title})
  return {...m,notes:corrected(m,notes),...classify(work.rules,m)}
}
const savedItems=computed(()=>[...work.tasks.map(m=>({...annotate(m),user:true,tracked:true,saved:true})),...mails.value.map(annotate)])
const allItems=computed(()=>{
  const items=new Map(savedItems.value.map(m=>[m.id,m]))
  for(const m of recent.value){
    const old=items.get(m.id)
    const live=annotate(m)
    items.set(m.id,{...live,...old,body:old?.body||m.body||'',notes:old?.body?old.notes:live.notes})
  }
  return [...items.values()]
})
const executive=provideDesk({accounts:connected,mails:allItems,account,today,now,open,batches,scanning})
const threads=computed(()=>{
  const indexed=new Map()
  const rows=allItems.value.filter(m=>m.tracked&&m.priority!=='静音')
    .map(m=>({...m,accountId:m.box,key:m.id})).sort((a,b)=>stamp(b)-stamp(a))
  for(const group of conversations(rows)){
    if(group.items.length>1)for(const m of group.items)indexed.set(m.id,group.items)
  }
  return indexed
})
const chain=computed(()=>threads.value.get(current.value?.id)||[])
function replyFor(m){
  if(!m?.reply)return
  return threads.value.get(m.id)?.find(row=>row.id!==m.id&&row.stamp>=m.reply.stamp&&row.folder==='inbox')
    ||allItems.value.find(row=>row.id===m.reply.id&&row.box===m.box)
}
const latestReply=computed(()=>replyFor(current.value))
watch(()=>{
  if(!settings.alerts)return []
  const at=new Date(now.value)
  const ready=!scanning.value&&!executive.sentBatches.value.some(b=>b.loading)&&[at.getHours(),at.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':')>=digestAt.value
  const records=executive.views.value.filter(t=>!t.closed&&t.role!=='info'&&(t.urgent||ready&&(t.changed||t.reviewDue)))
    .map(t=>({id:'case-'+t.id+'-'+t.reminderKey+'-'+ (t.urgent?'urgent':t.reviewDue?'due':'brief'),keep:true,urgent:t.urgent}))
  const asks=executive.previews.value.filter(t=>['decision','reply','mine'].includes(t.role)&&(ready||t.urgent))
    .map(t=>({id:t.id+(t.urgent?'-urgent':'-brief'),keep:true,urgent:t.urgent}))
  if(!ready)return [...records,...asks]
  const activeOrigins=new Set([...work.matters,...executive.previews.value.filter(t=>['decision','reply','mine'].includes(t.role))].map(t=>t.origin.id))
  const items=savedItems.value.filter(m=>m.user&&!activeOrigins.has(m.id))
  return [...records,...asks,...focusItems({scope:items,today:today.value,now:now.value,subscriptions:subscriptions.value,
    summary:entries(items,ranges('本周',today.value)[0])})]
},rows=>notify(rows,today.value),{immediate:true})
const sources=computed(()=>[...new Set([...connected.value.map(a=>a.user),...allItems.value.map(m=>m.mailbox),...work.files.map(f=>f.mailbox),...work.matters.map(t=>t.mailbox)].filter(Boolean))])
watch(sources,list=>{if(!list.includes(account.value))account.value=''})
const scope=computed(()=>allItems.value.filter(m=>
  (!account.value||account.value===m.mailbox)&&(!channel.value||matchesEntryFilter(channel.value,m))))
const lines=computed(()=>linesOf(scope.value,subscriptions.value))
const timeline=computed(()=>page.value==='产品时间线')
const search=computed(()=>q.value.trim().toLowerCase())
const query=computed(()=>queryFor(search.value,today.value))
const matches=m=>!search.value||query.value.match(m)
const brief=computed(()=>page.value==='产品简报')
const home=computed(()=>page.value==='今日速览'&&!search.value)
const topic=ref('')
const followed=computed(()=>lines.value.filter(l=>l.follow&&l.last>=monday.value))
const comparing=ref(false)
let compareFromAll=false
function toggleCompare(){
  if(!comparing.value){
    compareFromAll=period.value==='全部日期'
    if(compareFromAll)period.value='本周'
  }else if(compareFromAll&&period.value==='本周')period.value='全部日期'
  comparing.value=!comparing.value
}
const periods=computed(()=>weekOptions(scope.value,today.value))
const weeks=computed(()=>ranges(brief.value?period.value:'本周',today.value))
const records=computed(()=>scope.value.filter(m=>m.items&&(!product.value||productKey(m)===product.value)))
const summary=computed(()=>entries(records.value,weeks.value[0]))
const prior=computed(()=>comparing.value&&weeks.value[1]?entries(records.value,weeks.value[1]):[])
const combined=computed(()=>comparing.value?[...summary.value,...prior.value]:summary.value)
const digest=computed(()=>highlights(summary.value))
const topics=computed(()=>[...new Set(combined.value.flatMap(c=>c.tags))])
const risks=computed(()=>summary.value.filter(c=>c.risk).length)
const products=computed(()=>new Set(summary.value.map(c=>productKey(c.mail))).size)
const released=computed(()=>summary.value.filter(c=>c.stage==='已发布').length)
const tabs=computed(()=>brief.value?['全部',...stages.filter(s=>combined.value.some(c=>c.stage===s))]:
  ['全部','需回应','进度变化','风险','知悉',...(matching.value.some(m=>fact(m,'团队动作'))?['团队动作']:[])])
function matchTopic(c){
  return (!topic.value||c.tags.includes(topic.value))&&matchesEntry(c,search.value)
}
function filtered(items){
  return items.filter(c=>(filter.value==='全部'||filter.value===c.stage)&&matchTopic(c))
    .sort((a,b)=>Number(b.risk)-Number(a.risk)||Number(!!b.advice)-Number(!!a.advice)||b.mail.date.localeCompare(a.mail.date))
}
const visible=computed(()=>filtered(summary.value))
const previous=computed(()=>filtered(prior.value))
const analysisText=computed(()=>visible.value.filter(c=>c.mail.user).map(c=>
  [c.mail.date,c.mail.product,c.stage,c.text,c.source].filter(Boolean).join(' · ')
).join('\n'))
function inView(m,p){
  if(p==='稍后再看')return isLater(m)
  if(isLater(m)&&['今日速览','待处理','等回复'].includes(p))return false
  if(p==='我的收藏') return m.star
  if(p==='开源动态') return !!eventOf(m)
  if(p==='待处理'||p==='等回复')return m.state===p
  if(overview.value&&!search.value){
    if(m.priority==='静音'&&!m.state)return false
    if(p==='今日速览')return m.state!=='已完成'&&(!m.items||m.state||m.priority==='关注'||!entryFor('产品简报')?.visible)
  }
  return true
}
const noticeScope=computed(()=>home.value?scope.value.filter(m=>inView(m,'今日速览')):[])
const {available,hidden,folded,toggle:toggleNotices,warning:noticeWarning}=useNotices(noticeScope)
watch(search,()=>{if(overview.value)filter.value='全部'})
const matching=computed(()=>scope.value.filter(m=>matches(m)&&inView(m,page.value)&&(!home.value||!folded(m))))

function compare(a,b){
  if(page.value==='稍后再看')return a.later-b.later
  if(sort.value==='最新优先')return stamp(b)-stamp(a)
  if(sort.value==='最早优先')return stamp(a)-stamp(b)
  return rank(a,today.value)-rank(b,today.value)||(a.due||'9999').localeCompare(b.due||'9999')||stamp(b)-stamp(a)
}
const onlyTitle=m=>m.remote&&!m.body&&!m.attachmentCount
const selectedRead=ref(''),initialScene=ref('')
const wideScreen=window.matchMedia('(min-width: 1100px)')
const wide=ref(wideScreen.matches)
function resizePane(){wide.value=wideScreen.matches}
wideScreen.addEventListener('change',resizePane)
onUnmounted(()=>wideScreen.removeEventListener('change',resizePane))
const sideRead=computed(()=>overview.value&&settings.pane&&wide.value&&rows.value.length>0)
const chosenRead=computed(()=>rows.value.find(m=>m.id===selectedRead.value)||rows.value[0])
function chooseRead(m){
  if(sideRead.value)selectedRead.value=m.id
  else open(m)
}
const homeScenes=computed(()=>{
  const counts=new Map()
  for(const m of matching.value){
    const key=m.notes.scene
    if(key!=='一般邮件')counts.set(key,(counts.get(key)||0)+1)
  }
  return [...counts.entries()].sort((a,b)=>b[1]-a[1])
})
function listFacts(m){
  const fields=channel.value?.fields
  return m.notes.facts.filter(f=>f.kind!=='时限'&&(!fields?.length||fields.includes(f.kind))).slice(0,2)
}
const headers=computed(()=>overview.value||page.value==='全部邮件'?matching.value.filter(onlyTitle).length:0)
const fold=ref(false)
const sortedRows=computed(()=>matching.value.filter(m=>filter.value==='仅标题'?onlyTitle(m):!overview.value||category(m,filter.value)).sort(compare))
const rows=computed(()=>{
  if(!overview.value||!fold.value)return sortedRows.value
  const seen=new Set()
  return sortedRows.value.filter(m=>{
    const first=threads.value.get(m.id)?.[0]?.id
    if(!first||m.state==='待处理'||fact(m,'动作')||fact(m,'风险'))return true
    if(seen.has(first))return false
    seen.add(first)
    return true
  })
})
watch(tabs,values=>{if(filter.value==='团队动作'&&!values.includes('团队动作'))filter.value='全部'})
watch(headers,n=>{if(!n&&filter.value==='仅标题')filter.value='全部'})
const tabCount=t=>brief.value?combined.value.filter(c=>(t==='全部'||t===c.stage)&&matchTopic(c)).length:matching.value.filter(m=>category(m,t)).length
const panel=computed(()=>!sideRead.value&&home.value&&entryFor('产品简报')?.visible||brief.value&&!comparing.value&&!search.value&&!topic.value&&filter.value==='全部'&&digest.value.length>0)
function showBrief(target){
  go('产品简报')
  if(target==='交付风险')topic.value=target
  else if(target)filter.value=target
}
function go(p){
  initialScene.value='';selectedRead.value=''
  if(p.startsWith('topic-'))account.value=''
  if(p==='我的邮箱'){
    selectedBox.value=defaultBox(connected.value)
    account.value=''
  }
  history.replaceState(null,'',p==='我的邮箱'?'#mail':location.pathname)
  if(p!=='产品时间线')product.value=''
  comparing.value=false;topic.value='';route.value=p;filter.value='全部';q.value='';menu.value=false;period.value='本周'
  window.scrollTo(0,0)
}
async function reviewTime(){
  if(page.value!=='偏好与数据')go('偏好与数据')
  await nextTick()
  const form=document.querySelector('.trial')
  if(form){
    form.open=true
    form.scrollIntoView({block:'center'})
  }
}
function openNotification(){
  if(drafting.value||modal.value?.open||document.querySelector('dialog[open]')||page.value==='主题查阅')return
  account.value=''
  go('今日速览')
  refresh()
}
onMounted(()=>window.addEventListener('niumail-open-overview',openNotification))
onUnmounted(()=>window.removeEventListener('niumail-open-overview',openNotification))
watch(account,()=>product.value='')
watch(periods,options=>{
  if(!options.some(option=>option.value===period.value))period.value='本周'
})
watch(period,p=>{if(p==='全部日期')comparing.value=false})
watch(comparing,()=>{
  if(!tabs.value.includes(filter.value))filter.value='全部'
  if(!topics.value.includes(topic.value))topic.value=''
})
watch([account,period,product],()=>{filter.value='全部';topic.value=''})
const live=computed(()=>page.value==='我的邮箱')
const incoming=ref()
function importMail(data){
  open(null)
  incoming.value=data
  batch.value=true
}
const importKey=ref(0)
const modal=ref(),current=ref(),editing=ref(),field=ref(),sourceItem=ref()
const position=computed(()=>!current.value||sourceItem.value&&!sourceItem.value.kind||['全局搜索','开源动态','主题查阅'].includes(page.value)?-1:rows.value.findIndex(m=>m.id===current.value.id))
watch(allItems,items=>{
  if(!modal.value?.open||!current.value?.tracked||full.value)return
  const latest=items.find(m=>m.id===current.value.id)
  if(latest)current.value=latest
})
function step(offset){
  if(position.value<0)return
  const m=rows.value[position.value+offset]
  if(m)open(m)
}
const evidence=computed(()=>{
  const m=current.value
  const body=!showHistory.value&&!m?.items&&m?.notes?.history&&!m?.notes?.limited?m.notes.fresh:m?.body||''
  const item=sourceItem.value
  if(!item||item.attachment)return [body,'','']
  const quote=item.source||item.text
  const pos=item.subject?-1:item.start??body.indexOf(quote)
  if(pos<0||body.slice(pos,pos+quote.length)!==quote)return [body,'','']
  return [body.slice(0,pos),quote,body.slice(pos+quote.length)]
})
const showHistory=ref(false)
const fileNotice=ref('')
async function archiveFile(file){
  const {id,mailbox,title,date}=current.value
  if(await saveFile({name:file.name,mailbox,title:title.slice(0,200),day:date,source:id},decode(file.data))&&current.value?.id===id)
    fileNotice.value='已保存到附件中心'
}
const loadingMail=ref(false),readError=ref(''),full=ref()
let readId=0
function quote(f){
  sourceItem.value=f
  requestAnimationFrame(()=>modal.value.querySelector(f.subject?'h2':'mark')?.scrollIntoView({block:'center'}))
}
async function readFull(m){
  const key=++readId
  loadingMail.value=true;readError.value=''
  try{
    let location=m.remote
    if(!location){
      const a=connected.value.find(a=>a.box===m.box)
      if(!a)throw Error('请先连接来源邮箱。')
      const list=await api('mail/list',{id:a.id,folder:m.folder||'inbox',days:365,subject:m.title.slice(0,120)})
      const row=list.messages.find(r=>r.origin?.box===m.box&&(r.origin.id===m.id||m.folder==='sent'&&m.messageId&&r.origin.messageId===m.messageId))
      if(!row)throw Error('近期列表中未找到原邮件，请到来源邮箱查阅。')
      location={id:a.id,key:list.key,mid:row.id}
      m={...row.origin,tracked:true,user:true,remote:location,...m}
    }
    const result=await api('mail/read',{id:location.id,key:location.key,ids:[location.mid],preview:true})
    if(key!==readId)return
    if(!result.parts.length)throw Error(result.warnings.join('；')||'未能读取正文，请刷新后重试。')
    full.value=result
    const body=result.parts.filter(p=>!p.attachment).map(p=>p.body).join('\n\n')
    current.value={...m,evidenceOnly:false,body,notes:corrected(m,extractNotes({...m,body})),clipped:false,attachmentNames:result.files?.map(f=>f.name)||m.attachmentNames}
    const hit=sourceItem.value
    if(hit?.attachment){
      const index=result.parts.filter(p=>p.attachment).findIndex(p=>p.sourceName===hit.sourceName&&p.body.slice(hit.start,hit.start+hit.text.length)===hit.text)
      if(index>=0)quote({...hit,index})
      else readError.value='未在当前附件中找到原句，请核对原件。'
    }else if(hit?.text&&body.slice(hit.start,hit.start+hit.text.length)===hit.text)quote(hit)
    else{
      if(hit?.text&&!hit.subject)readError.value='未在当前正文中定位到原句，请对照保存的摘录。'
      sourceItem.value=null
    }
  }catch(e){if(key===readId)readError.value=e.message}
  finally{if(key===readId)loadingMail.value=false}
}
async function inspectSession(m){
  const key=++readId
  readError.value='';loadingMail.value=true
  try{
    const result=await reviewAttachments(m)
    if(key===readId)full.value=result
  }catch(e){if(key===readId)readError.value=e.message}
  finally{if(key===readId)loadingMail.value=false}
}
function closed(){
  if(current.value?.session){readId++;current.value=null;full.value=null;sourceItem.value=null}
}
function open(m,item){
  showHistory.value=false
  fileNotice.value=''
  readId++;loadingMail.value=false;readError.value='';full.value=null
  incoming.value=null
  if(!m){importKey.value++;batch.value=false}
  current.value=m
  if(m?.session&&m.review)full.value=m.review
  sourceItem.value=item
  editing.value=null
  if(!modal.value.open)modal.value.showModal()
  if(m?.evidenceOnly||m?.remote&&!m.body&&!m.attachmentCount||m?.tracked&&item?.sourceName&&item?.attachment)readFull(m)
  requestAnimationFrame(()=>{
    modal.value.scrollTop=0
    modal.value.querySelector('mark')?.scrollIntoView({block:'center'})
  })
}
async function saveReport(data){
  const reports=[data].flat().map(d=>({...d,id:d.id||crypto.randomUUID(),user:true,from:d.from||'本地导入',title:d.title&&d.from!=='本地导入'?d.title:d.product+' · 产品周报',time:''}))
  const ids=new Set(reports.map(r=>r.id))
  const next=[...reports,...mails.value.filter(m=>!ids.has(m.id))]
  let following=subscriptions.value
  if(editing.value){
    const previous=productKey(editing.value)
    if(following.includes(previous)&&!next.some(m=>productKey(m)===previous))
      following=[...new Set(following.map(k=>k===previous?productKey(reports[0]):k))]
  }
  if(!await commit(next,following))return
  if(account.value&&reports.some(m=>m.mailbox!==account.value))account.value=''
  go('产品简报')
  if(reports.some(d=>d.date<monday.value))period.value='全部日期'
  modal.value.close()
}
async function remove(){
  if(confirm('从本地移除这份周报和对应的简报条目？')&&await commit(mails.value.filter(m=>m.id!==current.value.id)))modal.value.close()
}
function syncLocation(){go(location.hash==='#mail'?'我的邮箱':'今日速览')}
onMounted(()=>window.addEventListener('hashchange',syncLocation))
onUnmounted(()=>window.removeEventListener('hashchange',syncLocation))
function shortcut(e){
  if((e.metaKey||e.ctrlKey)&&e.key==='k'&&!document.querySelector('dialog[open]')){
    const input=field.value||document.querySelector('#liveSearch input')
    if(input){e.preventDefault();input.focus();input.select()}
  }
  if(e.key==='Escape')menu.value=false
  if(sideRead.value&&!document.querySelector('dialog[open]')&&!e.target.closest('input,textarea,select,details')&&!e.altKey&&!e.ctrlKey&&!e.metaKey){
    if(['ArrowUp','ArrowDown','j','k'].includes(e.key)){
      e.preventDefault()
      const i=rows.value.indexOf(chosenRead.value)+(['ArrowUp','k'].includes(e.key)?-1:1)
      if(rows.value[i])selectedRead.value=rows.value[i].id
      requestAnimationFrame(()=>document.querySelector('.readSelected')?.scrollIntoView({block:'nearest'}))
    }else if(e.key==='Enter'&&!e.target.closest('button'))open(chosenRead.value)
  }
  if(executive.popup.value||drafting.value||!modal.value.open||position.value<0||e.target.closest('input,textarea,select,details')||e.altKey||e.ctrlKey||e.metaKey)return
  if(e.key==='ArrowLeft')step(-1)
  if(e.key==='ArrowRight')step(1)
}
onMounted(()=>window.addEventListener('keydown',shortcut))
onUnmounted(()=>window.removeEventListener('keydown',shortcut))
</script>
<template>
<TrialTimer v-if="trialClock.field" @review="reviewTime"/>
<div v-if="menu" class="veil" @click="menu=false"></div>
<aside :class="{show:menu,collapsed}">
  <Brand/>
  <template v-for="([name,icon],i) in sections" :key="name">
    <button v-if="i===mainNav.length" class="centerSetup" title="自定义关注主题" aria-label="自定义关注主题" @click="editor=true;menu=false">
      <span class="navname">{{groupTitle}}</span><Settings/>
    </button>
    <small v-if="name==='全部邮件'">邮件整理</small>
    <small v-if="name==='分类规则'">工具与设置</small>
    <button :title="labelFor(name)" :aria-label="labelFor(name)" :aria-current="route===name?'page':undefined" :class="{active:route===name&&(!live||selectedBox==='all')}" @click="go(name)"><component :is="icon"/><span class="navname">{{labelFor(name)}}</span><span class="badge" v-if="['待处理','等回复','稍后再看'].includes(name)&&scope.some(m=>inView(m,name))">{{scope.filter(m=>inView(m,name)).length}}</span></button>
    <template v-if="name==='我的邮箱'">
      <button v-for="a in connected" :key="a.id" class="boxLink" :title="a.user" :aria-label="a.user" :class="{active:live&&selectedBox===a.id}" @click="openBox(a.id)">
        <i class="dot" :style="{background:a.color||'var(--brand)'}"></i>
        <span class="navname">{{a.alias||a.user}}</span>
      </button>
      <button v-if="connected.length" class="boxLink" :class="{active:live&&selectedBox==='manage'}" title="账号管理" aria-label="账号管理" @click="openBox('manage')"><Settings/><span class="navname">账号管理</span></button>
      <button class="boxLink addBox" :class="{active:live&&selectedBox==='add'}" title="添加邮箱" aria-label="添加邮箱" @click="openBox('add')"><Plus/><span class="navname">添加邮箱</span></button>
    </template>
  </template>
</aside>
<main>
<header><button class="mobile" aria-label="导航" @click="menu=true"><Menu/></button>
<button class="railToggle" :aria-expanded="!collapsed" :aria-label="collapsed?'展开侧栏':'收起侧栏'" @click="collapsed=!collapsed"><PanelLeft/></button>
<label v-if="!live&&!['模型设置','偏好与数据'].includes(page)" class="search" ><Search/><input ref="field" type="search" v-model="q" :placeholder="page==='主题查阅'?'输入主题或提问，如「某项目谁负责」「某版本进展如何」':page==='全局搜索'?'搜索本地邮件、周报和附件':page==='产品知识库'?'搜索能力、版本和环境':utility?'搜索'+page:timeline?'搜索当前产品的历史进展':narrow?(brief?'搜简报':'搜邮件'):brief?'搜索产品、周报内容':'搜索邮件，如「本周需要我回复的邮件」'"><kbd>⌘ K</kbd></label>
<div id="liveSearch"></div>
<button class="compose" aria-label="写邮件" title="写邮件" @click="compose(live&&selectedAccount?{mailbox:selectedAccount.user,box:selectedAccount.box}:{})"><PenLine/><span>写邮件</span></button>
<button class="import" @click="open(null)"><Plus/>导入周报</button></header>
<article :class="{dense}">
<p class="risk" v-if="work.error">{{work.error}}</p><p v-if="error">{{error}}</p>
<div class="heading pageTitle"><h1>{{labelFor(route)}}</h1><button v-if="channel" aria-label="编辑栏目" title="编辑栏目" @click="editor=true"><Settings/></button><select v-if="!live&&sources.length&&!['偏好与数据','模型设置','分类规则'].includes(page)" class="sourceFilter" aria-label="来源邮箱" v-model="account"><option value="">所有邮箱</option><option v-for="source in sources" :key="source">{{source}}</option></select><span v-if="!brief" :key="today"><CalendarDays/>{{new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'})}}</span>
<select v-else aria-label="周报范围" v-model="period"><option v-for="p in periods" :value="p.value" :key="p.value">{{p.label}}</option></select></div>
<PendingReports v-if="home||route==='产品简报'" :accounts="boxes" :revision="mails" @import="importMail"/>
<Mailboxes v-if="live" :revision="mails"  v-model:status="mailStatus" v-model:selected="selectedBox" @import="importMail"/>
<Library :today="today" :encrypted="saved.encrypted" v-else-if="page==='偏好与数据'" @draft="d=>composer.data={...d}"/>
<Explorer :account="account" v-else-if="page==='主题查阅'" :items="scope" :query="q" :today="today" :initial="initialScene" @open="open" @clear="q=''"/>
<LocalSearch :query="query" v-else-if="page==='全局搜索'" :account="account" :search="search" :scope="scope" @open="open"/>
<Knowledge :key="route" v-else-if="page==='产品知识库'" :scope="scope" :lines="lines" :search="search" :today="today" @open="open"/>
<Tools v-else-if="utility" :scope="scope" :key="page" :page="page" :search="search" :account="account" @import="importMail"/>
<template v-else>
<div v-if="(overview||page==='全部邮件')&&boxes.length" class="syncLine">
  <button :disabled="scanning" @click="refresh()" aria-label="刷新近期邮件"><RefreshCw/>{{scanning?'正在提炼':'刷新'}}</button>
  <span>近 31 天 · {{extended?'已加载 '+shownBatches.reduce((n,b)=>n+b.rows.length,0)+' 封，刷新回到最新':'每个邮箱最新 20 封'}}及本地记录</span>
  <span v-if="checked&&!scanning">{{new Date(checked).toLocaleTimeString()}} 更新</span>
  <button v-if="headers&&!scanning" @click="filter=filter==='仅标题'?'全部':'仅标题'" :class="{active:filter==='仅标题'}" :aria-pressed="filter==='仅标题'" title="可能因邮件过大、断线或已关闭自动提炼。打开邮件可尝试读取正文。">{{headers}} 封仅标题</button>
  <button v-if="shownBatches.some(b=>b.more)" :disabled="scanning" @click="refresh(true)">提炼更早来信</button>
  <button @click="go('我的邮箱')">查看收件箱</button>
  <button v-if="available&&['全部','知悉'].includes(filter)" :disabled="scanning" title="仅收起当前范围已加载的普通知悉邮件，保留星标、关注和附件，不改变邮箱已读状态" @click="toggleNotices(true)">收起知悉 {{available}} 封</button>
  <button v-if="hidden" :disabled="scanning" @click="toggleNotices(false);filter='全部'">恢复已收起 {{hidden}} 封</button>
  <span v-if="noticeWarning" role="status">{{noticeWarning}}</span>
  <span v-for="b in shownBatches.filter(b=>b.error)" class="risk">{{b.user}} · {{b.error}}<template v-if="b.lastOnline"> · 上次在线 {{new Date(b.lastOnline).toLocaleTimeString()}}</template></span>
</div>
<ExecutiveDesk v-if="home&&homeOrderSettings[0].name==='领导速览'&&homeOrderSettings[0].visible"/>
<div :class="{split:panel,readingSplit:sideRead}">
<div class="stream">
<TopicDigest v-if="page==='邮件列表'&&matching.length" :items="matching" title="主题摘录" :fields="channel?.fields" @open="open"/>
<template v-if="home" v-for="section in homeOrderSettings" :key="section.name">
  <template v-if="section.visible">
<ExecutiveDesk v-if="section.name==='领导速览'&&homeOrderSettings[0].name!=='领导速览'"/>
<div class="sceneBar" v-if="section.name==='来信类型'&&homeScenes.length">
  <button v-for="[name,n] in homeScenes" :key="name" @click="go('主题查阅');initialScene=name">{{name}} <small>{{n}}</small></button>
</div>
<Morning v-if="section.name==='重点摘录'"  :scope="scope" :summary="summary" :subscriptions="subscriptions" :today="today" :now="now" @open="open"/>
<div v-if="section.name==='本周订阅'&&followed.length" class="topics"><strong>本周订阅</strong>
<button v-for="l in followed" class="active" @click="go('产品简报');product=l.id">{{l.product}} · {{l.last.slice(5)}}</button></div>
  </template>
</template>
<ProjectFeed v-if="page==='开源动态'" :key="route" :scope="scope" :search="search" @open="open"/>
<ProductHistory v-else-if="timeline" :key="route"  :initial="product" :scope="scope" :lines="lines" :search="search" :busy="busy" @open="open" @follow="follow"/>
<template v-else>
<div v-if="brief" class="actions briefTools">
<select v-model="product" aria-label="产品线"><option value="">全部产品线</option><option v-for="l in lines" :value="l.id">{{l.product}} · {{l.mailbox||'本地导入'}}</option></select>
<button class="source" @click="go('产品时间线')"><History/>查看时间线</button>
<button class="source" :class="{active:comparing}" :aria-pressed="comparing" @click="toggleCompare"><Columns2/>{{comparing?'返回简报':weeks.length===1?'本周对比':'周对比'}}</button>
<BriefExcerpt v-if="!comparing" :visible="visible" :today="today" :range="weeks[0]"/>
</div>
<div v-if="brief&&!comparing" class="intro"><span v-if="weeks[0].start">{{weeks[0].label}}　</span>{{products}} 条产品线 · {{summary.length}} 项变化 · 已发布 {{released}} 项 · {{risks}} 项交付风险</div>
<Assistant :mailbox="visible.map(c=>c.mail.mailbox)" v-if="brief&&!comparing&&analysisText" :body="analysisText" label="AI 汇总当前简报"/>
<div v-if="brief" class="topics" :class="{comparing}"><button :class="{active:!topic}" @click="topic=''">全部主题</button><button v-for="t in topics" :class="{active:topic===t}" @click="topic=topic===t?'':t">{{t}}</button></div>
<div class="listHead">
  <div class="tabs" v-if="overview||brief">
    <button v-for="t in tabs" :class="{chosen:filter===t}" :aria-pressed="filter===t" @click="filter=t"><span>{{t==='全部'&&overview?'全部':labelFor(t)}}</span><span class="count">{{tabCount(t)}}</span></button>
  </div>
  <div v-else class="intro">{{rows.length}} 封邮件</div>
  <div v-if="!brief" class="listControls">
    <button v-if="overview&&threads.size" :class="{active:fold}" :aria-pressed="fold" @click="fold=!fold">{{fold?'展开会话（另 '+(sortedRows.length-rows.length)+' 封）':'折叠同会话'}}</button>
    <button v-if="wide&&overview" :class="{active:settings.pane}" :aria-pressed="settings.pane" aria-label="切换阅读窗格" title="阅读窗格 · ↑ ↓ 选信，回车打开" @click="setPreference('pane',!settings.pane)"><Columns2/></button>
    <label :title="'排序 · '+sort"><ArrowDownWideNarrow/><select v-model="sort" aria-label="邮件排序"><option>优先级</option><option>最新优先</option><option>最早优先</option></select></label>
    <button :aria-label="dense?'舒适列表':'紧凑列表'" :title="dense?'舒适列表':'紧凑列表'" @click="dense=!dense"><component :is="dense?Rows2:Rows3"/></button>
  </div>
</div>
<WeekCompare v-if="comparing" :ranges="weeks" :current="visible" :previous="previous" @open="open"/>
<template v-else-if="brief">
  <div v-for="(c,i) in visible" :key="i" class="change">
    <button class="info" @click="open(c.mail,c)">
      <div class="meta"><strong>{{c.mail.product}}</strong><em :class="{ok:c.stage==='已发布'}">{{c.stage}}</em></div>
      <div v-if="c.tags.length||c.versions.length" class="topicline">{{[...c.versions,...c.tags].join(' · ')}}</div>
      <div>{{c.text}}</div>
      <div v-if="c.advice" class="muted" :class="{risk:c.risk}">售前建议 · {{c.advice}}</div>
      <div class="muted">{{c.mail.date}} · {{c.mail.mailbox||'本地导入'}}</div>
    </button>
    <button class="source" @click="open(c.mail,c)"><BookOpen/>原文</button>
  </div>
</template>
<template v-else>
  <WindowList :items="rows" v-slot="{item:m}">
  <div class="row mailrow" :class="{quick:overview,readSelected:sideRead&&m.id===chosenRead?.id}">
    <button class="info" @click="chooseRead(m)">
      <b class="avatar" :class="m.repo?'git':m.items?'paper':'a'+m.id"><GitFork v-if="m.repo"/><Newspaper v-else-if="m.items"/><template v-else>{{m.from[0]}}</template></b>
      <div class="body"><div class="meta"><strong>{{m.from}}</strong><span class="originBox" v-if="overview&&m.mailbox">{{connected.find(a=>a.user===m.mailbox)?.alias||m.mailbox}}</span><span class="partialMail" v-if="m.remote&&(!m.body||m.clipped||m.attachmentCount)">{{m.clipped?'正文节选':m.attachmentCount?'含附件':'仅标题'}}</span><span v-if="threads.has(m.id)" class="threadSize"><MessagesSquare/>{{threads.get(m.id).length}}</span><em v-if="m.priority">{{m.priority}}</em><em v-if="m.reply&&m.state==='待处理'">收到回复</em><em v-if="m.state" :class="{waiting:m.state==='等回复',ok:m.state==='已完成'}">{{m.state}}</em></div>
      <div class="subject"><span v-if="isLater(m)" class="waiting">{{new Date(m.later).toLocaleString()}}　</span>{{m.title}}</div><div class="muted preview"><span v-if="m.due&&m.state!=='已完成'" :class="{risk:m.due<=today}">{{m.due<today?'已逾期':'到期'}} {{m.due}} · </span><template v-if="overview">
        <span v-if="m.reply&&replyFor(m)?.body" class="excerpt"><b>回信</b>{{replyFor(m).body}}</span>
        <span v-else-if="!settings.excerpts">{{m.notes.fresh?.slice(0,130)}}</span>
        <template v-else v-for="f in listFacts(m)" :key="f.kind"><span class="excerpt" :class="{risk:f.kind==='风险'}"><b>{{f.kind}}</b>{{f.text}}</span></template>
        <span v-if="settings.excerpts&&!listFacts(m).length&&!replyFor(m)?.body">{{m.attachmentCount?'打开查看附件':m.body?'查看原文':'点击查看原邮件'}}</span>
      </template><template v-else><span class="origin">{{m.tags[0]||m.mailbox||m.repo||'本地导入'}}</span>{{m.body}}</template></div></div>
      <time :title="m.date">{{m.time||(m.stamp&&m.date===today?new Date(m.stamp).toTimeString().slice(0,5):m.date.slice(5))}}<span v-if="overview&&fact(m,'时限')" class="deadline">{{fact(m,'时限').text}}</span></time>
    </button>
    <button v-if="m.state==='待处理'||m.state==='等回复'||overview&&category(m,'需回应')" class="finish" :disabled="busy" title="标为已完成" aria-label="标为已完成" @click="finish(m)"><CircleCheck/></button>
    <button :aria-label="m.star?'取消收藏':'收藏'" class="star" @click="changeFlag(m,{star:!m.star})"><Star :class="{gold:m.star}"/></button>
  </div>
  </WindowList>
</template>
<div class="empty" v-if="home&&!allItems.length&&!connected.length"><Mail/>登录邮箱，集中查阅近期来信、待回应内容和进度变化。<button @click="openBox('add')">登录邮箱</button></div>
<div class="empty" v-else-if="home&&!rows.length&&hidden&&['全部','知悉'].includes(filter)">已收起 {{hidden}} 封普通知悉邮件，原邮箱未改动。<button @click="toggleNotices(false)">撤销收起</button></div>
<div class="empty" v-else-if="home&&!rows.length&&filter==='全部'"><Inbox/>{{scanning?'正在读取近期邮件…':'暂无可速览的来信'}}<button @click="go('我的邮箱')">打开邮箱</button></div>
<div class="empty" v-else-if="brief?!visible.length&&!previous.length:!rows.length"><Inbox/>当前范围没有匹配内容<button @click="product='';topic='';account='';q='';filter='全部';period='全部日期'">清除筛选</button></div>
</template>
</div>
<ReadingPane v-if="sideRead" :rows="rows" :selected="selectedRead" :fields="channel?.fields" @select="selectedRead=$event" @open="open"/>
<BriefPanel v-if="panel" :key="route" :brief-name="labelFor('产品简报')"  :home="home" :period="period" :summary="summary" :products="products" :risks="risks" :released="released" :digest="digest" @brief="showBrief" @open="open" @import="open(null)"/>
</div>
</template>
</article>
<div v-if="undo" role="status" class="undo"><CircleCheck/>已标为完成<button @click="restore">撤销</button></div>
</main>
<CenterEditor v-if="editor" :sources="sources" :items="allItems" :initial="route" @saved="afterEdit" @close="editor=false"/>
<DeskDialog v-if="executive.popup.value"/>
<Composer v-if="drafting"/>
<dialog ref="modal" @close="closed" :class="{reader:current}">
<button class="close" aria-label="关闭" @click="modal.close()"><X/></button>
<template v-if="current">
<div class="paging" v-if="position>=0">
<button aria-label="上一封" title="上一封 ←" :disabled="!position" @click="step(-1)"><ChevronLeft/></button>
{{position+1}} / {{rows.length}}
<button aria-label="下一封" title="下一封 →" :disabled="position===rows.length-1" @click="step(1)"><ChevronRight/></button>
</div>
<h2 :class="{subjectQuote:sourceItem?.subject}">{{current.title}}</h2>
<p class="muted">{{current.from}} · {{current.mailbox||'本地导入'}} · {{current.date}} {{current.time}}</p>
<div class="muted" v-if="current.sourceName">来源 · {{current.sourceName}}</div>
<section v-if="current.reply" class="replyNote">
  <strong>收到回复 · {{current.reply.from}}</strong>
  <button v-if="latestReply" @click="open(latestReply)">{{latestReply.body?.slice(0,220)||latestReply.title}}　查看回信</button>
  <button v-else-if="current.reply.id" :disabled="loadingMail" @click="readFull({...current.reply,box:current.box,folder:'inbox'})">{{current.reply.title}} · 读取回信</button>
  <p v-else>{{current.reply.title}} · {{current.reply.date}} · 当前范围未加载回信正文</p>
</section>
<p v-if="!full&&current.remote&&(current.clipped||current.attachmentCount||!current.body)" class="muted">{{current.clipped?'正文为节选。':''}}{{current.attachmentCount?'附件内容尚未提炼。':''}}{{!current.body&&!current.attachmentCount?'目前仅有标题。':''}}</p>
<p class="risk" v-if="current.originalUnavailable">未能定位现有原文，请核对保存的摘录。{{current.quote}}</p>
<p class="muted" v-if="current.evidenceOnly">原信未在当前列表中。已保存的依据摘录</p>
<blockquote v-if="current.evidenceOnly">{{current.quote}}</blockquote>
<FollowEntry v-if="!current.session&&!current.originalUnavailable" :attachments="full?.parts?.some(p=>p.attachment)" :mail="current" :key="current.id"/>
<MailNotes v-if="current.tracked||current.session" :fields="channel?.fields" :key="current.id" :mail="current" @quote="quote"/>
<details v-if="chain.length>1" class="related">
  <summary>查看会话 · {{chain.length}} 封</summary>
  <TopicDigest :items="chain" title="往来摘要" @open="open"/>
  <button v-for="m in chain" :key="m.id" @click="open(m)" :class="{active:m.id===current.id}">{{m.date}} · {{m.from}}　{{m.title}}</button>
</details>
<template v-if="current.tracked">
  <button class="source" v-if="!full" :disabled="loadingMail" @click="readFull(current)">{{loadingMail?'读取中…':current.clipped?'展开完整正文':current.attachmentCount?(current.unknown?'查看原邮件及附件':'查看原邮件及附件（'+current.attachmentCount+'）'):'读取完整邮件及附件'}}</button>
  <p class="risk" v-if="readError">{{readError}}</p>
  <template v-if="full"><p class="risk" v-for="w in full.warnings">{{w}}</p>
    <button class="source" v-for="file in full.files" @click="archiveFile(file)">归档附件 · {{file.name}}</button>
    <span role="status">{{fileNotice}}</span>
    <ExtraReader :key="current.id" :files="full.files"/>
    <button class="source" @click="importMail(full)">提炼为周报</button>
  </template>
  <p class="muted" v-if="!current.remote&&!current.body&&!loadingMail">仅保存了邮件标题，可到「我的邮箱」按主题查询正文。</p>
  <label v-if="current.saved">提醒日期 <input aria-label="提醒日期" type="date" :value="current.due" @change="changeFlag(current,{due:$event.target.value})"></label>
  <p v-if="current.state==='等回复'" class="muted">{{current.messageId||current.thread?'连接期间按会话或直接回复标识追踪新来信。':'缺少会话标识，仅支持手动更新。'}}</p>
</template>
<template v-if="current.session">
  <p class="muted">临时查阅 · 不写入邮箱或本地记录{{current.clipped?' · 正文节选':''}}</p>
  <button v-if="current.attachmentCount&&!full" class="source" :disabled="loadingMail" @click="inspectSession(current)">{{loadingMail?'正在读取…':'本机读取附件文字 · '+current.attachmentCount}}</button>
  <p v-if="readError" class="risk">{{readError}}</p>
  <p v-for="w in full?.warnings" class="muted">{{w}}</p>
</template>
<details class="attachmentText" v-for="(p,i) in full?.parts?.filter(p=>p.attachment)" :key="current.id+i" :open="sourceItem?.attachment&&sourceItem.index===i">
  <summary>{{p.method?p.method+' · ':''}}{{p.sourceName}}</summary>
  <small class="muted" v-if="p.method==='图片识别'||p.method==='图中文字'">文字顺序与图中位置可能不同，请核对原件。</small>
  <pre :data-evidence="current.id" :data-attachment="p.sourceName" v-if="sourceItem?.attachment&&sourceItem.index===i">{{p.body.slice(0,sourceItem.start)}}<mark>{{sourceItem.text}}</mark>{{p.body.slice(sourceItem.start+sourceItem.text.length)}}</pre>
  <pre :data-evidence="current.id" :data-attachment="p.sourceName" v-else>{{p.body}}</pre>
</details>
<MailFormat :original="current.session?current.original:null" :key="current.id" :html="full?.parts[0]?.html"/>
<pre :data-evidence="current.id">{{evidence[0]}}<mark v-if="evidence[1]">{{evidence[1]}}</mark>{{evidence[2]}}</pre>
<button class="source" v-if="!current.items&&current.notes?.history&&!current.notes.limited" @click="showHistory=!showHistory">{{showHistory?'收起历史引用':'展开历史引用'}}</button>
<template v-if="!current.session&&!current.originalUnavailable&&!current.evidenceOnly">
<Snooze :now="now" :until="current.later" @set="t=>snooze(current,t)"/>
<div v-if="current.tracked" class="actions">
  <button @click="compose({...current,body:full?.parts[0]?.body??current.body,response:full?.parts[0]?.response,recipients:full?.parts[0]?.recipients})">回复</button><button v-if="full?.parts[0]?.recipients?.length" @click="compose({...current,body:full?.parts[0]?.body??current.body,response:full?.parts[0]?.response,recipients:full?.parts[0]?.recipients},false,true)">全部回复</button><button @click="compose({...current,body:full?.parts[0]?.body??current.body},true)">转发</button>
  <a v-if="webmail[current.provider]" :href="webmail[current.provider]" target="_blank" rel="noopener noreferrer">打开原邮箱</a>
</div>
<p class="muted" v-if="current.remote&&!current.saved">手动标记或收藏会在本机保留邮件信息及前 32000 字。</p>
<Assistant :key="current.id"  :body="current.notes?.fresh??current.body" :mailbox="current.mailbox"/>
<button v-if="current.user&&!current.tracked" class="source"  @click="editing=current;batch=false;current=null;modal.scrollTop=0">修改提炼结果</button>
<div class="actions"><button v-for="s in ['待处理','等回复','已完成']" :class="{active:current.state===s}" @click="changeFlag(current,{state:current.state===s?'':s})">{{s}}</button>
<button @click="changeFlag(current,{star:!current.star})"><Star :class="{gold:current.star}"/>收藏</button><button v-if="current.saved" @click="removeTask(current)">移除记录</button><button v-else-if="current.user&&!current.tracked" @click="remove"><Trash2/>移除</button></div>
</template>
</template>
<template v-else>
<div v-if="!editing&&!incoming" class="tabs import-tabs">
<button :class="{chosen:!batch}" @click="batch=false">粘贴正文</button>
<button :class="{chosen:batch}" @click="batch=true">批量文件与邮箱</button>
</div>
<BatchImport v-if="batch" :incoming="incoming" :key="importKey" :mails="mails" :imap="saved.imap" :busy="busy" @save="saveReport"/>
<ReportImport v-else :key="importKey" :mails="mails" :existing="editing" @save="saveReport"/>
</template>
<p class="risk" v-if="work.error">{{work.error}}</p><p v-if="error" role="alert">{{error}}</p>
</dialog>
</template>
