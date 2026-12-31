<script setup>
import {computed,ref,watch} from 'vue'
import {ArrowUpRight,ChevronDown,ChevronRight,NotebookPen,SlidersHorizontal} from 'lucide-vue-next'
import {groupItems,useDesk} from './useDesk'
import {lanes,trimText} from './executive'
import {outcomes} from './briefing'
const d=useDesk()
const {account,scoped,accounts,sentBatches}=d
const collapsed=ref(localStorage.getItem('nm-desk-collapse')==='1')
const lane=ref('priority'),limit=ref(3),box=ref('')
watch(collapsed,v=>localStorage.setItem('nm-desk-collapse',v?'1':'0'))
watch([account,lane,box],()=>{limit.value=3})
watch(account,()=>{lane.value='priority';box.value=''})
const sourceList=computed(()=>{
  const options=new Map()
  for(const a of accounts.value)if(!account.value||account.value===a.user)options.set(a.box,a.alias||a.user)
  for(const t of scoped.value)if(!options.has(t.box))options.set(t.box,t.mailbox)
  return [...options]
})
watch(sourceList,list=>{if(!list.some(([id])=>id===box.value))box.value=''})
const rows=computed(()=>scoped.value.filter(t=>!box.value||t.box===box.value))
const groups=computed(()=>groupItems(rows.value))
const active=computed(()=>groups.value.filter(g=>!g[0].closed))
const totals=computed(()=>Object.fromEntries(Object.keys(lanes).map(role=>[role,active.value.filter(g=>g[0].role===role||role==='change'&&g[0].role==='unknown').length])))
const evening=computed(()=>active.value.filter(g=>g.some(t=>t.endOfDay)))
const changed=computed(()=>active.value.filter(g=>g.some(t=>t.changed)))
const filtered=computed(()=>{
  if(lane.value==='priority')return active.value.filter(g=>g[0].role!=='info'&&(!g[0].preview||['decision','wait','reply','mine'].includes(g[0].role)||g[0].role==='unknown'&&g[0].origin.start>=0))
  if(lane.value==='new')return changed.value
  if(lane.value==='evening')return evening.value
  if(lane.value==='closed')return groups.value.filter(g=>g[0].closed)
  return active.value.filter(g=>g[0].role===lane.value||lane.value==='change'&&g[0].role==='unknown')
})
const other=computed(()=>groups.value.length-active.value.length)
const sentCount=computed(()=>sentBatches.value.filter(b=>!b.error&&(!box.value||box.value===b.box)&&(!account.value||b.mailbox===account.value)).length)
const sameAddress=computed(()=>new Set(sourceList.value.map(([,n])=>n)).size!==sourceList.value.length)
const hasData=computed(()=>scoped.value.length||accounts.value.length)
const label=t=>t.reviewConflict?'需复查':t.reviewDue?'到复查日':({wait:'等结果',decision:'请决定',reply:'请回应',info:'知悉',mine:'我答应的',change:'有变化',unknown:'归属待确认'})[t.role]
function summary(group){
  const t=group[0],latest=group.find(i=>i.changed)||t
  if(group.length>1&&group.some(v=>!v.preview)){
    const waiting=group.filter(v=>v.missing)
    const answers=group.filter(v=>['reported','review'].includes(v.state)).length
    const short=waiting.slice(0,3).map(i=>trimText(i.label,20)).join('、')+(waiting.length>3?' 等':'')
    const note=group.find(i=>i.reviewConflict)?.change|| (short?'还缺 '+short:latest.last?.source.quote||latest.change)
    return [answers?answers+' 项有答复':'',waiting.length?waiting.length+' 项待补':'',note].filter(Boolean).join(' · ')
  }
  if(group.length>1&&t.role==='info')return group.map(i=>i.origin.date+' '+i.reason).join('、')
  if(group.length>1)return group.map(i=>i.label).join('、')
  if(t.role==='wait'&&t.missing&&!t.reviewConflict&&(t.decisionLog||t.need))return [t.opinion,t.contact,t.need||t.expected].filter(Boolean).join(' · ')
  if(t.preview&&t.kind==='scope')return [t.request&&'要求 '+t.request+' 交付',t.plan&&'内部计划 '+t.plan,t.owner&&'等'+t.owner+'确认'].filter(Boolean).join(' · ')||t.expected
  if(t.preview)return t.role==='unknown'?t.reason+' · '+t.expected:t.role==='change'||t.role==='info'?t.reason:t.expected
  return [outcomes[t.state],t.question||t.last?.source.quote||t.change].filter(Boolean).join(' · ')
}
function topic(t){
  if(t.kind==='scope'){
    const company=t.topic!==t.origin.title?t.topic+' · ':''
    if(t.reviewConflict)return company+'原判断需复查，请核对最新说法'
    if(t.decisionLog&&t.missing&&t.role==='wait')return company+'已记下内部方向，等待反馈'
    if(t.role==='decision'&&t.scope==='in')return company+'首期范围与排期可能冲突，先谈分期还是重新排期？'
    if(t.scope==='out')return company+'范围已有反馈，仍要核对交付条件'
    return company+t.expected.replace(/^请确认/,'').replace(/[，,].*$/,'')+'？'
  }
  return t.preview&&t.role==='change'?t.label:t.topic
}
function when(t){
  if(t.role==='decision'&&t.decision)return '批复 '+t.decision
  if(t.review)return '复查 '+t.review
  if(t.dueDay)return t.dueDay
  return t.due||t.owner||t.origin.date
}
function show(group){
  const t=group.find(i=>i.changed)||group[0]
  d.detail(t,group)
}
</script>
<template>
<section v-if="hasData" class="executive" aria-label="领导速览">
  <div class="deskTop">
    <button class="deskFold" :aria-expanded="!collapsed" @click="collapsed=!collapsed"><component :is="collapsed?ChevronRight:ChevronDown"/>领导速览</button>
    <span v-if="collapsed" class="deskMuted">{{totals.decision}} 项请示 · {{changed.length}} 组新变化</span>
    <div class="deskFunctions">
      <button @click="d.panel('agenda',{box})"><NotebookPen/>会前提纲</button>
      <button @click="d.panel('settings',{box})" aria-label="速览设置与覆盖范围" title="速览设置与覆盖范围"><SlidersHorizontal/></button>
    </div>
  </div>
  <template v-if="!collapsed">
    <div class="lanes" aria-label="按本人角色查看">
      <button :aria-pressed="lane==='priority'" @click="lane='priority'">优先看</button>
      <button v-for="(name,k) in lanes" :key="k" :aria-pressed="lane===k" @click="lane=k">{{name}} <span>{{totals[k]}}</span></button>
      <button v-if="changed.length||lane==='new'" :aria-pressed="lane==='new'" @click="lane='new'">新变化 {{changed.length}}</button>
      <button v-if="evening.length||lane==='evening'" :aria-pressed="lane==='evening'" @click="lane='evening'">下班前核对 {{evening.length}}</button>
      <button v-if="other||lane==='closed'" :aria-pressed="lane==='closed'" @click="lane='closed'">已结束 {{other}}</button>
    </div>
    <p v-if="lane==='evening'" class="none">本人待回应、未明确时限的承诺和截至明天需复查的事项。</p>
    <div v-if="!totals.decision&&lane==='priority'" class="noAsk">已查材料中未见明确给本人的请示。<span v-if="!filtered.length">可从邮件原文选一句开始跟进。</span></div>
    <button class="matterLine" v-for="group in filtered.slice(0,limit)" :key="group[0].id" @click="show(group)">
      <span class="role" :class="{important:group[0].urgent}">{{label(group[0])}}</span>
      <span class="affair">
        <strong><i v-if="group.some(t=>t.changed)" title="有新变化"></i>{{topic(group[0])}}<span v-if="group.length>1"> · {{group.length}} 项</span></strong>
        <span>{{trimText(summary(group),150)}}</span>
      </span>
      <span class="deskMeta">
        <span>{{group.length===1?when(group[0]):group[0].origin.date}}</span>
        <small>{{group[0].mailbox}}</small>
      </span>
      <ArrowUpRight/>
    </button>
    <p class="none" v-if="!filtered.length&&lane!=='priority'">当前范围没有{{lanes[lane]||'符合条件的'}}事项。</p>
    <div class="deskFoot">
      <button v-if="filtered.length>limit" @click="limit+=8">再看 {{Math.min(8,filtered.length-limit)}} 组</button>
      <button v-else-if="limit>3&&filtered.length>3" @click="limit=3">收起列表</button>
      <select v-if="sourceList.length>1" v-model="box" aria-label="速览邮箱"><option value="">当前全部来源</option><option v-for="[id,name] in sourceList" :key="id" :value="id">{{name}}{{sameAddress?' · '+id.slice(0,6):''}}</option></select>
      <button class="scopeNote" @click="d.panel('settings',{box})">{{sentCount?'含 '+sentCount+' 个邮箱的已发送':'未覆盖已发送'}} · 查看依据范围 <ChevronRight/></button>
    </div>
  </template>
