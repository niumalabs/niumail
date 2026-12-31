<script setup>
import {computed,ref} from 'vue'
import {matrix,transitions} from './capability'
import {api} from './local'
import {work,update,decode} from './workflow'
import {entries,matchesEntry,groupByLine} from './weekly'
import {productKey} from './timeline'
import Assistant from './Assistant.vue'
import {download} from './workspace'
function windowPrint(){
  const handler=window.webkit?.messageHandlers?.niu
  if(handler)return handler.postMessage({op:'print'})
  window.print()
}
const props=defineProps(['scope','lines','search','today'])
defineEmits(['open'])
const term=ref(''),product=ref(''),version=ref(''),environment=ref(''),mode=ref('能力档案'),name=ref(''),terms=ref('')
const data=computed(()=>entries(props.scope.filter(m=>!product.value||productKey(m)===product.value),{start:'',end:props.today})
  .sort((a,b)=>b.mail.date.localeCompare(a.mail.date)))
const error=ref('')
const differences=computed(()=>transitions(data.value))
const versions=computed(()=>[...new Set(data.value.flatMap(c=>c.versions))])
const filtered=computed(()=>data.value.filter(c=>(!version.value||c.versions.includes(version.value))&&
  [props.search,term.value,mode.value==='兼容矩阵'?environment.value:''].join(' ').toLowerCase().split(/\s+/).every(t=>matchesEntry(c,t))&&
  (mode.value!=='兼容矩阵'||c.tags.some(t=>['兼容适配','部署要求','性能容量'].includes(t)))))
const groups=computed(()=>groupByLine(filtered.value).map(g=>({...g,table:matrix(g.items)})))
const materials=computed(()=>filtered.value.filter(c=>c.mail.user).map((c,i)=>'['+(i+1)+'] '+[c.mail.date,c.mail.product,c.stage,c.text,c.source,c.mail.sourceName].filter(Boolean).join(' / ')).join('\n'))
function record(op,label,keywords){
  return update({op,item:{name:label,terms:keywords,line:product.value}})
}
function choose(w){
  product.value=w.line
  term.value=w.terms
  environment.value=version.value=''
  mode.value='能力档案'
}
async function exportTable(format){
  const content=[['产品','版本','日期','阶段','进展','原句','来源'],...filtered.value.filter(c=>c.mail.user).map(c=>[c.mail.product,c.versions.join('、'),c.mail.date,c.stage,c.text,c.source,c.mail.sourceName||c.mail.title])]
  if(format==='xlsx'){
    try{
      const result=await api('office',{format,rows:content})
      download(decode(result.data),'产品能力-'+props.today+'.xlsx')
    }catch(e){error.value=e.message}
    return
  }
  const csv=content.map(row=>row.map(v=>'"'+String(v||'').replace(/^([\s]*[=+@-])/,"'$1").replaceAll('"','""')+'"').join(',')).join('\r\n')
  download(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}),'产品能力-'+props.today+'.csv')
}
</script>
<template>
<div class="tabs"><button v-for="key in ['能力档案','兼容矩阵','客户关注']" :class="{chosen:key===mode}" @click="mode=key">{{key}}</button></div>
<div class="actions">
  <select v-model="product" aria-label="知识库产品" @change="version=''"><option value="">全部产品线</option><option v-for="l in lines" :value="l.id">{{l.product}} · {{l.mailbox||'本地导入'}}</option></select>
  <select v-model="version" aria-label="产品版本"><option value="">全部版本</option><option v-for="v in versions">{{v}}</option></select>
  <button v-if="materials" @click="exportTable('xlsx')">导出 Excel</button>
  <button v-if="materials" @click="exportTable('csv')">导出 CSV</button>
  <button v-if="materials" @click="windowPrint">打印 / PDF</button>
</div>
<form v-if="mode==='客户关注'" class="actions" @submit.prevent="record('watch',name,terms)">
  <input required placeholder="客户名称或代号" v-model.trim="name"><input required placeholder="关注关键词，空格分隔" v-model.trim="terms">
  <button class="primary">添加关注</button>
