<script setup>
import {computed,nextTick,ref,onMounted} from 'vue'
import {ArrowUpRight,FileText,Link2Off,Undo2} from 'lucide-vue-next'
import {useDesk} from './useDesk'
import {roles} from './executive'
import {activeEvents,datesOf,guidance,evidenceNames,eventNames,outcomes,outwardDraft,sameBox} from './briefing'
import {composer} from './workspace'
import MatterFields from './MatterFields.vue'
const d=useDesk()
const {selected:t,siblings,working,views,agendaReturn}=d
const advice=computed(()=>guidance(t.value))
const events=computed(()=>activeEvents(t.value))
const peers=computed(()=>siblings.value.filter(r=>!r.preview&&!r.closed))
const missing=computed(()=>peers.value.filter(r=>r.missing&&r.role==='wait'&&!r.reviewConflict))
const previews=computed(()=>siblings.value.filter(r=>r.preview&&['reply','decision','wait','mine'].includes(r.role)))
const also=computed(()=>views.value.filter(i=>sameBox(i,t.value)&&i.group!==t.value.group))
const mode=ref(''),form=ref({}),where=ref(),version=ref()
const decision=computed(()=>events.value.filter(e=>e.action==='decide').at(-1))
const older=e=>e.action==='decide'&&decision.value?.id!==e.id
const source=computed(()=>d.sourceOf(t.value.origin))
const suggestion=computed(()=>d.tip(source.value,t.value))
const sourceGap=computed(()=>!source.value?.body||t.value.origin.incomplete||t.value.origin.attachment&&!source.value.review)
const title={edit:'修改跟进',decide:'记录本人意见',need:'请团队补证',note:'补记线下反馈',verify:'核实结果并结案',cancel:'确认取消',join:'合并议题',outside:'核对对外口径',split:'单独跟进'}
const undoable=e=>!['observed','undo','sent','partial'].includes(e.action)&&!t.value.events.some(x=>x.action==='undo'&&x.target===e.id)
function mail(s){
  d.original(s)
}
function begin(action,note=''){
  mode.value=action;version.value=t.value.revision
  d.message.value=''
  const {owner,label,expected,topic,due,dueDay,review,role,request,plan,decision:deadline}=t.value
  form.value=action==='edit'?{owner,label,expected,topic,due,dueDay,review,role,request,plan,decision:deadline}:
    {who:action==='note'?'':'我',note,when:d.today.value,basis:'',with:'',topic,ok:false}
  if(['decide','need'].includes(action))Object.assign(form.value,{owner,expected,review})
  if(action==='decide'&&t.value.kind==='scope'&&t.value.scope==='in'&&note){
    form.value.expected=note===advice.value.first?'客户对分期方案和各阶段验收条件的书面反馈':'完整范围下的新排期与客户确认记录'
  }
  nextTick(()=>where.value?.scrollIntoView({block:'nearest'}))
}
onMounted(()=>{
  const choice=d.popup.value?.direction
  if(choice&&[advice.value.first,advice.value.other].includes(choice)){
    d.popup.value.direction=''
    begin('decide',choice)
  }
})
async function submit(){
  const action=mode.value
  if(action==='outside'){if(form.value.ok)await d.draft([t.value],'outside');return}
  if(t.value.revision!==version.value){
    d.message.value='编辑时有新内容，请核对最新记录后重新编辑。';return
  }
  if(await d.action(t.value,action,form.value))mode.value=''
}
function expand(e){
  return ['observed','link'].includes(e.action)&&events.value.some(x=>x.id===e.id)
}
function role(r){return d.action(t.value,'edit',{role:r})}
function reopen(){return d.action(t.value,'reopen')}
async function remove(){
  if(confirm('移除本地跟进项、关联摘录及历史记录？原邮件和其他跟进项不变。')&&await d.action(t.value,'remove'))d.close()
}
function openDraft(){const saved=t.value.draft;d.close();composer.data={...saved}}
function draftGroup(){
  if(missing.value.length>1&&!confirm('将以下 '+missing.value.length+' 项写入同一份内部草稿，请确认适合发给同一组收件人。\n'+missing.value.map(v=>'· '+v.label).join('\n')))return
  d.draft(missing.value,'follow')
}
const menu=computed(()=>siblings.value.map(i=>({t:i,flag:i.preview?roles[i.role]:outcomes[i.state]})))
</script>
<template>
<div class="eyebrow">{{t.mailbox}} · {{t.origin.date}} · {{t.origin.from}}</div>
<h2>{{t.topic}}</h2>
<div class="bar">
  <span class="mark">{{roles[t.role]}}</span>
  <span v-if="t.preview" class="deskHint">{{t.reason}} · 尚未保存</span>
  <template v-else><span>{{t.owner||'负责人待确认'}}</span><span v-if="t.review" class="deskHint">复查 {{t.review}}</span></template>
  <button class="accent quiet" @click="mail(t.origin)"><FileText/>查看原信</button>
  <button v-if="agendaReturn" class="accent quiet" @click="d.panel('agenda',agendaReturn)">返回本次提纲</button>
  <button v-else-if="!t.preview" class="accent quiet" @click="d.panel('agenda',{box:t.box,ids:peers.map(i=>i.id)})">会前提纲</button>
