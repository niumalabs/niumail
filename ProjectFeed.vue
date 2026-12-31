<script setup>
import {ref,computed} from 'vue'
import {work,update} from './workflow'
import {projectFeed} from './projects'
const props=defineProps(['scope','search'])
defineEmits(['open'])
const name=ref(''),events=ref([]),message=ref('')
const rows=computed(()=>projectFeed(props.scope,work.projects).filter(g=>[g.project,g.subject,g.type].join(' ').toLowerCase().includes(props.search)))
async function follow(){
  const key=name.value.toLowerCase().trim().replace(/^https:\/\//,'').replace(/\/$/,'')
  if(!/^(github\.com|gitlab\.com|gitee\.com)\/[\w.-]+(?:\/[\w.-]+)+$/.test(key)||key.split('/').some(v=>v==='.'||v==='..')){
    message.value='请填写托管站点和仓库路径，如 github.com/vuejs/core'
    return
  }
  const old=work.projects.find(p=>p.name===key)
  if(await update({op:'project',id:old?.id,item:{name:key,events:events.value}}))message.value='已保存。仅归集连接期间收到的仓库通知。'
}
</script>
<template>
<form class="actions" @submit.prevent="follow">
  <input placeholder="github.com/vuejs/core" v-model="name" required aria-label="仓库地址">
  <label v-for="type in ['Release','PR','Issue','审查','讨论']"><input type="checkbox" v-model="events" :value="type">{{type}}</label>
  <button class="primary">保存订阅</button>
</form>
<p class="muted">不勾选时包含全部类型。按发件域名和主题识别 GitHub、GitLab、Gitee 通知，类型为推测。仅在本机保存匹配的标题与来源。</p>
<p role="status">{{message}}</p>
<div class="actions" v-for="p in work.projects">
  <button @click="name=p.name;events=[...p.events]">{{p.name}}　{{p.events.join(' / ')||'全部'}}</button>
  <button @click="update({op:'project',id:p.id,item:{...p,mute:!p.mute}})">{{p.mute?'解除静音':'静音'}}</button>
  <button @click="update({op:'project',id:p.id,patch:{remove:true}})">取消订阅</button>
</div>
<div v-for="g in rows" :key="g.key" class="event">
  <a :href="g.link" target="_blank" rel="noopener noreferrer">{{g.project}}</a>　<em>{{g.type}}</em>
  <button @click="$emit('open',g.items[0])">{{g.subject}}</button>
  <p class="muted" v-if="g.type==='Release'&&g.items[0].notes?.suggestion">{{g.items[0].notes.facts[0]?.kind}} · {{g.items[0].notes.suggestion}}</p>
  <details v-if="g.items.length>1"><summary>共 {{g.items.length}} 封通知</summary>
    <button v-for="m in g.items" @click="$emit('open',m)">{{m.date}}　{{m.title}}</button>
  </details>
</div>
<p v-if="!rows.length" class="intro">暂无匹配的仓库通知</p>
</template>
<style scoped>
.actions input:first-child{width:auto}.actions>input{flex:1 1 220px}.event{padding:20px 0;border-bottom:1px solid var(--line);overflow-wrap:anywhere}.event button{padding-left:0;text-align:left}a{color:var(--accent)}summary{cursor:pointer}
</style>