</form>
<form v-else class="actions" @submit.prevent="record('capability',term,term)">
  <input required placeholder="能力关键词，如 离线授权" v-model.trim="term">
  <input v-if="mode==='兼容矩阵'" placeholder="客户环境，如 麒麟 V10" v-model.trim="environment">
  <button class="primary">跟踪能力</button>
</form>
<div class="topics saved"><template v-for="w in [...work.watches,...work.capabilities]" :key="w.id">
  <button class="active" @click="choose(w)">{{w.name}} · {{w.terms}}</button>
  <button :aria-label="'取消跟踪 '+w.name" @click="update({op:work.watches.includes(w)?'watch':'capability',id:w.id,patch:{remove:true}})">×</button>
</template></div>
<p class="muted">关键词须同时命中同一条记录。适配、部署和性能均需核对适用范围。未提及不等于不支持。导出和 AI 仅使用已导入记录。</p>
<Assistant :mailbox="filtered.map(c=>c.mail.mailbox)" v-if="materials" :body="materials" label="基于筛选结果提问" initial="产品问答"/>
<p v-if="error" class="risk">{{error}}</p>
<div v-for="g in groups" class="group" :class="{example:g.example}" :key="g.key">
<h2>{{g.product}} <span class="muted">{{g.mailbox||'本地导入'}}</span></h2>
<p class="risk" v-if="term&&g.items.some(c=>c.stage==='已发布')&&g.items.some(c=>c.stage!=='已发布')">同一检索范围有不同阶段，请核对日期、版本和平台。</p>
<div class="matrix" v-if="mode==='兼容矩阵'">
  <table><thead><tr><th>版本</th><th v-for="k in g.table.columns">{{k}}</th></tr></thead>
  <tbody><tr v-for="[v,row] in g.table.rows">
    <th>{{v}}</th><td v-for="k in g.table.columns">
      <template v-if="row.has(k)"><button v-for="c in row.get(k)" :title="c.text" @click="$emit('open',c.mail,c)">{{c.stage}}　{{c.mail.date.slice(5)}}</button></template>
      <span v-else>—</span>
    </td>
  </tr></tbody></table>
  <small>单元格表示提及该环境的进展阶段，并不保证兼容。点击查看依据。</small>
</div>
<button class="fact" v-for="c in g.items" @click="$emit('open',c.mail,c)">
  <time>{{c.mail.date}}</time><span>{{c.versions.join(' / ')||'版本未标注'}}</span>
  <em :class="{ok:c.stage==='已发布'}">{{c.stage}}</em>
  <span><b v-if="differences.has(c)" class="risk">{{differences.get(c).kind}}　</b>{{c.text}}<small>{{c.mail.sourceName||c.mail.title}}</small></span>
</button>
</div>
<p class="intro" v-if="!groups.length">没有匹配记录，请调整关键词或导入周报。</p>
</template>
<style scoped>
form input{flex:1 1 170px}.saved{margin-top:14px}.group{margin-top:24px;overflow-wrap:anywhere}.group h2{font-size:18px}.fact{width:100%;display:grid;grid-template-columns:90px 100px 64px minmax(0,1fr);text-align:left;padding:14px 0;border-bottom:1px solid var(--line);font-size:14px;align-items:baseline}.fact em{justify-self:start}small{display:block;color:var(--gray)}
@media(max-width:740px){.fact{grid-template-columns:1fr 1fr 1fr}.fact span:last-child{grid-column:1/-1}}
.matrix{overflow:auto;margin:14px 0}table{border-collapse:collapse;min-width:100%;font-size:13px}td,th{border:1px solid var(--line);padding:6px 10px;text-align:left;white-space:nowrap}th{background:var(--surface)}td button{padding:5px;color:var(--accent)}.matrix small{margin-top:8px}@media print{.example,.matrix small,.muted{display:none}.group:has(.muted){break-inside:avoid}.actions,.topics,.tabs{display:none}}
</style>
