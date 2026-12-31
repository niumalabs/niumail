<script setup>
import {computed,ref} from 'vue'
import {settings} from './workspace'
import {focusItems} from './morning'
import Assistant from './Assistant.vue'
const props=defineProps(['scope','summary','today','now','subscriptions'])
defineEmits(['open'])
const expanded=ref(false)
const feed=computed(()=>focusItems(props))
const text=computed(()=>feed.value.map(r=>r.label+' '+r.text).join('\n'))
</script>
<template>
<section v-if="settings.morning&&feed.length" class="morning">
<button class="toggle" :aria-expanded="expanded" @click="expanded=!expanded"><strong>重点摘录</strong> {{feed.length}} 项关注 <span>{{expanded?'收起':'展开'}}</span></button>
<template v-if="expanded">
<button class="alertRow" v-for="r in feed" :key="r.id" @click="$emit('open',r.mail,r.item)"><strong>{{r.label}}</strong>{{r.text}}</button>
<Assistant :mailbox="feed.map(r=>r.mail.mailbox)" :body="text" label="整理晨报" initial="每日晨报"/>
</template>
</section>
</template>
<style scoped>
.morning{background:var(--surface);padding:8px 14px;border-radius:12px;margin-bottom:14px;overflow-wrap:anywhere}
section:has(.alertRow){max-height:340px;overflow-y:auto}button{justify-content:start;text-align:left;width:100%;padding:8px 0;font-size:14px}button:hover{color:var(--accent)}.toggle span{margin-left:auto;color:var(--accent)}.alertRow strong{flex:none;max-width:32%;color:var(--accent)}
</style>
