<script setup>
import {computed,ref} from 'vue'
import {useDesk} from './useDesk'
import {sameBox} from './briefing'
import MatterFields from './MatterFields.vue'
import {roles} from './executive'
const d=useDesk(),{working}=d
const {mail,items,link,direction}=d.popup.value
const rows=ref(items.map(i=>({...i,selected:true})))
const topic=ref((items[0].topic||mail.title).slice(0,200))
const links=computed(()=>d.views.value.filter(t=>sameBox(mail,t)))
const source=ref(0),target=ref(''),type=ref('answer')
const count=computed(()=>rows.value.filter(t=>t.selected).length)
const tip=t=>d.tip(mail,t)
async function commit(){
  if(!link)return d.create(rows.value.filter(t=>t.selected).map(t=>({...t,topic:topic.value})),direction)
  const t=links.value.find(t=>t.id===target.value)
  if(t&&await d.action(t,'link',{source:rows.value[source.value].origin,type:type.value}))
    d.detail(d.views.value.find(v=>v.id===t.id))
}
</script>
<template>
<div class="eyebrow">{{mail.mailbox}} · {{mail.date}} · {{mail.from}}</div>
<h2>{{link?'把原句关联到已有事项':'确认要跟进的结果'}}</h2>
<form @submit.prevent="commit">
  <template v-if="link">
    <label class="line">选择事项<select v-model="target" required><option value="">同邮箱的跟进项</option><option v-for="t in links" :key="t.id" :value="t.id">{{t.topic}} · {{t.label}}</option></select></label>
    <label v-if="rows.length>1">选择依据<select v-model="source"><option v-for="(t,i) in rows" :key="i" :value="i">{{t.quote.slice(0,60)}}</option></select></label>
    <blockquote>{{rows[source].origin.quote}}</blockquote>
    <label>这句话说明了什么<select v-model="type"><option value="answer">有答复，需核对</option><option value="promise">对方承诺</option><option value="progress">有进展</option><option value="reported">报告完成</option><option value="conflict">说法有变</option><option value="receipt">只收到回信</option></select></label>
    <p class="deskHint">只记录选定的原句。关联后仍需本人核实才能结案。</p>
  </template>
  <template v-else>
    <p v-if="direction" class="deskHint">已选「{{direction}}」。保存跟进后，再由你核对并记录意见。</p>
    <label>议题<input v-model.trim="topic" required maxlength="200"></label>
    <div class="line" v-for="(t,i) in rows" :key="i">
      <label v-if="rows.length>1" class="inlineCheck"><input type="checkbox" v-model="t.selected">{{t.label}} · {{t.due||'原文未写明时限'}}</label>
      <template v-if="t.selected">
        <blockquote>{{t.origin.quote}}</blockquote>
        <div class="deskHint">{{t.reason}} {{t.origin.attachment}} {{t.origin.page}}</div>
        <button class="quiet accent" v-if="tip(t)" type="button" @click="t.role=tip(t).role">{{tip(t).reason}} · 采用「{{roles[tip(t).role]}}」</button>
        <MatterFields :form="t" compact/>
        <label v-if="t.origin.attachment">页码或位置<input v-model.trim="t.origin.page" maxlength="64" placeholder="可选，如第 3 页"></label>
      </template>
    </div>
    <p class="deskHint">仅在本机保存原句、相关时间和你的记录。后续会对照同邮箱已读取的来信保留关联摘录，不修改原邮件。只记下意见不会发信。</p>
  </template>
  <div class="bar">
    <button type="button" @click="d.close">取消</button>
    <button class="primary" :disabled="working||!count">{{link?'确认关联':'保存 '+count+' 项跟进'}}</button>
  </div>
</form>
</template>