</div>
<div v-if="menu.length>1" class="others">
  <button v-for="({t:i,flag}) in menu" :key="i.id" :aria-pressed="i.id===t.id" @click="d.detail(i,siblings)">
    <strong>{{i.label}}</strong><small>{{[i.owner,i.due,flag].filter(Boolean).join(' · ')}}</small>
  </button>
</div>
<div class="pane">
  <strong>{{t.label}}</strong>
  <p v-if="!t.preview" class="news">{{t.change}}</p>
  <p v-if="t.question&&t.question!==advice.ask"><b>来信请示</b>　{{t.question}}</p>
  <p><b>建议</b>　{{advice.lead}}</p>
  <p v-if="t.role!=='info'&&advice.ask&&(t.preview||advice.ask!==t.expected)">{{advice.ask}}</p>
  <p class="risk" v-if="advice.risk">{{advice.risk}}</p>
  <div v-if="datesOf(t).length||t.due" class="bar"><span class="deskHint" v-if="t.due">原定 {{t.due}} {{t.dueDay}}</span><span v-for="a in datesOf(t)" class="deskHint">{{a}}</span></div>
  <div v-if="advice.first" class="options">
    <button @click="t.preview?d.prepare(source,[t],false,advice.first):begin('decide',advice.first)"><b>建议方向</b>{{advice.first}}<small>代价 · {{advice.cost}}</small></button>
    <button @click="t.preview?d.prepare(source,[t],false,advice.other):begin('decide',advice.other)"><b>备选</b>{{advice.other}}<small>代价 · {{advice.trade}}</small></button>
  </div>
  <small v-if="advice.first">只供本人选择，记录意见后仍需确认执行条件。</small>
</div>
<div v-if="!t.preview" class="three">
  <div><small>沟通</small><strong>{{t.contact}}</strong></div>
  <div><small>工作结果</small><strong>{{outcomes[t.state]}}</strong></div>
  <div><small>本人意见</small><strong>{{t.opinion}}</strong></div>
</div>
<template v-if="decision">
  <h3>上次意见 · {{decision.when}} · {{decision.who}}</h3>
  <blockquote>{{decision.note}}<br v-if="decision.basis">{{decision.basis}}</blockquote>
</template>
<p v-if="t.need" class="risk">待补材料　{{t.need}}</p>
<p v-if="!t.preview"><b>核验依据</b>　{{t.expected}}</p>
<template v-if="t.last">
  <div class="pair"><b>新证据 · {{evidenceNames[t.last.type]}}</b><button class="accent" @click="mail(t.last.source)">{{t.last.source.date}} · 原信<ArrowUpRight/></button></div>
  <blockquote>{{t.last.source.quote}}</blockquote>
</template>
<div v-if="t.preview" class="bar">
  <button v-if="t.role==='reply'&&!t.box.startsWith('local:')" @click="d.draft([t],'reply')">保存跟进并拟回应</button>
  <button v-if="source&&t.origin.start>=0" class="primary" @click="d.prepare(source,previews.length>1?previews:[t])">{{previews.length>1?'跟进这 '+previews.length+' 项':'跟进这项'}}</button>
  <button class="accent" v-else @click="mail(t.origin)">先核对原信</button>
