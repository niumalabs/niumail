<script setup>
import {computed,ref} from 'vue'
import {corrected,preference,remember} from './preferences'
import {extractNotes} from './overview'
import {TextQuote} from 'lucide-vue-next'
const props=defineProps(['mail','fields'])
defineEmits(['quote'])
const notes=computed(()=>corrected(props.mail,props.mail.notes||extractNotes(props.mail)))
const expanded=ref(false)
const visible=computed(()=>{
  const {facts,events=[]}=notes.value
  const all=expanded.value?[...facts,...events.filter(e=>!facts.some(f=>f.text===e.text))]:facts
  return all.filter(f=>!props.fields?.length||props.fields.includes(f.kind)||!['动作','团队动作','风险','进度','变化','时限'].includes(f.kind))
})
</script>
<template>
<section v-if="notes.facts.length" class="mailNotes">
  <div><TextQuote/>{{notes.scene||'邮件速览'}} <small>本机提取 · 点击定位原文</small></div>
  <label v-if="!mail.session&&mail.mailbox&&notes.facts.some(f=>['动作','团队动作','知悉'].includes(f.kind))">
    同邮箱、发件人和主题的动作归属
    <select :value="preference(mail)" @change="remember(mail,$event.target.value)">
      <option value="">自动判断</option><option value="动作">我需回应</option><option>团队动作</option><option>知悉</option>
    </select><small> 仅本机记住，可切回自动判断</small>
  </label>
  <button v-for="(f,i) in visible" :key="i" :class="{risk:f.kind==='风险'}" @click="$emit('quote',f)">
    <b>{{f.kind}}</b><span><small v-if="f.stage||f.actor||f.deadline">{{[f.actor,f.stage,f.deadline].filter(Boolean).join(' · ')}}　</small>{{f.text}}<small v-if="f.subject"> （主题）</small></span>
  </button>
  <button v-if="notes.events?.some(e=>!notes.facts.some(f=>f.text===e.text))" class="source" @click="expanded=!expanded">{{expanded?'收起':'展开更多进展与动作'}}</button>
  <small v-if="notes.limited">正文较长，只提炼了前 64000 字。</small>
  <small v-if="notes.history">仅提炼本次来信，历史引用保留在原文中。</small>
  <p v-if="notes.suggestion"><b>参考判断</b>{{notes.suggestion}}</p>
</section>
</template>
<style scoped>
.mailNotes{font-size:14px;padding:13px 16px;background:var(--surface);border-left:3px solid var(--brand);margin:16px 0;overflow-wrap:anywhere}
.mailNotes>div{display:flex;gap:7px;align-items:center;color:var(--accent);font-weight:600;margin-bottom:5px}
small{color:var(--gray);font-weight:400;font-size:12px}
button{width:100%;padding:5px 0;text-align:left;align-items:baseline;justify-content:start;gap:14px}
button:hover span{text-decoration:underline;text-underline-offset:3px}
b{flex:none;color:var(--accent);font-weight:550;font-size:13px}
.risk b{color:inherit}
p{border-top:1px dashed var(--line);padding-top:10px;margin:8px 0 0;color:var(--gray);font-size:13px}
p b{margin-right:10px;color:inherit}
</style>
