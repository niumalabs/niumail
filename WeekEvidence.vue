<script setup>
import {computed,ref,watch} from 'vue'
import {weeklyGroups,compareWeeks} from './reading'
import {transitions} from './signals'
const props=defineProps(['results','groups'])
const changes=computed(()=>transitions(comparison.value,props.groups))
defineEmits(['open'])
const start=ref(''),prior=ref(''),expanded=ref(false)
const groups=computed(()=>weeklyGroups(props.results))
const comparison=computed(()=>compareWeeks(groups.value,start.value,prior.value))
watch(()=>props.results,()=>{start.value=prior.value='';expanded.value=false})
</script>
<template>
<div v-if="comparison.previous" class="weekEvidence">
  <div class="tools">
    <strong>按周对照</strong>
    <label>本期 <select aria-label="对照本期" :value="comparison.latest.start" @change="start=$event.target.value;prior=''">
      <option v-for="g in groups.slice(0,-1)" :key="g.start" :value="g.start">{{g.start}} 起</option>
    </select></label>
    <label>往期 <select aria-label="对照往期" :value="comparison.previous.start" @change="prior=$event.target.value">
      <option v-for="g in comparison.earlier" :key="g.start" :value="g.start">{{g.start}} 起</option>
    </select></label>
  </div>
  <div class="pair">
    <div v-for="(col,i) in comparison.columns" :key="col.start">
      <b>{{i?'往期':'本期'}} · {{col.messages}} 封</b>
      <button v-for="{m,f,key,repeated} in col.entries.slice(0,expanded?undefined:4)" :key="key" @click="$emit('open',m,f)">
        <small>{{m.date.slice(5)}} · {{f.stage||f.kind}}{{repeated?' · 两期均提及':''}}</small><span>{{f.text}}</span>
      </button>
      <p v-if="!col.entries.length">仅有标题，请查阅原邮件。</p>
    </div>
  </div>
  <button class="source" v-if="comparison.columns.some(c=>c.entries.length>4)" @click="expanded=!expanded">{{expanded?'收起':'显示两期全部摘录'}}</button>
  <details v-if="changes.length"><summary>变化与待核实 · {{changes.length}} 项</summary>
    <div v-for="row in changes">
      <b>{{row.label}} · {{row.status}}</b>
      <button v-for="point in [row.before,row.now].filter(Boolean)" @click="$emit('open',point.m,point.f)">{{point.m.date}} · {{point.state}}　{{point.f.text}}</button>
    </div>
    <small>按同一邮箱、事项和版本匹配，只对照本次检索到的摘录。</small>
  </details>
  <small>按收信日期归入自然周，优先显示措辞不同的原句。未再次提及的事项仍需核实。</small>
</div>
<div v-else class="muted">当前结果不足两个自然周。可在时间线逐封查阅。</div>
</template>
<style scoped>
.weekEvidence{overflow-wrap:anywhere}
.tools{display:flex;align-items:center;flex-wrap:wrap;gap:10px}
.tools strong{margin-right:auto}
label,small{color:var(--gray);font-size:12px}
select{max-width:145px}
.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;margin:14px 0 8px}
b{color:var(--accent);font-size:13px}
.pair button{display:block;width:100%;text-align:left;padding:7px 0;border-bottom:1px solid var(--line);border-radius:0}
.pair button:hover{color:var(--accent)}
.pair button span{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;white-space:normal}
@media(max-width:960px){.pair{grid-template-columns:minmax(0,1fr)}}
</style>
