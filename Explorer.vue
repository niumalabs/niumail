<script setup>
import {computed,ref,shallowRef,shallowReactive,watch,onUnmounted} from 'vue'
import {FolderOpen,ChevronRight,Paperclip,Clock3} from 'lucide-vue-next'
import {api} from './local'
import {decode} from './workflow'
import {questionFor,answers,topicsOf,invoiceSummary,fileMatches} from './reading'
import {extractNotes} from './overview'
import Ledger from './Ledger.vue'
import {aliases} from './preferences'
import {useDesk} from './useDesk'
const desk=useDesk()
import {aliasGroups,digestRows} from './signals'
import WeekEvidence from './WeekEvidence.vue'
import {readLocal,reviewAttachments} from './archive'
import Assistant from './Assistant.vue'
const props=defineProps(['items','query','today','initial','account'])
const emit=defineEmits(['open','clear'])
const scene=ref(props.initial||''),topic=ref(''),view=ref('概览'),limit=ref(16)
const picker=ref(),local=shallowRef([]),info=ref(''),busy=ref(false)
const abort=new AbortController()
onUnmounted(()=>abort.abort())
async function load(e){
  const files=Array.from(e.target.files)
  e.target.value=''
  if(!files.length)return
  reviewNote.value=''
  busy.value=true;info.value='正在本机读取…'
  try{
    const result=await readLocal(files,(n,total)=>info.value='正在读取 '+n+' / '+total,abort.signal)
    if(abort.signal.aborted)return
    local.value=result.rows.map(m=>shallowReactive({...m,notes:extractNotes(m)}))
    info.value='已读取 '+local.value.length+' 封 · 重复 '+result.duplicates+' · 未读取 '+result.failed
    reset()
  }catch(e){info.value=e.message||'读取失败，请检查文件'}
  finally{busy.value=false}
}
function reset(){scene.value='';topic.value='';view.value='概览';date.value='';resetNames();emit('clear')}
function exit(){local.value=[];info.value='';reviewNote.value='';reset()}
const indexing=ref(false),reviewNote=ref(''),stop=ref(false)
const files=computed(()=>local.value.filter(m=>m.attachmentCount))
const ready=computed(()=>files.value.filter(m=>m.review))
async function indexFiles(){
  stop.value=false
  indexing.value=true
  const pending=files.value.filter(m=>!m.review)
  let failed=0
  try{
    for(const [i,m] of pending.entries()){
      if(stop.value||abort.signal.aborted)break
      reviewNote.value='本机读取附件 '+(i+1)+' / '+pending.length
      try{await reviewAttachments(m,abort.signal)}catch{failed++}
    }
    reviewNote.value=(stop.value?'已暂停。':'')+(failed?failed+' 封未能读取，可重试。':'')
  }finally{indexing.value=false}
}
const reviewedWarnings=computed(()=>ready.value.filter(m=>m.review.warnings.length))
const names=ref(aliases.value),groups=ref(aliasGroups(aliases.value)),feedback=ref('')
function saveNames(){
  try{
    groups.value=aliasGroups(names.value)
    if(!local.value.length){
      localStorage.setItem('nm-aliases',names.value)
      aliases.value=names.value
    }
    feedback.value=local.value.length?'仅本次有效':'已在本机保存'
  }catch(e){feedback.value=e.message}
}
function resetNames(){names.value=aliases.value;groups.value=aliasGroups(aliases.value);feedback.value=''}
const date=ref(''),weekly=ref(true)
const digest=computed(()=>digestRows(results.value,date.value||results.value.find(r=>r.m.date)?.m.date,weekly.value))
const items=computed(()=>local.value.length?local.value:props.items.filter(m=>m.priority!=='静音'))
const scenes=computed(()=>{
  const groups=new Map()
  for(const m of items.value)groups.set(m.notes.scene,(groups.get(m.notes.scene)||0)+1)
  return [...groups.entries()].sort((a,b)=>b[1]-a[1])
})
const scoped=computed(()=>items.value.filter(m=>!scene.value||scene.value===m.notes.scene))
const topics=computed(()=>topicsOf(scoped.value))
const results=computed(()=>answers(scoped.value,props.query,props.today,topic.value,groups.value))
const invoices=computed(()=>invoiceSummary(results.value.map(r=>r.m)))
const visible=computed(()=>results.value.filter(r=>view.value!=='附件'||r.m.attachmentCount||r.m.attachmentNames?.length))
// Never mix the temporary archive with the workspace index or a model call.
const indexed=ref([]),includeFiles=ref(false),preview=ref(null),indexError=ref('')
let generation=0
watch([local,scene,topic,()=>props.query,()=>props.account,groups],(_,old,cleanup)=>{
  const token=++generation
  indexed.value=[];includeFiles.value=false;preview.value=null;indexError.value=''
  if(local.value.length||scene.value||!props.query.trim())return
  const {terms,parsed}=questionFor(props.query,props.today)
  const term=[topic.value,...terms].filter(Boolean).join(' ')||props.query.trim()
  const timer=setTimeout(async()=>{
    try{
      const r=await api('library',{op:'search',kind:'附件',term,mailbox:props.account},abort.signal)
      if(token!==generation)return
      indexed.value=r.hits.filter(f=>f.body&&(!parsed.period||f.date>=parsed.start&&f.date<=parsed.end)).slice(0,12)
    }catch(e){if(token===generation)indexError.value=e.message}
  },250)
  cleanup(()=>clearTimeout(timer))
},{immediate:true})
async function inspect(f){
  const token=generation
  preview.value=f
  try{
    const file=await api('files?id='+encodeURIComponent(f.id),{},abort.signal)
    const data=await api('parse?name='+encodeURIComponent(file.name),decode(file.data),abort.signal)
    if(generation===token&&preview.value?.id===f.id)preview.value={...f,content:data.parts.map(p=>p.body).join('\n\n')}
  }catch(e){if(generation===token)indexError.value=e.message}
}
const sources=computed(()=>[
  ...results.value.slice(0,20).map(({m,facts})=>({mailbox:m.mailbox,text:m.date+' '+m.title+'\n'+facts.map(f=>f.text).join('\n')})),
  ...(includeFiles.value?indexed.value.map(f=>({mailbox:f.mailbox,text:f.date+' 附件 '+f.title+' · '+f.from+'\n'+f.body})):[])
])
const material=computed(()=>sources.value.map((s,i)=>'['+(i+1)+'] '+s.text).join('\n\n'))
const matchesInFiles=computed(()=>{
  if(!local.value.length||!props.query.trim())return []
  return scoped.value.flatMap(m=>fileMatches(m,props.query,groups.value,props.today,topic.value).map(f=>({m,f})))
})
const showingFiles=ref(false)
watch(()=>props.query,()=>showingFiles.value=false)
watch([scene,topic,view,()=>props.query],()=>limit.value=16)
</script>
<template>
<section class="explorer">
  <div class="tools">
    <span class="muted">{{local.length?'仅本次文件 · 离开页面即清空':'近期来信与本地记录'}} · {{items.length}} 封</span>
    <button class="source" v-if="!local.length" @click="desk.panel('agenda',{origins:results.map(r=>r.m.id),filtered:!!(query||topic||scene)})">会前提纲</button>
    <button class="source" :disabled="busy||indexing" @click="picker.click()"><FolderOpen/>临时查阅 EML / ZIP</button>
    <input hidden ref="picker" aria-label="查阅本地邮件" type="file" multiple accept=".eml,.zip" @change="load">
    <button v-if="local.length" :disabled="busy||indexing" @click="exit">结束查阅</button>
  </div>
  <p v-if="info" role="status">{{info}}</p>
  <div v-if="files.length" class="fileTools">
    <span>含附件 {{files.length}} 封 · 已读取 {{ready.length}} 封</span>
    <button class="source" v-if="!indexing&&ready.length<files.length" :disabled="busy" @click="indexFiles">读取全部附件文字</button>
    <button v-else-if="indexing" :disabled="stop" @click="stop=true">{{stop?'本封完成后暂停':'暂停读取'}}</button>
    <span aria-live="polite">{{reviewNote}}</span>
    <details v-if="reviewedWarnings.length">
      <summary>{{reviewedWarnings.length}} 封有解析提示</summary>
      <button v-for="m in reviewedWarnings" :key="m.id" @click="$emit('open',m)">{{m.date}} · {{m.review.warnings[0]}}</button>
    </details>
    <small>包括图片识别和一层 ZIP 内文档。读取后可在顶部按原词搜索，仅本次有效。</small>
  </div>
  <div class="scenes" v-if="items.length">
    <button :class="{active:!scene}" @click="scene='';topic=''">全部来信</button>
    <button v-for="[s,n] in scenes" :key="s" :class="{active:scene===s}" @click="scene=s;topic=''">{{s}} <small>{{n}}</small></button>
  </div>
  <details v-if="items.length" class="nameRules">
    <summary>合并项目别名 · {{groups.length}} 组</summary>
    <p>每行一组，用等号连接全称与简称。{{local.length?'本次查阅的修改不会保存。':'保存在本机，清空后应用即可移除。'}}</p>
    <textarea v-model="names" aria-label="项目别名" placeholder="项目全称=简称" rows="3" maxlength="3000"/>
    <button @click="saveNames">应用别名</button> {{feedback}}
  </details>
  <div class="browse">
    <div class="directory" v-if="topics.length">
      <button :class="{active:!topic}" @click="topic=''">全部主题</button>
      <button v-for="t in topics" :key="t.key" :class="{active:topic===t.name}" @click="topic=t.name"><span>{{t.name}}</span><small>{{t.count}}</small></button>
    </div>
    <div class="results">
      <div class="tools"><strong>{{topic||scene||'邮件概览'}} · {{results.length}} 封</strong><button v-if="query||topic||scene" @click="reset">清除筛选</button></div>
      <div class="tabs"><button v-for="v in ['概览','前后对照','时间线','原邮件','附件','简报']" :key="v" :class="{chosen:view===v}" @click="view=v">{{v}}</button></div>
      <div v-if="invoices.count||invoices.incomplete||invoices.conflict" class="notice">
        发票去重后 {{invoices.count}} 张 · ¥{{invoices.total}} · 重复 {{invoices.duplicates}} · 缺字段 {{invoices.incomplete}} · 冲突 {{invoices.conflict}}（缺字段或冲突未计入）
        <div v-if="invoices.headers.length>1" class="risk">抬头不一致，请核对 {{invoices.headers.join(' / ')}}</div>
      </div>
      <Ledger :rows="results" @open="m=>$emit('open',m)"/>
      <section v-if="view==='简报'" class="notice">
        <div class="tools"><select v-model="weekly" aria-label="简报周期"><option :value="false">日报</option><option :value="true">周报</option></select>
        <label>截至 <input type="date" aria-label="简报日期" :value="date||results.find(r=>r.m.date)?.m.date" @change="date=$event.target.value"></label></div>
        <small>当前范围内{{weekly?'本周一至所选日期':'所选日期'}} · {{digest.length}} 条去重摘录</small>
        <button v-for="{m,f,kind} in digest.slice(0,limit)" @click="$emit('open',m,f)">{{kind}} · {{m.date}}　{{f.text}}</button>
        <button v-if="digest.length>limit" @click="limit+=30">查看更多摘录</button>
      </section>
      <div v-if="view==='前后对照' " class="notice">
        <WeekEvidence v-if="topic||query||scene" :results="results" :groups="groups" @open="(m,f)=>$emit('open',m,f)"/>
        <template v-else>选择主题、来信类型或输入关键词，按周对照。</template>
      </div>
      <section v-if="matchesInFiles.length" class="notice inFiles">
        <strong>附件原文 · {{matchesInFiles.length}} 个匹配片段</strong>
        <button v-for="{m,f} in matchesInFiles.slice(0,showingFiles?undefined:4)" :key="m.id+f.index" @click="$emit('open',m,f)">
          <small>{{m.date}} · {{f.method||'附件'}} · {{f.name}}</small>{{f.context}}
        </button>
        <button v-if="matchesInFiles.length>4" class="source" @click="showingFiles=!showingFiles">{{showingFiles?'收起':'展开匹配附件'}}</button>
      </section>
      <p v-if="indexError" class="risk">{{indexError}}</p>
      <details class="notice" v-if="indexed.length&&!local.length">
        <summary>已归档附件 · {{indexed.length}} 个相关片段</summary>
        <button v-for="(f,i) in indexed" @click="inspect(f)"><small>{{f.date}} · {{f.title}} · {{f.from}}</small><br>{{f.body.slice(0,165)}}</button>
        <div v-if="preview"><button @click="preview=null">关闭预览</button><pre>{{preview.content||preview.body}}</pre></div>
        <label><input type="checkbox" v-model="includeFiles">将上列附件片段加入待确认的问答材料</label>
      </details>
      <Assistant v-if="!local.length&&material&&view!=='附件'" :mailbox="sources.map(s=>s.mailbox)" :body="material" initial="产品问答" :question-text="query" label="按来源编号向 AI 追问"/>
      <p class="muted" v-if="query&&visible.length">本机检索 · 以下是匹配的原句，按邮件时间排序。</p>
      <section class="result" v-for="({m,facts},i) in visible.slice(0,limit)" :key="m.id">
        <div class="byline"><Clock3 v-if="view==='时间线'"/>[{{i+1}}] {{m.date||'日期不详'}} · {{m.notes.scene}} · {{m.from}} <span v-if="m.clipped">正文节选</span><span v-if="!m.body">仅标题</span></div>
        <button class="title" @click="$emit('open',m)">{{m.title}}<ChevronRight/></button>
        <template v-if="view==='附件'">
          <button v-for="(name,index) in m.attachmentNames" :key="index" @click="$emit('open',m)"><Paperclip/>{{name}}</button>
          <button v-if="!m.attachmentNames?.length" @click="$emit('open',m)">在原邮件中查看附件</button>
        </template>
        <template v-else-if="view!=='原邮件'">
          <button class="record" v-for="f in facts.slice(0,view==='时间线'?1:6)" :key="f.kind+f.start" @click="$emit('open',m,f)">
            <b :class="{risk:f.kind==='风险'}">{{f.kind==='团队动作'?'团队动作':f.stage||f.kind}}</b><span>{{f.text}}</span>
          </button>
          <p v-if="view==='概览'&&m.notes.suggestion&&!topic&&!query" class="muted">参考判断 · {{m.notes.suggestion}}</p>
        </template>
      </section>
      <button class="source" v-if="visible.length>limit" @click="limit+=16">继续显示</button>
      <p class="empty" v-if="!visible.length&&!busy&&!matchesInFiles.length">{{items.length?'当前范围没有匹配依据':'连接邮箱或临时查阅本地邮件。文件只在本机处理，不写入邮箱。'}}</p>
    </div>
  </div>
