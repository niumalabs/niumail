<script setup>
import {onMounted,onUnmounted,ref} from 'vue'
import {api} from './local'
const props=defineProps(['account'])
const emit=defineEmits(['import'])
const value=ref(),busy=ref(false),error=ref(''),editing=ref(false)
const smart=ref(false),subject=ref('周报'),from=ref(''),enabled=ref(false)
let timer
async function update(action='queue',body={}){
  if(busy.value)return
  busy.value=true
  try{
    value.value=await api('mail/'+action,{id:props.account.id,...body})
    if(action==='rule')editing.value=false
    if(!editing.value){
      const rule=value.value.rule
      smart.value=!!rule.smart
      subject.value=rule.subject
      from.value=rule.from
      enabled.value=rule.enabled
    }
    error.value=''
  }catch(e){error.value=e.message}
  finally{busy.value=false}
}
function dismiss(part){
  if(confirm('忽略这份材料？本地待核对文本会移除，原邮件不变。'))update('dismiss',{queueId:part.queueId})
}
function review(parts){
  emit('import',{parts,warnings:value.value.rule.warnings})
}
onMounted(()=>{
  update()
  timer=setInterval(()=>{if(!document.hidden&&!editing.value)update()},60000)
})
onUnmounted(()=>clearInterval(timer))
</script>

<template>
<section v-if="value" class="queue">
  <div class="top">
    <strong>周报归集</strong>
    <em :class="{ok:value.rule.enabled}">{{value.rule.enabled?'每 15 分钟':'自动归集已关'}}</em>
    <button @click="editing=!editing" :disabled="busy">{{editing?'收起':'设置规则'}}</button>
    <button class="source" :disabled="busy||editing" @click="update('sync')">立即归集</button>
  </div>
  <form v-if="editing" @submit.prevent="update('rule',{subject,from,enabled,smart})">
    <label>主题包含<input :disabled="smart" v-model.trim="subject" required maxlength="100" placeholder="周报"></label>
    <label>发件人<input v-model.trim="from" type="email" placeholder="不限" maxlength="160"></label>
    <label><input v-model="smart" type="checkbox">改用常用标题匹配周报、本周研发信息同步、工作进展等常用标题</label>
    <label><input v-model="enabled" type="checkbox">自动归集到本地待核对列表</label>
    <button class="primary" :disabled="busy||!smart&&!subject">{{enabled?'保存并立即归集':'保存规则'}}</button>
  </form>
  <p class="muted">{{value.rule.smart?'常用周报标题':'主题含「'+value.rule.subject+'」'}} · {{value.rule.from||'不限发件人'}} · 最近 31 天。归集会将匹配邮件及附件的提取文本存入本机 SQLite，未经确认不会进入简报。</p>
  <div v-if="value.rule.last" class="muted">上次检查 {{new Date(value.rule.last).toLocaleString()}} · 新增 {{value.rule.added||0}} 份</div>
  <div v-for="w in value.rule.warnings" class="risk">{{w}}</div>
  <div v-if="value.count">
    <div class="top"><strong>待核对 {{value.count}} 份</strong>
      <button class="source" @click="review(value.pending)">批量核对{{value.count>20?'前 20 份':''}}</button>
    </div>
    <div class="entry" v-for="part in value.pending" :key="part.queueId">
      <button @click="review([part])"><span>{{part.sourceName}}</span><span class="muted">{{part.date}} · {{part.count}} 项</span></button>
      <button @click="dismiss(part)" :disabled="busy">忽略</button>
    </div>
  </div>
  <div v-if="busy" role="status">正在处理…</div>
</section>
<p v-if="error" class="risk" role="alert">{{error}}</p>
</template>
<style scoped>
.queue{padding:14px 18px;margin:16px 0 24px;border-radius:12px;background:var(--surface)}
.top,.entry,form,label{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.top button:first-of-type,.entry button:last-child{margin-left:auto}
.entry{border-top:1px solid var(--line);flex-wrap:nowrap}
.entry button:first-child{flex:1;justify-content:space-between;text-align:left;padding-left:0}
.entry .muted,.entry button:last-child{flex:none}
form{padding:10px 0;font-size:14px}
input{background:white;accent-color:var(--accent);max-width:100%}
button{font-size:14px;padding:6px}
@media(max-width:620px){.entry button:first-child{display:block}.entry span{display:block}.top{gap:4px}}
</style>
