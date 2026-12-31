<script setup>
import ExtraReader from './ExtraReader.vue'
import MailFormat from './MailFormat.vue'
import MailNotes from './MailNotes.vue'
import FollowEntry from './FollowEntry.vue'
import WindowList from './WindowList.vue'
import MailDigest from './MailDigest.vue'
import {allowAlerts} from './morning'
import {ref,computed,watch,onMounted,onUnmounted} from 'vue'
import {Archive,Inbox,Search,SlidersHorizontal,ChevronLeft,ChevronRight,Send,FileText,Trash2,ChevronDown} from 'lucide-vue-next'
import {settings,compose} from './workspace'
import Snooze from './Snooze.vue'
import {work,track,update,saveFile,decode} from './workflow'
import {address,classify} from './organize'
import Assistant from './Assistant.vue'
import {api} from './local'
import {currentText} from './insights'
import {conversations} from './conversations'
const wide=window.matchMedia('(min-width:1080px)')
const enough=ref(wide.matches)
const resize=()=>enough.value=wide.matches
onMounted(()=>wide.addEventListener('change',resize))
onUnmounted(()=>wide.removeEventListener('change',resize))
const pane=computed(()=>settings.pane&&enough.value)
const props=defineProps(['accounts','unified'])
const emit=defineEmits(['import','reconnect'])
const folders=[['inbox','收件箱',Inbox],['sent','已发送',Send],['archive','归档',Archive],['drafts','草稿',FileText],['trash','已删除',Trash2]]
const weekly=ref(false),folder=ref('inbox'),subject=ref(''),from=ref(''),days=ref(31)
const selected=ref([]),expanded=ref([]),opened=ref(null),busy=ref(false),error=ref('')
const lists=ref([]),unread=ref(false),threaded=ref(true),notify=ref(false),last=ref('')
const request=(action,body)=>api('mail/'+action,body)
const filters=ref(false)
const applied=ref({weekly:false,subject:'',from:'',days:31})
const dirty=computed(()=>weekly.value!==applied.value.weekly||subject.value!==applied.value.subject||from.value!==applied.value.from||days.value!==applied.value.days)
const segment=ref(''),notice=ref('')
const quote=ref()
function locate(f){
  quote.value=f
  requestAnimationFrame(()=>viewer.value?.querySelector(f.subject?'h2':'mark')?.scrollIntoView({block:'center'}))
}
const quoted=computed(()=>{
  const text=opened.value?.parts[0].body||''
  const source=quote.value?.source||quote.value?.text
  const pos=quote.value&&!quote.value.subject?quote.value.start??text.indexOf(source):-1
  return pos<0||text.slice(pos,pos+source.length)!==source?[text]:[text.slice(0,pos),source,text.slice(pos+source.length)]
})
const viewer=ref(),batch=ref(null)
const current=computed(()=>messages.value.find(m=>m.key===opened.value?.key))
const custom=ref([]),folderName=ref(''),moveTo=ref('')
watch(()=>props.accounts.map(a=>a.id).join(','),()=>{custom.value=[];moveTo.value='';folderName.value='';if(folder.value.startsWith('custom-'))folder.value='inbox'})
function chooseFolders(add=false){
  const a=props.accounts[0],name=add?folderName.value.trim():''
  if(!a||props.unified||add&&(!name||!confirm('在 '+a.user+' 新建文件夹「'+name+'」？')))return
  run(async()=>{
    const result=await request('folders',{id:a.id,mailbox:a.user,name,confirm:add})
    custom.value=result.folders
    moveTo.value=''
    if(add)folderName.value=''
    notice.value='已读取 '+custom.value.length+' 个文件夹或标签'
  })
}
const destinations=computed(()=>[
  ...(folder.value==='inbox'?[['archive','归档邮件']]:[]),
  ...(['archive','trash'].includes(folder.value)||folder.value.startsWith('custom-')?[['inbox','移回收件箱']]:[]),
  ...(['inbox','archive','sent'].includes(folder.value)?[['trash','移至已删除']]:[])
])
function manage(command,label,rows=[current.value]){
  if(!rows.length||busy.value||rows.some(m=>!m||!m.list.account.manageEnabled||m.list.offline||m.accountId!==rows[0].accountId))return
  if(!confirm('确认在原邮箱执行「'+label+'」？\n'+rows[0].list.account.user+' · '+rows.length+' 封\n'+rows.map(m=>m.title).join('\n')+(command==='trash'?'\n服务商可能定期清空已删除邮件。':'')))return
  run(async()=>{
    let done=0
    for(const m of rows){
      try{
        const patch=await request('manage',{id:m.accountId,key:m.list.key,ids:[m.id],origin:m.origin.id,
          mailbox:m.list.account.user,confirm:true,command})
        const target=m.list.messages.find(row=>row.id===m.id)
        if(patch.archive||patch.move){
          m.list.messages=m.list.messages.filter(row=>row.id!==m.id)
          if(opened.value?.key===m.key)opened.value=null
        }else if(target)Object.assign(target,patch)
        selected.value=selected.value.filter(key=>key!==m.key)
        done++
      }catch(e){throw Error('已确认 '+done+' / '+rows.length+' 封，操作已暂停，请刷新核对。'+e.message)}
    }
    notice.value='原邮箱已更新 · '+done+' 封'
  })
}
const task=computed(()=>work.tasks.find(t=>t.id===opened.value?.origin?.id))
async function mark(patch){
  const {origin,parts}=opened.value
  if(await track({...origin,body:parts[0].body.slice(0,32000)},patch))notice.value='已保存到本地工作台'
}
async function quick(action){
  const origin=opened.value.origin
  const {mailbox,from}=origin
  const sender=address(from)
  const existing=work.rules.find(r=>r.exact&&r.sender===sender&&r.mailbox===mailbox&&!r.subject&&!r.tag&&['关注','静音'].includes(r.action))
  const item={action,mailbox,sender,exact:true}
  if(await update({op:'rule',id:existing?.id,item})){
    notice.value='规则已保存，可在「分类规则」管理'
    if(action==='关注'&&!work.tasks.some(t=>t.id===origin.id))await track(origin,{})
    selected.value=[]
  }
}
async function archive(file){
  const {id,mailbox,title,date}=opened.value.origin
  if(await saveFile({name:file.name,mailbox,title:title.slice(0,200),day:date,source:id},decode(file.data)))notice.value='已保存到附件中心'
}
const messages=computed(()=>lists.value.flatMap(list=>list.messages.map(m=>({
  ...m,...classify(work.rules,{...m,mailbox:list.account.user}),key:JSON.stringify([list.account.id,m.validity||list.validity,m.id]),
  accountId:list.account.id,list
}))).sort((a,b)=>(b.stamp||Date.parse(b.date))-(a.stamp||Date.parse(a.date))))
const labels=computed(()=>[...new Set(messages.value.flatMap(m=>m.tags))])
const classified=computed(()=>messages.value.filter(m=>
    !segment.value?folder.value!=='inbox'||m.priority!=='静音':
    segment.value.startsWith('#')?m.tags.includes(segment.value.slice(1)):m.priority===segment.value
  ))
