<script setup>
import {computed,watch,ref,onUnmounted} from 'vue'
import {api} from './local'
import {FileCheck2} from 'lucide-vue-next'
const props=defineProps(['accounts','revision'])
defineEmits(['import'])
const queues=ref([]),failed=ref([])
const count=computed(()=>queues.value.reduce((n,q)=>n+q.count,0))
let seq=0
async function load(){
  const token=++seq
  const results=await Promise.all(props.accounts.map(async a=>{
    try{return {...await api('mail/queue',{id:a.id}),account:a}}
    catch{return {error:a.user}}
  }))
  if(token!==seq)return
  queues.value=results.filter(v=>v.count)
  failed.value=results.filter(v=>v.error).map(v=>v.error)
}
watch([()=>JSON.stringify(props.accounts.map(a=>a.id)),()=>props.revision],()=>{
  queues.value=[];failed.value=[];load()
},{immediate:true})
const timer=setInterval(()=>{if(!document.hidden)load()},60000)
onUnmounted(()=>{clearInterval(timer);seq++})
</script>
<template>
<section v-if="count||failed.length" class="pendingMail">
  <strong v-if="count"><FileCheck2/>周报待核对 {{count}} 份</strong>
  <button v-for="q in queues" :key="q.account.id" @click="$emit('import',{parts:q.pending,warnings:q.rule.warnings})">
    {{q.account.alias||q.account.user}} · 核对{{q.count>20?'前 20':q.count}} 份
  </button>
  <span v-if="failed.length" class="risk">{{failed.join('、')}} 的周报队列未加载</span>
</section>
</template>
<style scoped>
.pendingMail,strong{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.pendingMail{margin:8px 0 14px;background:var(--surface);padding:10px 14px;font-size:13px;border-radius:8px;overflow-wrap:anywhere}
button{padding:4px 6px;color:var(--accent);overflow-wrap:anywhere}
button:hover{background:var(--tint)}
</style>
