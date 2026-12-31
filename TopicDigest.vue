<script setup>
import {computed} from 'vue'
import {stamp} from './overview'
import Assistant from './Assistant.vue'
const props=defineProps(['items','title','compact','fields'])
defineEmits(['open'])
const ordered=computed(()=>[...props.items].sort((a,b)=>stamp(b)-stamp(a)))
const digest=computed(()=>{
  const seen=new Set(),rows=[]
  for(const kind of props.fields?.length?props.fields:['动作','团队动作','风险','变化','进度']){
    for(const m of ordered.value){
      const f=m.notes?.facts.find(f=>f.kind===kind)
      if(!f||seen.has(f.text)||kind==='动作'&&['已完成','等回复'].includes(m.state))continue
      seen.add(f.text)
      rows.push({m,f})
      break
    }
  }
  if(!rows.length&&ordered.value.length){
    const m=ordered.value[0]
    const f=m.notes?.facts.find(f=>f.kind==='摘要')
    if(f)rows.push({m,f})
  }
  return rows
})
const material=computed(()=>ordered.value.slice(0,20).map((m,i)=>
  '['+(i+1)+'] '+m.date+' '+m.from+' '+m.title+'\n'+(m.notes?.fresh||'仅标题').slice(0,800)).join('\n\n'))
</script>
<template>
<section v-if="items.length" class="overviewDigest">
  <strong>{{title}}</strong> <span class="muted">按日期摘录各类最近一条 · {{items.length}} 封</span>
  <button v-for="{m,f} in digest" :key="f.kind" @click="$emit('open',m,f)">
    <b :class="{risk:f.kind==='风险'}">{{f.kind}}</b>
    <span>{{f.text}}<small v-if="m.from">{{m.from}}</small></span><time>{{m.date?.slice(5)}}</time>
  </button>
  <details v-if="!compact&&items.length>1">
    <summary>按时间对照来信</summary>
    <button v-for="m in ordered.slice(0,20)" :key="m.id" @click="$emit('open',m)">
      <time>{{m.date.slice(5)}} {{m.stamp?new Date(m.stamp).toTimeString().slice(0,5):''}}</time>
      <span>{{m.notes?.facts.find(f=>['进度','变化','风险'].includes(f.kind))?.text||m.notes?.facts[0]?.text||m.title}}<small>{{m.title}} · {{m.from}}</small></span>
    </button>
  </details>
  <Assistant v-if="!compact&&items.length>1"  :mailbox="ordered.map(m=>m.mailbox)" :body="material" initial="多封对比" label="AI 对比往来邮件（最近 20 封）"/>
</section>
</template>
<style scoped>
.overviewDigest{background:var(--surface);padding:14px 16px;border-radius:10px;margin:14px 0;font-size:14px}
button{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:baseline;gap:12px;text-align:left;width:100%;padding:6px 0}
button:hover span{color:var(--accent)}
button span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
small{display:block;color:var(--gray);font-weight:400}
summary{cursor:pointer;color:var(--accent);margin-top:8px}
b:not(.risk){color:var(--accent)}
.overviewDigest :deep(.ai){margin:8px 0 0}
</style>