const groups=computed(()=>{
  const rows=classified.value.filter(m=>!unread.value||m.unread).sort((a,b)=>Number(b.priority==='关注')-Number(a.priority==='关注'))
  return threaded.value?conversations(rows):rows.map(m=>({id:m.key,items:[m]}))
})
const chosen=computed(()=>messages.value.filter(m=>selected.value.includes(m.key)))
const readable=m=>!m.list.offline||m.readable
const displayed=computed(()=>groups.value.flatMap(group=>shown(group)).filter(readable))
const previewIndex=computed(()=>displayed.value.findIndex(m=>m.key===opened.value?.key))
const selectAccount=computed(()=>chosen.value[0]?.accountId||(!props.unified&&props.accounts[0]?.id))
function shown(group){return expanded.value.includes(group.id)?group.items:group.items.slice(0,1)}
function canPick(m){
  return readable(m)&&(selected.value.includes(m.key)||selected.value.length<20&&(!selected.value.length||m.accountId===selectAccount.value))
}
function pick(){
  const keys=new Set(selected.value)
  for(const m of displayed.value){
    if(keys.size===20)break
    if(m.accountId===selectAccount.value)keys.add(m.key)
  }
  selected.value=[...keys]
}
function reset(){
  weekly.value=false
  subject.value=from.value=segment.value=''
  days.value=31
  unread.value=notify.value=false
  load()
}
function step(offset){
  if(previewIndex.value<0||busy.value)return
  const m=displayed.value[previewIndex.value+offset]
  if(m)read([m],true)
}
function arrow(e){
  if(e.target.closest('input,textarea,select,details')||e.altKey||e.ctrlKey||e.metaKey)return
  if(e.key==='ArrowLeft')step(-1)
  if(e.key==='ArrowRight')step(1)
}
const loaded=computed(()=>lists.value[0]||{})
const displayDate=m=>m.date+(m.stamp?' '+new Date(m.stamp).toTimeString().slice(0,5):'')
const seen=new Set(), initialized=new Set()
const paged=ref(false)
let timer,alive=true
async function run(fn){
  if(busy.value)return
  busy.value=true
  error.value=''
  try{await fn()}catch(e){error.value=e.message}
  finally{busy.value=false}
}
function switchFolder(key){
  folder.value=key;segment.value=''
  unread.value=false
  notify.value=false
  load()
}
function load(mode='query'){
  return run(async()=>{
    const more=mode==='more',auto=mode==='auto'
    if(!auto)paged.value=more
    const query={weekly:weekly.value,subject:subject.value,from:from.value,days:days.value,folder:folder.value,offline:mode==='offline'}
    if(!more)applied.value={...query}
    const previous=lists.value
    if(!auto&&!more)lists.value=[]
    if(!auto&&!more){selected.value=[];expanded.value=[];seen.clear();initialized.clear()}
    const results=await Promise.all(props.accounts.map(async account=>{
      const prev=previous.find(l=>l.account.id===account.id)
      if(more&&!prev?.more)return prev
      try{
        const data=await request(more?'more':'list',{...query,id:account.id,key:prev?.key})
        return {...data,account}
      }catch(e){
        const fallback=(more||auto)?prev:null
        return {account,messages:[],...fallback,warning:e.message}
      }
    }))
    if(!alive)return
    lists.value=results.filter(Boolean)
    if(folder.value==='inbox')update()
    last.value=new Date().toLocaleTimeString()
    let count=0
    for(const m of messages.value){
      if(m.list.offline||m.list.warning)continue
      if(!m.list.account.background&&initialized.has(m.accountId)&&!seen.has(m.key)&&m.unread&&m.priority!=='静音')count++
      seen.add(m.key)
    }
    for(const l of lists.value)if(!l.warning&&!l.offline)initialized.add(l.account.id)
    if(auto&&notify.value&&count){
      const native=window.webkit?.messageHandlers?.niu
      if(native)await native.postMessage({op:'newMail',count})
      else if(window.Notification?.permission==='granted')
      new Notification('NiuMail',{body:'收到 '+count+' 封新邮件',tag:'niumail-inbox'})
    }
  })
}
function offlineText(){
  const rows=[...chosen.value]
  if(!rows.length||!confirm('仅在本机保存所选邮件的正文节选，每封最多 32000 字，不含附件。已有正文不会被覆盖。'))return
  run(async()=>{
    const first=rows[0]
    const result=await request('read',{id:first.accountId,key:first.list.key,ids:rows.map(m=>m.id),overview:true,keepText:true})
    notice.value='新增离线正文 '+result.saved+' 封 · 已缓存或未写入 '+(rows.length-result.saved)+' 封'
    error.value=result.warnings.join(' / ')
  })
}
function cache(){
  const enabled=!loaded.value.cache
  if(!confirm(enabled?'在本机 SQLite 中保存邮件列表与打开的提取文本？每 5 分钟后台更新收件箱标题，缓存未加密，仅在个人设备上开启。':'关闭并清除当前账号的邮件缓存？已保存的简报不受影响。'))return
  run(async()=>{
    const id=props.accounts[0].id
    await request('cache',{id,enabled})
    loaded.value.cache=enabled
  }).then(()=>{if(!error.value)load()})
}
function toggle(group){
  const closing=expanded.value.includes(group.id)
  expanded.value=closing?expanded.value.filter(x=>x!==group.id):[...expanded.value,group.id]
  if(closing)selected.value=selected.value.filter(key=>!group.items.slice(1).some(m=>m.key===key))
}
function read(rows,preview=false){
  run(async()=>{
    const switching=!!opened.value
    const first=rows[0]
    if(!first||rows.length>20||rows.some(m=>m.accountId!==first.accountId))throw new Error('请从同一个邮箱选择 1 至 20 封邮件。')
    const result=await request('read',{id:first.accountId,key:first.list.key,preview,ids:rows.map(m=>m.id)})
    if(!result.parts.length)throw new Error(result.warnings.join('；')||'没有可读取的正文')
    if(!alive||switching&&!opened.value)return
    notice.value=''
    if(preview==='digest'){
      batch.value={...result,mailbox:first.list.account.user}
    }else if(preview){
      quote.value=null
      opened.value={...result,key:first.key,origin:first.origin}
      requestAnimationFrame(()=>{if(viewer.value)viewer.value.scrollTop=0})
    }
    else emit('import',result)
  })
}
async function notifications(){
  if(notify.value){notify.value=false;return}
  if(!await allowAlerts()){
    error.value='未获得系统通知权限。'
    return
  }
  await load()
  if(alive&&folder.value==='inbox')notify.value=true
}
const modes=ref(''),pendingRefresh=ref(false)
const ready=computed(()=>(notify.value||folder.value==='inbox'&&props.accounts.some(a=>a.background))&&!selected.value.length&&!opened.value&&!busy.value&&!paged.value&&!batch.value&&!dirty.value)
watch([ready,pendingRefresh],()=>{
  if(ready.value&&pendingRefresh.value){
    pendingRefresh.value=false
    load('auto')
  }
})
watch(notify,(enabled,_,cleanup)=>{
  if(!enabled)return
  const controller=new AbortController()
  let cursors={},retry
  const poll=async()=>{
    try{
      const result=await api('mail/watch',{ids:props.accounts.map(a=>a.id),cursors},controller.signal)
      if(controller.signal.aborted)return
      if(!Object.keys(result.cursors).length){notify.value=false;error.value='邮箱连接已过期';return}
      cursors=result.cursors
      modes.value=result.modes.join('、')
      if(result.changed)pendingRefresh.value=true
      retry=setTimeout(poll,500)
    }catch{if(!controller.signal.aborted){modes.value='定时刷新';retry=setTimeout(poll,30000)}}
  }
  poll()
  cleanup(()=>{controller.abort();clearTimeout(retry);modes.value='';pendingRefresh.value=false})
})
function resume(){if(notify.value||folder.value==='inbox'&&props.accounts.some(a=>a.background))pendingRefresh.value=true}
onMounted(()=>{
  window.addEventListener('niumail-incoming',resume)
  window.addEventListener('online',resume)
  window.addEventListener('niumail-wake',resume)
  load()
  timer=setInterval(()=>{
    if(ready.value)load('auto')
  },300000)
})
onUnmounted(()=>{alive=false;clearInterval(timer);window.removeEventListener('niumail-incoming',resume);window.removeEventListener('online',resume);window.removeEventListener('niumail-wake',resume)})
</script>
<template>
<section class="inbox">
  <div class="tabs">
    <button v-for="[key,label,icon] in folders" :key="key" :disabled="busy" :class="{chosen:folder===key}" @click="switchFolder(key)"><component :is="icon"/>{{label}}</button>
  </div>
  <details v-if="!unified" class="customFolders" :open="folder.startsWith('custom-')">
    <summary>更多文件夹与标签</summary>
    <div class="tools">
      <button :disabled="busy" @click="chooseFolders()">读取文件夹</button>
      <select v-if="custom.length" aria-label="切换文件夹" :disabled="busy" :value="folder" @change="switchFolder($event.target.value)">
        <option v-for="f in custom" :value="f.key">{{f.title}}</option><option v-if="!folder.startsWith('custom-')" :value="folder" disabled>选择文件夹</option>
      </select>
      <template v-if="accounts[0]?.manageEnabled">
        <input v-model="folderName" maxlength="64" placeholder="新文件夹名">
        <button :disabled="busy||!folderName.trim()" @click="chooseFolders(true)">新建文件夹</button>
      </template>
    </div>
  </details>
  <Teleport defer to="#liveSearch">
    <form class="search liveQuery" @submit.prevent="load()" @input="notify=false">
      <Search/><input type="search" aria-label="主题关键词" v-model.trim="subject" @input="weekly=false" placeholder="搜索邮件主题" maxlength="120">
      <button type="button" aria-label="更多筛选" title="更多筛选" :aria-expanded="filters" :class="{active:filters||from||days!==31}" @click="filters=!filters"><SlidersHorizontal/></button>
    </form>
  </Teleport>
  <form v-if="filters" class="advanced" @submit.prevent="load()" @input="notify=false">
    <input aria-label="发件人邮箱" v-model.trim="from" placeholder="发件人邮箱" maxlength="160">
    <select v-model="days" aria-label="时间范围"><option v-for="d in [7,31,90,180,365]" :value="d">近 {{d}} 天</option></select>
    <button :disabled="busy" class="primary"><Search/>查询</button>

  </form>
  <div class="tools quickTools">
    <select v-model="segment" aria-label="分类筛选" @change="selected=[]">
      <option value="">{{folder==='inbox'?'排除静音':'全部分类'}}</option><option>关注</option><option>静音</option>
      <option v-for="tag in labels" :value="'#'+tag">{{tag}}</option>
    </select>
    <button :class="{active:weekly}" title="匹配周报、本周研发信息同步、工作进展等标题" :disabled="busy" @click="weekly=!weekly;subject='';notify=false;load()">只看周报</button>
    <button :class="{active:unread}"  :aria-pressed="unread" @click="unread=!unread;selected=[]">仅未读 {{classified.filter(m=>m.unread).length}}</button>
    <button :class="{active:threaded}" :aria-pressed="threaded" @click="threaded=!threaded;selected=[]">合并会话</button>
    <button v-if="!unified" :disabled="busy" @click="cache">{{loaded.cache?'关闭缓存':'开启缓存'}}</button>
    <button v-if="!unified&&loaded.cache" :disabled="busy" @click="notify=false;load('offline')">看缓存</button>
    <button v-if="folder==='inbox'" :disabled="busy" @click="notifications">{{notify?'停止提醒':'新邮件提醒'}}</button>
  </div>
  <div class="queryState" v-if="dirty||subject||from||days!==31||segment||unread">
    <span>{{[subject&&'主题含「'+subject+'」',from,days!==31&&'近 '+days+' 天',segment,unread&&'仅未读'].filter(Boolean).join(' · ')}}</span>
    <button v-if="dirty" :disabled="busy" class="active" @click="load()">应用查询</button>
    <button :disabled="busy" @click="reset">清除筛选</button>
  </div>
  <p class="muted" v-if="notify">{{modes||'连接中'}} · 每 5 分钟补充刷新。勾选邮件、翻页或预览时暂停。{{pendingRefresh?'有更新待加载。':''}}</p>
  <template v-for="l in lists">
    <p v-if="l.warning||l.offline" class="risk">{{l.account.user}} · {{l.warning}} {{l.offline?'显示本机缓存，可能与服务器不一致。':''}}
      <button v-if="l.warning" class="reconnect" :disabled="busy" @click="emit('reconnect',l.account.id)">重新登录</button>
    </p>
  </template>
  <p v-if="notice&&!opened" role="status">{{notice}}</p>
  <div class="tools selection" :class="{picking:chosen.length}">
    <span class="muted" role="status" v-if="!chosen.length">{{busy?'正在读取…':groups.reduce((n,g)=>n+g.items.length,0)+' 封 · '+groups.length+(threaded?' 个会话':' 条结果')+' · '+last}}</span>
    <span v-else class="muted">{{chosen[0].list.account.user}}　已选 {{chosen.length}} / 20 封</span>
    <button v-if="selectAccount&&displayed.length" :disabled="busy||chosen.length>=20" @click="pick">{{unified?'选取同账号':'选取当前列表'}}（最多 20 封）</button>
    <span class="muted" v-else-if="unified&&displayed.length">勾选后可批量提炼同一账号的邮件</span>
    <button v-if="chosen.length&&chosen.every(m=>m.list.cache&&!m.list.offline)" :disabled="busy" @click="offlineText">保存离线正文</button>
    <span v-if="loaded.offline" class="muted">离线可读 {{messages.filter(m=>m.readable).length}} / {{messages.length}}</span>
    <template v-if="chosen.length&&chosen.every(m=>m.list.account.manageEnabled&&!m.list.offline)">
      <select v-if="folder==='inbox'&&custom.length" aria-label="目标文件夹" :disabled="busy" v-model="moveTo"><option value="">选择目标</option><option v-for="f in custom" :value="f.key">{{f.title}}</option></select>
      <button v-if="folder==='inbox'&&moveTo" :disabled="busy" @click="manage(moveTo,'移至 '+custom.find(f=>f.key===moveTo).title,chosen)">移动所选</button>
      <button v-for="[cmd,label] in [['read','标为已读'],['unread','标为未读'],['star','添加星标'],['unstar','取消星标'],...destinations]" :disabled="busy" @click="manage(cmd,label,chosen)">{{label}}</button>
    </template>
    <button v-if="chosen.length" :disabled="busy" @click="selected=[]">取消选择</button>
    <button v-if="chosen.length" :disabled="busy" @click="read(chosen,'digest')">合并速览</button>
    <button v-if="chosen.length" class="primary" :disabled="busy" @click="read(chosen)">提炼所选周报 {{chosen.length}}</button>
  </div>
  <p v-if="error" role="alert" class="risk">{{error}}</p>
  <div :class="{panes:pane}">
  <div>
  <WindowList class="threadList" :items="groups" v-slot="{item:g}">
  <div class="thread">
    <div class="row" v-for="m in shown(g)" :class="{picked:selected.includes(m.key)||opened?.key===m.key}" :key="m.key">
      <input type="checkbox" v-model="selected" :value="m.key" :disabled="busy||!canPick(m)" :aria-label="'选择 '+m.title">
      <button class="info" :disabled="busy||!readable(m)" @click="read([m],true)">
        <div class="body">
          <div class="subject" :class="{newmail:m.unread}"><i v-if="m.unread" aria-label="未读"></i><span v-if="m.starred" aria-label="原邮箱星标">★ </span>{{m.title}} <span class="label">{{[m.priority,...m.tags].filter(Boolean).join(' · ')}}</span></div>
          <div class="muted">{{folder==='sent'&&m.to?'发给 '+m.to:m.from}} · {{displayDate(m)}}</div>
          <div v-if="unified||m.list.offline" class="muted"><i class="accountDot" :style="{background:m.list.account.color||'var(--brand)'}"></i>{{m.list.account.alias||m.list.account.user}}{{m.list.offline?(m.readable?' · 已缓存文本':' · 仅标题'):''}}</div>
        </div>
      </button>
      <button v-if="m===g.items[0]&&g.items.length>1" class="source" :disabled="busy" @click="read(g.items.filter(readable).slice(0,20),'digest')" title="汇总当前会话最近 20 封可读取邮件">会话速览</button>
      <button v-if="m===g.items[0]&&g.items.length>1" class="source" @click="toggle(g)" :aria-expanded="expanded.includes(g.id)">{{expanded.includes(g.id)?'收起':g.items.length+' 封'}}<ChevronDown/></button>
    </div>
  </div>
  </WindowList>
  <button class="more" v-if="lists.some(l=>l.more)" @click="load('more')" :disabled="busy">加载更早的邮件</button>
  <p class="empty" v-if="!busy&&!groups.length&&!lists.some(l=>l.warning)"><Inbox/>当前范围暂无匹配邮件</p>
  </div>
  <div class="blank" v-if="pane&&!opened">选择左侧邮件查看正文</div>
  <component :is="pane?'section':'dialog'" class="reader" v-if="opened" :ref="el=>{viewer=el;if(el?.showModal&&!el.open)el.showModal()}" @close="opened=null" @keydown="arrow">
    <button class="close" @click="opened=null">关闭</button>
    <div class="paging" v-if="previewIndex>=0">
      <button aria-label="上一封" :disabled="busy||previewIndex===0" @click="step(-1)"><ChevronLeft/></button>
      {{previewIndex+1}} / {{displayed.length}}
      <button aria-label="下一封" :disabled="busy||previewIndex===displayed.length-1" @click="step(1)"><ChevronRight/></button>
    </div>
    <p v-if="busy" role="status">正在读取…</p><p class="risk" role="alert" v-if="error">{{error}}</p>
    <h2 :class="{subjectQuote:quote?.subject}">{{opened.parts[0].title}}</h2>
    <p class="muted">{{opened.parts[0].from||opened.origin?.from}} · {{opened.parts[0].date}}</p>
    <FollowEntry v-if="opened.origin" :attachments="opened.parts.length>1" :key="opened.origin.id" :mail="{...opened.parts[0],...opened.origin}"/>
    <MailNotes :mail="opened.parts[0]" @quote="locate"/>
    <MailFormat :key="opened.key" :html="opened.parts[0].html"/>
    <pre :data-evidence="opened.origin?.id" v-if="opened.parts[0].body">{{quoted[0]}}<mark v-if="quoted[1]">{{quoted[1]}}</mark>{{quoted[2]}}</pre>
    <div class="risk" v-for="w in opened.warnings">{{w}}</div>
    <div v-if="current?.list.account.manageEnabled&&!current.list.offline&&opened.origin" class="tools">
      <span class="muted">原邮箱</span>
      <button :disabled="busy" @click="manage(current.unread?'read':'unread',current.unread?'标为已读':'标为未读')">{{current.unread?'标为已读':'标为未读'}}</button>
      <button :disabled="busy" @click="manage(current.starred?'unstar':'star',current.starred?'取消星标':'添加星标')">{{current.starred?'取消星标':'添加星标'}}</button>
      <button v-for="[cmd,label] in destinations" :disabled="busy" @click="manage(cmd,label)">{{label}}</button>
    </div>
    <template v-if="opened.origin">
      <div class="tools">
        <button v-for="state in ['待处理','等回复','已完成']" :class="{active:task?.state===state}" @click="mark({state})">{{state}}</button>
        <button @click="mark({star:!task?.star})">{{task?.star?'取消收藏':'收藏'}}</button>
        <button @click="quick('关注')">关注发件人</button><button @click="quick('静音')">静音发件人</button>
      </div>
      <div class="tools">
        <button @click="compose({...opened.origin,body:opened.parts[0].body,response:opened.parts[0]?.response,recipients:opened.parts[0]?.recipients})">回复</button><button v-if="opened.parts[0]?.recipients?.length" @click="compose({...opened.origin,body:opened.parts[0].body,response:opened.parts[0]?.response,recipients:opened.parts[0]?.recipients},false,true)">全部回复</button>
        <button @click="compose({...opened.origin,body:opened.parts[0].body},true)">转发</button>
      </div>
      <Snooze :now="Date.now()" :until="task?.later" @set="t=>mark({later:t,state:task?.state==='等回复'?'等回复':'待处理'})"/>
      <p class="muted">标记会将邮件信息和前 32000 字保存到本机，未加密。等回复仅追踪之后的来信。</p>
      <p v-if="task?.state==='等回复'&&!task.messageId&&!task.thread" class="risk">缺少会话标识，需手动更新。</p>
      <button v-for="file in opened.files" class="source" @click="archive(file)">归档附件 · {{file.name}}</button>
      <p role="status">{{notice}}</p><p class="risk">{{work.error}}</p>
    </template>
    <ExtraReader :key="opened.key" :files="opened.files"/>
    <template v-for="part in opened.parts.slice(1)"><strong>{{part.sourceName}}</strong><pre :data-evidence="opened.origin?.id" :data-attachment="part.sourceName">{{part.body}}</pre></template>
    <Assistant :key="opened.key" :mailbox="opened.origin?.mailbox" :body="currentText(opened.parts[0].body)"/>
    <button :disabled="busy" v-if="opened.parts.some(p=>p.body)" class="primary" @click="emit('import',opened);opened=null">提炼为周报</button>
  </component>
  <MailDigest v-if="batch" v-bind="batch" @close="batch=null"/>
  </div>
