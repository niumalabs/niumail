<script setup>
import {ref,computed} from 'vue'
import {Bell,BellOff} from 'lucide-vue-next'
import {historyOf} from './timeline'
defineEmits(['open','follow'])
const props=defineProps(['initial','lines','scope','search','busy'])
const selected=ref(props.initial)
const line=computed(()=>props.lines.find(l=>l.id===selected.value)||props.lines[0])
const history=computed(()=>historyOf(props.scope,line.value?.id,props.search))
</script>
<template>
<p class="intro">订阅的产品优先显示在今日速览。按日期回看每份周报，点击进展核对原文。</p>
<div v-if="line" class="history">
  <div class="catalog">
    <button v-for="l in lines" :class="{active:l.id===line.id}" @click="selected=l.id">
      <div>{{l.product}} <Bell v-if="l.follow"/></div>
      <div class="muted">{{l.mailbox||'本地导入'}} · {{l.count}} 份周报</div>
    </button>
  </div>
  <div>
    <div class="heading"><h2>{{line.product}}</h2>
      <button :disabled="busy" @click="$emit('follow',line)"><component :is="line.follow?BellOff:Bell"/>{{line.follow?'取消订阅':'订阅产品'}}</button>
    </div>
    <div class="muted">{{line.mailbox||'本地导入'}} · 最近更新 {{line.last}}</div>
    <div class="event" v-for="m in history" :key="m.id">
      <strong>{{m.date}}</strong>
      <div class="muted">{{m.sourceName||m.from}}</div>
      <button v-for="item in m.items" @click="$emit('open',m,item)"><em :class="{ok:item.stage==='已发布'}">{{item.stage}}</em>{{item.text}}</button>
    </div>
    <p v-if="!history.length" class="intro">当前产品无匹配记录，试试其他关键词。</p>
  </div>
</div>
<p class="empty" v-else>当前范围没有产品，请导入周报。</p>
</template>
<style scoped>
.history{display:grid;grid-template-columns:210px minmax(0,1fr);gap:32px;overflow-wrap:anywhere}
.catalog button{display:block;text-align:left;width:100%;margin-bottom:5px}
.catalog svg{width:14px;vertical-align:middle}
.heading{justify-content:space-between}
.heading button,em{flex:none}
.event{margin:24px 0 0 6px;border-left:2px solid var(--tint);padding-left:18px}
.event strong:before{content:'';display:inline-block;background:var(--brand);width:10px;height:10px;border-radius:50%;margin:0 14px 1px -24px}
.event button{justify-content:start;text-align:left;padding:10px 0;width:100%}
@media(max-width:720px){.history{display:block}.catalog{display:flex;overflow:auto;margin-bottom:20px}.catalog button{min-width:160px}.heading h2{font-size:18px}}
</style>