</section>
</template>
<style scoped>
.executive{padding:8px 16px 6px;border:1px solid var(--line);border-radius:14px;margin-bottom:14px;min-width:0}
.deskTop,.deskFunctions,.lanes,.deskFoot{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.deskFunctions{margin-left:auto;gap:3px;color:var(--accent)}
button{font-size:13px;gap:5px;padding:6px 8px}
button svg{width:16px;height:16px}
.deskFold{font-size:16px;font-weight:630;padding-left:0}
.deskMuted,.deskFoot,.none,.noAsk{color:var(--gray);font-size:13px}
.lanes{gap:3px;padding:6px 0 8px}
.lanes button{color:var(--gray);font-weight:500;padding:5px 9px}
.lanes button[aria-pressed=true]{background:var(--tint);color:var(--accent);font-weight:600}
.lanes span{font-variant-numeric:tabular-nums}
.noAsk,.none{margin:3px 0 8px}
.matterLine{border-radius:0;border-top:1px solid var(--line);width:100%;display:grid;grid-template-columns:6em minmax(0,1fr) minmax(85px,19%) 18px;gap:12px;text-align:left;padding:10px 0}
.role{color:var(--accent);font-weight:570;text-align:center;border-radius:6px;padding:3px;background:var(--surface)}
.important{color:#b74350;background:#eb718119}
:global(.dark .executive .important){color:#ffadb5}
.affair,.deskMeta{display:grid;gap:2px;min-width:0;color:var(--gray)}
.affair strong,.affair>span,.deskMeta>*{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.affair strong{font-size:14px;color:var(--ink);font-weight:600}
.affair i{width:6px;height:6px;display:inline-block;border-radius:50%;margin-right:6px;vertical-align:middle;background:var(--brand)}
.deskMeta{text-align:right;font-variant-numeric:tabular-nums}.deskMeta small{font-size:12px}
.matterLine svg{color:var(--gray)}
.scopeNote{margin-left:auto;font-size:12px}.deskFoot select{max-width:45%;font-size:12px}
@media(max-width:820px){.executive{padding:6px 10px}.matterLine{grid-template-columns:5em minmax(0,1fr) 16px;gap:6px}.deskMeta{display:none}.lanes{flex-wrap:nowrap;overflow:auto}.lanes button{flex:none}.deskFold{font-size:15px}.role{font-size:12px}.deskFoot select{max-width:100%}}
</style>