</section>
</template>
<style scoped>
.customFolders{margin:8px 0;font-size:13px;color:var(--gray)}.customFolders summary{cursor:pointer}.customFolders select{max-width:220px}
.reconnect{display:inline-flex;font-size:13px;padding:3px 8px;color:var(--accent)}
.accountDot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px}
.panes{display:grid;grid-template-columns:minmax(0,42%) minmax(0,58%);min-height:420px}
.panes .reader,.blank{position:relative;border-left:1px solid var(--line);padding:20px;overflow:auto;max-height:76vh}
.blank{text-align:center;color:var(--gray);padding-top:80px}
.panes .reader h2{font-size:19px}
.panes .threadList{overflow-y:auto;max-height:76vh;padding-right:12px}
.panes .body{display:block}.panes .row .muted{text-align:left}
.panes .row{gap:6px}

.label{font-size:12px;color:var(--accent)}.inbox{margin:20px 0;overflow-wrap:anywhere}
.advanced,.tools{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:16px 0}
.advanced input{flex:1 1 140px;background:white}
.advanced{padding:12px;background:var(--surface);border-radius:12px}
.liveQuery{width:100%;padding:4px 6px 4px 12px}
.liveQuery input{width:0;flex:1;background:none;border:0;padding:5px 0}
.liveQuery button{padding:7px}
.queryState{display:flex;align-items:center;gap:8px;font-size:13px;color:var(--gray);margin:-8px 0 6px}
.queryState button{flex:none;color:var(--accent)}
@media(max-width:620px){.liveQuery{gap:5px;padding:4px 3px 4px 7px}.liveQuery>svg{display:none}.liveQuery button{padding:5px}.liveQuery input{font-size:13px}}
form select{background:white}
.selection{min-height:32px;margin:0;padding:6px 0;border-bottom:1px solid var(--line)}
.selection .muted:first-child{margin-right:auto}
.selection button:not(.primary){color:var(--accent)}
.picking{position:sticky;top:var(--bar);z-index:1;background:var(--tint);padding:8px;border-radius:8px;overflow-wrap:anywhere}
.picking .primary{margin:0}
.picked{background:var(--surface)}
.row input{width:15px;height:15px;flex:none}
.row .source{flex:none}
@media(max-width:620px){.picking{top:60px}.tools button{white-space:nowrap}.row{gap:6px}}
.tools button{font-size:13px;padding:6px 10px}
.row{align-items:center;gap:12px}
.row .info{padding:12px 4px}
.row .muted{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
@media(min-width:900px){.body{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,32%);align-items:center}.body .subject{grid-column:1}.body .muted:nth-child(2){grid-column:1}.body .muted:nth-child(3){grid-column:2;grid-row:1/3;text-align:right}}
.row input{accent-color:var(--brand)}
.subject.newmail{font-weight:650}
.newmail i{display:inline-block;background:var(--brand);width:8px;height:8px;border-radius:50%;margin-right:8px}
.more{margin:20px auto;color:var(--accent)}
@media(max-width:600px){
  .advanced input{flex-basis:100%}
  .tabs{gap:14px}.tabs svg{display:none}
  .tools{gap:3px}.tools.quickTools{margin:10px 0}
  .quickTools button{font-size:12px;padding:7px 5px}
  .quickTools select{font-size:12px;padding:7px 4px;max-width:100px}
  .selection:not(.picking) span+span{display:none}
  .queryState{margin:0;font-size:12px}
  .queryState button{padding:5px 7px}
  .inbox{margin:10px 0}
}
</style>