</div>
<template v-else>
  <p class="deskHint" v-if="suggestion">{{suggestion.reason}} <button class="quiet accent" @click="role(suggestion.role)">采用「{{roles[suggestion.role]}}」</button></p>
  <div v-if="!mode" class="bar">
    <button v-if="t.draft" class="accent" @click="openDraft">打开关联草稿</button>
    <template v-if="!t.closed">
      <button v-if="!t.draft&&t.role==='reply'" class="accent" @click="d.draft([t],'reply')">拟简短回应</button>
      <button v-if="missing.length&&!t.draft" class="accent" @click="draftGroup">只追问未答的 {{missing.length}} 项</button>
      <button v-if="!t.draft&&!t.missing&&t.role!=='info'" @click="d.draft([t],'ask')">追问这一项</button>
      <button @click="begin('note')">补线下反馈</button>
      <button @click="begin('need')">交回补证</button>
      <button @click="begin('decide')" :class="{primary:t.role==='decision'||t.reviewConflict}">记录意见</button>
      <button v-if="!t.reviewConflict" @click="begin('verify')" :class="{primary:t.role!=='decision'&&['review','reported'].includes(t.state)}">核实结案</button>
      <button v-else @click="reopen">重新跟进</button>
    </template>
    <button v-else @click="reopen" class="primary">重新跟进</button>
  </div>
  <div class="bar" v-if="!mode&&!t.closed">
    <button v-if="decision&&!t.reviewConflict" @click="d.draft([t],'direction')">按意见拟内部稿</button>
    <button v-if="outwardDraft(t)" @click="begin('outside')">另拟对外稿</button>
    <button @click="begin('edit')">编辑与改复查日</button>
    <button v-if="t.role!=='reply'" @click="role('reply')">我来回</button>
    <button v-if="t.role!=='wait'" @click="role('wait')">跟进团队</button>
    <button v-if="t.role!=='info'" @click="role('info')">仅知悉</button>
  </div>
  <form v-if="mode" ref="where" class="pane" @submit.prevent="submit">
    <h3>{{title[mode]}}</h3>
    <MatterFields v-if="mode==='edit'" :form="form"/>
    <template v-else-if="mode==='outside'">
      <blockquote>{{outwardDraft(t)}}</blockquote>
      <p>只采用明确的功能描述，不引用客户名称、实测数字、内部路径、时间或附件。请核对适用范围。</p>
      <label class="inlineCheck"><input type="checkbox" v-model="form.ok" required>我已核对允许披露的内容，另选收件人</label>
    </template>
    <label v-else-if="mode==='join'">并入同邮箱的议题<select v-model="form.with" required><option value="">请选择</option><option v-for="i in also" :key="i.id" :value="i.id">{{i.topic}} · {{i.label}}</option></select><small>只合并展示，保留每项状态、证据和历史。</small></label>
    <label v-else-if="mode==='split'">单独议题名称<input v-model.trim="form.topic" maxlength="200" required></label>
    <template v-else>
      <div class="fields">
        <label>日期<input type="date" v-model="form.when" required></label>
        <label>谁确认的<input v-model.trim="form.who" required maxlength="100" placeholder="确认人"></label>
        <label class="wide">{{mode==='verify'?'已确认的结果及核实依据':mode==='need'?'需要补充什么':mode==='decide'?'本人确认的方向':'结论和依据'}}<textarea v-model.trim="form.note" maxlength="1000" rows="3" required/></label>
        <template v-if="mode==='decide'||mode==='need'">
          <label v-if="mode==='decide'" class="wide">决定依据<input v-model.trim="form.basis" maxlength="500" placeholder="会议、邮件或其他来源" required></label>
          <label>落实人<input v-model.trim="form.owner" maxlength="100" placeholder="待确认"></label>
          <label>复查日<input type="date" v-model="form.review"></label>
          <label class="wide">下一步要等的结果<input v-model.trim="form.expected" required maxlength="640"></label>
        </template>
      </div>
      <small v-if="mode==='verify'">仅核实这一个结果。即使收到来信，也需本人确认才会结案。</small>
      <small v-else>只在本机记录，不向团队或客户发信。</small>
    </template>
    <div class="bar"><button type="button" @click="mode=''">返回</button><button class="primary" :disabled="working">{{mode==='outside'?'创建对外草稿':mode==='verify'?'确认核实并结案':'确认记录'}}</button></div>
  </form>
  <div class="pane" v-for="e in t.pending" :key="e.id">
    <strong>待确认关联 · {{e.reason}}</strong><blockquote>{{e.source.quote}}</blockquote>
    <div class="bar"><button @click="mail(e.source)">核对原文</button><button @click="d.action(t,'accept',{target:e.id,type:'answer'})">作为待核答复</button><button @click="d.action(t,'accept',{target:e.id,type:'progress'})">仅记进展</button><button @click="d.action(t,'unlink',{target:e.id})">不是同一件事</button></div>
  </div>
