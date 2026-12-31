<script setup>
import {computed,ref} from 'vue'
import {FileUp,Inbox} from 'lucide-vue-next'
import {api} from './local'
import {dateKey,stages} from './mail'
import {extractReport} from './report'
import {prepareBatch,reportKey} from './timeline'

const props=defineProps(['mails','imap','busy','incoming'])
const emit=defineEmits(['save'])
const today=dateKey()
const loading=ref(false), warnings=ref([]), reports=ref([]), status=ref('')
const review=ref(false),input=ref()
const selected=computed(()=>reports.value.filter(r=>r.include))
const duplicate=computed(()=>{
  const seen=new Set(props.mails.filter(m=>m.user).map(reportKey))
  for(const r of selected.value){
    if(seen.has(reportKey(r)))return r.sourceName
    seen.add(reportKey(r))
  }
})
const invalid=computed(()=>!selected.value.length||!!duplicate.value||selected.value.some(r=>
  !r.product.trim()||!r.date||r.date>today||!r.items.some(i=>!i.skip)||r.items.some(i=>!i.skip&&!i.text.trim())))
async function read(files){
  loading.value=true
  warnings.value=[]
  reports.value=[]
  const parts=[]
  try{
    if(files&&files.length>20){warnings.value.push('请一次选择最多 20 个文件。');return}
    for(const f of files||[null]){
      status.value=f?'正在读取 '+f.name:'正在只读检查邮箱…'
      try{
        const limit=/\.eml$/i.test(f?.name)?32:10
        if(f?.size>limit*1024*1024)throw new Error('超过 '+limit+' MB')
        const result=f?await api('parse?name='+encodeURIComponent(f.name),f):await api('inbox',{})
        warnings.value.push(...result.warnings)
        for(const p of result.parts){
          if(p.body.length>100000){warnings.value.push(p.sourceName+' · 正文超过十万字，请拆分');continue}
          parts.push({...p,date:p.date||today,product:p.product||''})
        }
      }catch(e){warnings.value.push((f?.name||'邮箱')+' · '+e.message)}
    }
    reports.value=prepareBatch(parts,props.mails,extractReport)
    if(!reports.value.length&&!warnings.value.length)warnings.value.push('最近 31 天没有匹配的周报。')
  }finally{
    loading.value=false
    if(input.value)input.value.value=''
  }
}
if(props.incoming){
  warnings.value=[...props.incoming.warnings]
  const parts=props.incoming.parts.map(p=>({...p,date:p.date||today,product:p.product||''}))
  reports.value=prepareBatch(parts,props.mails,extractReport)
}
function submit(){
  if(invalid.value)return
  if(!review.value){review.value=true;document.querySelector('dialog').scrollTop=0;return}
  emit('save',selected.value.map(({issue,include,items,...r})=>({...r,items:items.filter(i=>!i.skip)})))
}
</script>
<template>
<form @submit.prevent="submit">
  <h2 v-if="incoming">提炼邮件和附件</h2>
  <template v-if="!review&&!incoming">
    <p class="muted">每次最多 20 个文件，单封 EML 上限 32 MB，其余每个不超过 10 MB。支持 XLSX、DOCX、PPTX、文字 PDF、EML、HTML、TXT 和 Markdown。请使用脱敏材料。</p>
    <input ref="input" type="file" hidden multiple accept=".txt,.md,.xlsx,.docx,.pptx,.pdf,.eml,.html,.htm" @change="e=>e.target.files.length&&read([...e.target.files])">
    <div class="actions">
      <button type="button" :disabled="loading" @click="input.click()"><FileUp/>{{reports.length?'重新选择文件':'选择文件'}}</button>
      <button v-if="imap" type="button" :disabled="!imap||loading" @click="read(null)"><Inbox/>读取已配置邮箱的周报</button>
    </div>
    <p class="muted">{{imap?'只读查询近 31 天的周报，最多 20 封。':'可在左侧「我的邮箱」连接账号并选择周报。'}}</p>
  </template>
  <p v-if="loading" role="status">{{status}}</p>
  <div v-for="w in warnings" class="risk">{{w}}</div>
  <p v-if="reports.length">{{reports.length}} 份材料 · 已选 {{selected.length}} 份 · {{selected.reduce((n,r)=>n+r.items.filter(i=>!i.skip).length,0)}} 条进展</p>
  <p v-if="reports.length" class="muted">{{review?'发布结论需手动核实。取消勾选可忽略某条进展。':'请核对产品和日期。无法识别日期时使用今天，重复项默认跳过。'}}</p>
  <div v-for="r in reports" class="sheet" v-show="!review||r.include">
    <label v-if="!review"><input type="checkbox" v-model="r.include" :disabled="!r.items.length"> {{r.sourceName}} · {{r.items.length}} 项 {{r.issue}}</label>
    <strong v-else>{{r.product}} · {{r.date}} · {{r.sourceName}}</strong>
    <div class="pair" v-if="!review">
      <input aria-label="产品" v-model.trim="r.product" placeholder="产品名称" :disabled="!r.include" maxlength="80">
      <input aria-label="日期" v-model="r.date" type="date" :max="today" :disabled="!r.include">
    </div>
    <details><summary>查看提取文本</summary><pre>{{r.body}}</pre></details>
    <template v-if="review&&r.include">
      <div class="item" v-for="i in r.items">
        <div class="pair"><label><input type="checkbox" :checked="!i.skip" @change="i.skip=!$event.target.checked"> 保留</label>
        <select v-model="i.stage" :disabled="i.skip" aria-label="阶段"><option v-for="s in stages">{{s}}</option></select></div>
        <textarea v-if="!i.skip" v-model.trim="i.text" aria-label="摘要" rows="2"/>
        <div class="muted">{{i.context}} {{i.source}} · {{i.reason}}</div>
      </div>
    </template>
  </div>
  <div v-if="reports.length" class="bar">
    <div v-if="duplicate" class="risk">{{duplicate}} 与已有记录重复，请取消勾选或核对信息。</div>
    <div v-else-if="invalid" class="risk">请填写产品和有效日期，并为每份所选材料保留至少一条进展。</div>
    <div class="actions">
      <button v-if="review" type="button" @click="review=false">返回清单</button>
      <button class="primary" :disabled="invalid||busy">{{review?'批量保存':'核对进展'}}</button>
    </div>
  </div>
</form>
</template>
<style scoped>
.sheet{padding:14px 0;border-top:1px solid var(--line)}
.pair{display:flex;gap:8px;margin:10px 0;align-items:center;justify-content:space-between}
.pair input:not([type=checkbox]){width:50%}
input[type=checkbox]{accent-color:var(--accent)}
details{margin-top:8px}
summary{font-size:13px;cursor:pointer;color:var(--accent)}
.item textarea{margin:0}
.item{margin-bottom:18px}
.bar{position:sticky;bottom:-22px;background:white;padding:10px 0}
</style>
