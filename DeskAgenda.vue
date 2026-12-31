<script setup>
import {computed,ref,watch} from 'vue'
import {Download,Printer,ArrowUpRight} from 'lucide-vue-next'
import {useDesk} from './useDesk'
import {agendaData,agendaOf,outcomes} from './briefing'
import {roles} from './executive'
import {download} from './workspace'
const d=useDesk(),options=d.popup.value
const pool=computed(()=>d.scoped.value.filter(t=>!t.closed&&(!options.filtered||options.origins.includes(t.origin.id))))
const accounts=computed(()=>[...new Map(pool.value.map(t=>[t.box,t.mailbox])).entries()])
const box=ref(options.box||accounts.value[0]?.[0]||'')
const filter=ref('')
const choices=computed(()=>pool.value.filter(t=>t.box===box.value))
const visible=computed(()=>choices.value.filter(t=>(t.topic+' '+t.label+' '+t.expected).toLowerCase().includes(filter.value.trim().toLowerCase())))
const ids=ref((options.ids||[]).filter(id=>choices.value.some(t=>t.id===id)))
const selected=computed(()=>ids.value.map(id=>choices.value.find(t=>t.id===id)).filter(Boolean))
const outline=computed(()=>agendaData(selected.value,d.today.value))
const agenda=computed(()=>agendaOf(selected.value,d.today.value))
const printed=ref(false),preview=ref(!!options.preview&&!!ids.value.length)
watch(box,()=>{ids.value=[];filter.value='';preview.value=false})
function discuss(t){
  d.agendaReturn.value={...options,box:box.value,ids:[...ids.value],preview:true}
  d.detail(t,[t])
}
function exportText(){
  download(new Blob([agenda.value],{type:'text/plain;charset=utf-8'}),'NiuMail-内部会前提纲-'+d.today.value+'.txt')
  printed.value=true
}
async function printAgenda(){
  const native=window.webkit?.messageHandlers?.niu
  if(!native)return window.print()
  try{await native.postMessage({op:'print'})}
  catch{d.message.value='未能打开系统打印窗口，可先导出文本。'}
}
</script>
<template>
<div class="agenda">
  <div class="eyebrow">仅供内部使用 · {{d.today.value}}</div>
  <h2>会前提纲</h2>
  <template v-if="!preview">
    <p class="deskHint">一次只选一个邮箱。选中议题后生成提纲，未选的事项和附件不会带入。建议单次选 1 至 4 项。</p>
    <div class="fields">
      <label>来源邮箱<select v-model="box"><option value="" disabled>请选择账号</option><option v-for="[id,name] in accounts" :key="id" :value="id">{{name}} · {{id.slice(0,6)}}</option></select></label>
      <label>筛选议题<input type="search" v-model="filter" placeholder="项目、事项或预期结果"></label>
    </div>
    <div class="bar" v-if="selected.some(t=>!visible.includes(t))"><small>已选中不在当前筛选内的事项</small><button @click="ids=ids.filter(id=>visible.some(t=>t.id===id))">只保留可见项</button><button @click="filter=''">查看全部</button></div>
    <div class="agendaItems">
      <label class="inlineCheck line" v-for="t in visible" :key="t.id"><input type="checkbox" v-model="ids" :value="t.id">
        <span>{{t.topic}} · {{t.label}} <small>{{t.origin.date}} · {{roles[t.role]}} · {{t.preview?'尚未跟进':outcomes[t.state]}}</small></span>
      </label>
      <p v-if="!visible.length" class="deskHint">当前范围没有可用的事项。可先在原信里圈选一段正文开始跟进。</p>
    </div>
    <div class="bar">
      <button @click="ids=[]">清空已选</button>
      <button :disabled="!selected.length" class="primary" @click="preview=true">生成提纲 · {{selected.length}} 项</button>
    </div>
  </template>
  <template v-else>
    <div class="bar">
      <button @click="preview=false">重选议题</button>
      <button @click="exportText" :disabled="!agenda"><Download/>导出文本</button>
      <button @click="printAgenda" :disabled="!agenda"><Printer/>打印</button>
    </div>
    <small v-if="printed">已请求导出内部提纲，请妥善保管。</small>
    <section class="paperAgenda" v-if="outline">
      <div class="pair overviewTitle">
        <strong>{{outline.topic||outline.title}}</strong>
        <span>{{outline.mailbox}} · {{selected.length}} 项</span>
      </div>
      <small>{{outline.topic?outline.title:'仅限内部讨论'}} · 核对依据见文末</small>
      <section class="agendaEntry" v-for="(e,i) in outline.entries" :key="e.id">
        <div class="pair">
          <strong>{{i+1}}．{{outline.topic?'':e.topic+' · '}}{{e.title}} <small>{{e.refs}}</small></strong>
          <span class="mark">{{e.state}}</span>
        </div>
        <div v-if="e.previous"><b>上次意见</b>{{e.previous}}</div>
        <div><b>变化</b>{{e.change}}</div>
        <div v-if="e.note"><b>线下</b>{{e.note}}</div>
        <div class="question">{{e.question}}</div>
        <div v-if="e.choices"><b>可选</b>{{e.choices}}</div>
        <div v-if="e.missing"><b>核对</b>{{e.missing}}</div>
        <small>{{e.dates}}</small>
      </section>
      <div class="sources"><b>邮件依据 · 按时间排列</b>
        <div v-for="s in outline.sources" :key="s">{{s}}</div>
      </div>
    </section>
    <p v-else role="status">所选事项已更新，请重新选择议题。</p>
    <h3>核对依据与会后意见</h3>
    <div class="pair line" v-for="t in selected" :key="t.id">
      {{t.label}}
      <button class="accent" @click="discuss(t)">{{t.preview?'查看并跟进':'核对往来与记录意见'}}<ArrowUpRight/></button>
    </div>
  </template>
</div>
</template>
<style scoped>
.agendaItems{max-height:48vh;overflow-y:auto}.agendaItems span{min-width:0}.agendaItems small{display:block}
.paperAgenda{font:inherit;line-height:1.6;background:var(--surface);padding:17px 19px;border-radius:10px;margin:12px 0}
.overviewTitle{font-weight:550;color:var(--ink)}.overviewTitle strong{font-size:16px}
.agendaEntry{padding:11px 0;border-bottom:1px solid var(--line);break-inside:avoid}
.agendaEntry strong{font-size:15px}.agendaEntry b{color:var(--gray);font-weight:500;margin-right:12px}
.agendaEntry .question{font-weight:570;color:var(--accent);margin:2px 0}
.sources{font-size:12px;color:var(--gray);margin-top:10px}
</style>
<style>
@media print{
  body:has(.paperAgenda) #app>*:not(.deskDialog),body:has(.paperAgenda) .deskDialog>*:not(.agenda),body:has(.paperAgenda) .agenda>*:not(.paperAgenda){display:none!important}
  body:has(.paperAgenda) .deskDialog{display:block;position:static;margin:0;padding:0;width:100%;height:auto;max-width:none;max-height:none;overflow:visible}
  body:has(.paperAgenda) .deskDialog::backdrop{background:transparent}
  body:has(.paperAgenda) .paperAgenda{background:white;color:#000;font:10pt/1.38 sans-serif;padding:0}
  body:has(.paperAgenda) .paperAgenda *{color:#111!important;background:white!important}
  body:has(.paperAgenda) .agendaEntry{padding:7px 0;break-inside:avoid}
}
</style>