</template>
<h3>原始依据</h3>
<blockquote>{{t.origin.quote}}</blockquote>
<small>{{t.origin.attachment}} {{t.origin.page}} {{sourceGap?'当前未覆盖完整原信或附件，请按需核对原件。':''}}</small>
<details v-if="t.milestones?.length" :open="t.kind==='scope'||t.kind==='product'">
  <summary>同封信里的时间和进展 · {{t.milestones.length}}</summary>
  <button class="quiet evidenceRow" v-for="h in t.milestones" @click="mail({...t.origin,...h})"><span class="mark">{{h.stage}}</span>{{h.quote}}</button>
</details>
<template v-if="!t.preview">
  <details :open="!!t.events.length">
    <summary>往来与判断记录 · {{t.events.length}}</summary>
    <div class="line" v-for="e in [...t.events].reverse()" :key="e.id">
      <div class="pair">
        <strong>{{e.type?evidenceNames[e.type]:eventNames[e.action]}} {{older(e)?'· 已被替代':t.historical?.has(e.id)?'· 较早来信，保留备查':''}}</strong>
        <small>{{e.when||e.source?.date||new Date(e.stamp).toLocaleDateString()}} · {{e.who||e.source?.from||'本机记录'}}</small>
      </div>
      <p v-if="e.note">{{e.note}} {{e.basis}}</p>
      <p v-if="e.fields&&e.action==='edit'" class="deskHint">{{[roles[e.role],e.fields.label,e.fields.review,e.fields.expected].filter(Boolean).join(' · ')}}</p>
      <small v-if="e.count">已接受 {{e.count}} 位收件人，未证明送达或履约</small>
      <blockquote v-if="e.source">{{e.source.quote}}</blockquote>
      <div class="bar">
        <small v-if="e.source">{{e.reason}} · {{e.source.title}} {{e.source.attachment}} {{e.source.page}}</small>
        <button v-if="e.source" class="accent quiet" @click="mail(e.source)">原信</button>
        <button v-if="expand(e)" @click="d.action(t,'unlink',{target:e.id})"><Link2Off/>解除关联</button>
        <small v-else-if="e.source">已解除关联</small>
        <button v-if="undoable(e)&&e.action!=='link'" @click="d.action(t,'undo',{target:e.id})"><Undo2/>撤销{{eventNames[e.action]}}</button>
      </div>
    </div>
  </details>
  <div class="bar">
    <button v-if="also.length" @click="begin('join')">合并到其他议题</button>
    <button v-if="siblings.length>1" @click="begin('split')">拆为单独议题</button>
    <button v-if="!t.closed" @click="begin('cancel')">确认取消事项</button>
    <button class="risk" @click="remove">移除本地跟进</button>
  </div>
</template>
</template>
<style scoped>
.others,.options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
.others button,.options button{text-align:left;align-items:start;display:grid;justify-content:stretch;gap:3px;border:1px solid var(--line)}
.others button[aria-pressed=true]{border-color:var(--brand);color:var(--accent);background:var(--tint)}
.options button{padding:10px 12px;background:var(--tint)}
.options button:hover{border-color:var(--brand)}
.pane p{margin:6px 0}.news{color:var(--accent)}.pane>b{font-size:15px}
.three{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border:1px solid var(--line);border-radius:10px;margin:15px 0}
.three>div{padding:9px 13px;display:grid}.three>div+div{border-left:1px solid var(--line)}
.three strong{font-weight:550}
.evidenceRow{align-items:baseline;gap:10px}.evidenceRow span{flex:none}
@media(max-width:560px){.options,.others{grid-template-columns:minmax(0,1fr)}.three>div{padding:8px}.three strong{font-size:13px}}
</style>
