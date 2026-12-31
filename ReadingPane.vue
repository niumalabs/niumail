<script setup>
import {ref,watch,computed,nextTick} from 'vue'
import {ChevronUp,ChevronDown,Maximize2} from 'lucide-vue-next'
import MailNotes from './MailNotes.vue'
import FollowEntry from './FollowEntry.vue'
const props=defineProps(['rows','selected','fields'])
const emit=defineEmits(['open','select'])
const index=computed(()=>Math.max(0,props.rows.findIndex(m=>m.id===props.selected)))
const mail=computed(()=>props.rows[index.value])
const hit=ref(),root=ref()
watch(mail,()=>{hit.value=null;if(root.value)root.value.scrollTop=0})
async function locate(f){
  hit.value=f
  await nextTick()
  root.value.querySelector(f.subject?'h2':'mark')?.scrollIntoView({block:'nearest'})
}
const source=computed(()=>{
  const text=mail.value?.notes.fresh||mail.value?.body||'',f=hit.value
  if(!f||f.subject)return [text,'','']
  const quote=f.source||f.text
  const pos=f.start??text.indexOf(quote)
  return pos<0||text.slice(pos,pos+quote.length)!==quote?[text,'','']:[text.slice(0,pos),quote,text.slice(pos+quote.length)]
})
</script>
<template>
<section v-if="mail" class="quickRead" ref="root">
  <div class="actions">
    <button :disabled="!index" aria-label="阅读上一封" @click="$emit('select',rows[index-1].id)"><ChevronUp/></button>
    {{index+1}} / {{rows.length}}
    <button :disabled="index===rows.length-1" aria-label="阅读下一封" @click="$emit('select',rows[index+1].id)"><ChevronDown/></button>
    <button class="source" @click="$emit('open',mail)"><Maximize2/>打开原邮件</button>
  </div>
  <h2 :class="{subjectQuote:hit?.subject}">{{mail.title}}</h2>
  <small>{{mail.from}} · {{mail.date}} · {{mail.mailbox}}</small>
  <FollowEntry :key="mail.id" :mail="mail"/>
  <MailNotes :key="mail.id" :mail="mail" :fields="fields" @quote="locate"/>
  <small v-if="mail.clipped||!mail.body||mail.attachmentCount">仅展示已读到的内容，可打开原邮件查看详情。</small>
  <pre :data-evidence="mail.id">{{source[0]}}<mark v-if="source[1]">{{source[1]}}</mark>{{source[2]}}</pre>
</section>
</template>
<style scoped>
.quickRead{position:sticky;top:calc(var(--bar) + 12px);border-left:1px solid var(--line);padding:0 12px 12px 22px;max-height:calc(100vh - var(--bar) - 28px);overflow:auto;overflow-wrap:anywhere;min-width:0}
.actions,small{color:var(--gray);font-size:13px}.actions{margin:0;gap:6px}.source{margin-left:auto}
h2{font-size:18px;margin:12px 0 5px}pre{white-space:pre-wrap;font:inherit;line-height:1.8}
</style>
