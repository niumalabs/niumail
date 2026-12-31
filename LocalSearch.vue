<script setup>
import {computed,watch,ref} from 'vue'
import {api} from './local'
import {decode} from './workflow'
const props=defineProps(['scope','account','search','query'])
defineEmits(['open'])
const remote=ref([]),filter=ref('全部'),error=ref(''),preview=ref(null),loading=ref(false)
const originals=computed(()=>new Map(props.scope.map(m=>[(m.items?'周报':'事项')+m.id,m])))
const result=computed(()=>{
  if(!props.search||loading.value)return []
  const hits=remote.value.flatMap(m=>{
    if(!['事项','周报'].includes(m.kind))return [m]
    const original=originals.value.get(m.kind+m.id)
    return original?[{...m,original}]:[]
  })
  if(hits.length>=200||['缓存','附件'].includes(filter.value))return hits
  const keys=new Set(hits.map(m=>m.kind+m.id))
  for(const m of props.scope){
    const kind=m.items?'周报':m.saved?'事项':'近期'
    if(keys.has(kind+m.id)||filter.value!=='全部'&&kind!==filter.value)continue
    if(props.query.match(m))hits.push({...m,kind,original:m})
    if(hits.length>=200)break
  }
  return hits
})
let token=0
watch(()=>[props.search,props.account,filter.value],(_,old,cleanup)=>{
  const id=++token
  remote.value=[];preview.value=null;error.value=''
  loading.value=!!props.search
  if(!props.search||props.query.period||props.query.intent||filter.value==='近期'){loading.value=false;return}
  const timer=setTimeout(async()=>{
    try{
      const r=await api('library',{op:'search',kind:filter.value==='全部'?'':filter.value,term:props.search,mailbox:props.account})
      if(id===token)remote.value=r.hits
    }catch(e){if(id===token)error.value=e.message}
    finally{if(id===token)loading.value=false}
  },180)
  cleanup(()=>clearTimeout(timer))
},{immediate:true})
async function inspect(m){
  const id=++token
  error.value=''
  try{
    let data
    if(m.kind==='缓存')data=await api('library',{op:'body',id:m.id,identity:m.identity})
    else{
      const f=await api('files?id='+m.id,{})
      data=await api('parse?name='+encodeURIComponent(f.name),decode(f.data))
    }
    if(id===token)preview.value={...m,body:data.parts.map(p=>p.body).join('\n\n')}
  }catch(e){error.value=e.message}
}
</script>
<template>
<p class="muted">搜索近期来信和本地记录。输入「本周需要我回复的邮件」「上周有风险的邮件」可筛选近期来信、事项和周报。缓存与已索引的附件支持关键词搜索。最多显示 200 条。</p>
<div class="tabs"><button v-for="name in ['全部','近期','事项','周报','缓存','附件']" :class="{chosen:filter===name}" @click="filter=name">{{name}}</button></div>
<p class="muted" v-if="query.intent||query.period">筛选范围 · {{query.period}} {{query.intent}} {{query.text}}（不含缓存及附件）</p>
<p class="intro">{{!search?'在顶部搜索框输入关键词，可用空格分隔。':loading?'搜索中…':result.length+' 条结果'}}</p>
<p class="risk">{{error}}</p>
<div class="change" v-for="m in result" :key="m.kind+m.id">
  <button class="info" @click="m.original?$emit('open',m.original):inspect(m)">
    <span><em>{{m.kind}}</em>　{{m.title}}</span>
    <span class="muted">{{m.date}}　{{m.mailbox||'本地导入'}}　{{m.from}}</span>
    <span class="muted">{{m.body?.slice(0,125)}}</span>
  </button>
</div>
<dialog v-if="preview" :ref="el=>{if(el&&!el.open)el.showModal()}" @close="preview=null"><button class="close" @click="preview=null">关闭</button><h2>{{preview.title}}</h2><pre>{{preview.body}}</pre></dialog>
</template>