</section>
</template>
<style scoped>
.nameRules{padding:6px 0 12px;font-size:13px;color:var(--gray)}.nameRules summary{cursor:pointer}.nameRules textarea{display:block;width:min(100%,560px)}

.explorer{font-size:14px}
.fileTools{display:flex;flex-wrap:wrap;gap:5px 12px;align-items:center;padding:10px 14px;margin-bottom:12px;background:var(--surface);border-radius:8px;font-size:13px}
.fileTools small{width:100%}
.fileTools summary{cursor:pointer;color:var(--accent)}
.fileTools details,.inFiles button{overflow-wrap:anywhere;min-width:0}
.fileTools details button{text-align:left;white-space:normal}
.inFiles small{display:block;margin-bottom:4px}
.tools,.scenes,.byline{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.tools{justify-content:space-between}
.scenes{margin:14px 0 22px}
.scenes button{background:var(--surface);padding:6px 12px}
.scenes .active,.directory .active{background:var(--tint);color:var(--accent);font-weight:600}
.browse{display:flex;gap:26px;align-items:start}
.directory{width:clamp(148px,20%,240px);position:sticky;top:calc(var(--bar) + 12px);max-height:72vh;overflow:auto;border-right:1px solid var(--line);padding-right:10px;flex:none}
.directory button,.title{width:100%;justify-content:space-between;text-align:left;overflow-wrap:anywhere}
.results{min-width:0;flex:1}
.result{padding:18px 0;border-bottom:1px solid var(--line);overflow-wrap:anywhere}
.byline,small{color:var(--gray);font-size:12px}
.title{font-weight:600;font-size:15px;padding:6px 0}
.result button,.notice button{text-align:left;align-items:baseline}
.record{display:grid;grid-template-columns:auto minmax(0,1fr);padding:5px 0;width:100%;gap:12px;justify-content:start}
.record span{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;white-space:normal}
b:not(.risk){color:var(--accent);font-size:13px}
.notice{padding:12px 16px;margin-top:12px;border-radius:8px;background:var(--surface)}
.notice button{display:block;width:100%}.notice b{display:block;margin-bottom:4px}
@media(max-width:860px){.browse{display:block}.directory{position:static;display:flex;width:100%;overflow:auto;margin-bottom:14px}.directory button{width:auto;white-space:nowrap}.tabs{gap:18px}}
</style>
