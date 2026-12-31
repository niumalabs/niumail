<script setup>
import {computed,onMounted,onUnmounted,ref} from 'vue'
import {ListChecks,Link2,TextCursorInput} from 'lucide-vue-next'
import {localSource,useDesk} from './useDesk'
import {refOf,sameBox} from './briefing'
import {timePhrase,resolveDay,kindOf,trimText,sensitive} from './executive'
const props=defineProps(['mail','attachments'])
const desk=useDesk(),root=ref(),selection=ref()
const source=computed(()=>localSource(props.mail))
const existing=computed(()=>desk.views.value.filter(t=>sameBox(t,source.value)))
const followed=computed(()=>existing.value.filter(t=>t.origin.id===source.value.id))
const choices=computed(()=>desk.suggest(source.value).filter(p=>!followed.value.some(t=>t.origin.start===p.origin.start)))
const picks=computed(()=>choices.value.filter(p=>['decision','reply','mine','wait'].includes(p.role)))
function capture(){
  const m=source.value,range=window.getSelection()
  if(!root.value||!m||!range?.rangeCount||range.isCollapsed){selection.value=null;return}
  const r=range.getRangeAt(0)
  const node=r.commonAncestorContainer
  const pre=(node.nodeType===1?node:node.parentElement)?.closest('pre[data-evidence]')
  if(!pre||pre.dataset.evidence!==m.id||!root.value.parentElement.contains(pre)){selection.value=null;return}
  const part=r.cloneRange()
  part.selectNodeContents(pre)
  part.setEnd(r.startContainer,r.startOffset)
  const original=r.toString(),quote=original.trim().slice(0,1000)
  if(!quote){selection.value=null;return}
  const start=part.toString().length+original.indexOf(quote)
  const due=timePhrase(quote),attachment=pre.dataset.attachment||''
  const data={quote,start,attachment,sensitive:sensitive([m.title,m.body,attachment,quote].join('\n')),due,dueDay:resolveDay(due,m.date),role:'wait',reason:'本人圈选原句',
    label:trimText(quote,48),topic:m.title,kind:kindOf(quote),expected:trimText(quote,160)}
  selection.value={...data,origin:refOf(m,data),box:m.box,mailbox:m.mailbox}
}
onMounted(()=>document.addEventListener('selectionchange',capture))
onUnmounted(()=>document.removeEventListener('selectionchange',capture))
function prepare(link){
  const items=selection.value?[selection.value]:link?desk.suggest(source.value):picks.value.length?picks.value:choices.value
  desk.prepare(source.value,items,link)
}
</script>
<template>
<div v-if="source&&(source.body||attachments)" ref="root" class="followLine" :class="{chosen:selection}" @mousedown.prevent>
  <button v-if="selection||source.body&&choices.length" @click="prepare(false)" class="trackAction">
    <TextCursorInput v-if="selection"/><ListChecks v-else/>
    {{selection?'跟进选中原句':picks.length>1?'跟进这 '+picks.length+' 项':'跟进这项'}}
  </button>
  <button v-if="followed.length" @click="desk.detail(followed[0])">查看跟进 {{followed.length}}</button>
  <button v-if="existing.length&&(selection||source.body&&desk.suggest(source).length)" @click="prepare(true)"><Link2/>关联已有事项</button>
  <small>{{selection?'已选 '+selection.quote.length+' 字'+(selection.quote.length===1000?'（上限 1000 字）':''):'可圈选下方正文或附件原句'}}</small>
</div>
</template>
<style scoped>
.followLine{display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin:8px 0;font-size:13px}
button{color:var(--accent);padding:6px 9px;gap:5px}.trackAction{background:var(--tint);font-weight:550}
small{color:var(--gray);font-size:12px}.chosen{position:sticky;top:0;z-index:2;background:var(--surface);padding:5px;border-radius:9px}
svg{width:16px;height:16px}
</style>
