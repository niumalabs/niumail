<script setup lang="ts">
import {computed,onMounted,ref} from 'vue'
import {digest} from './core/digest'
import TopicDigest from './TopicDigest.vue'
import Assistant from './Assistant.vue'
const props=defineProps<{parts:{sourceName:string;body:string}[];mailbox:string;warnings:string[]}>()
defineEmits(['close'])
const modal=ref<HTMLDialogElement>()
onMounted(()=>modal.value?.showModal())
const summary=computed(()=>digest(props.parts))
const sources=computed(()=>props.parts.map((p,index)=>({...p,index,notes:summary.value.material[index].notes})))
function jump(m:{index:number}){
  const details=modal.value?.querySelectorAll('details.sourceText')[m.index]
  details?.setAttribute('open','')
  details?.scrollIntoView({block:'center'})
}
</script>
<template>
<dialog ref="modal" @close="$emit('close')">
  <button class="close" @click="$emit('close')">关闭</button>
  <h2>所选邮件速览</h2>
  <p class="muted">按来源汇总动作、进度与变化。点击下方原文核实细节。</p>
  <TopicDigest v-if="sources.length>1" :items="sources" title="合并摘要" :compact="true" @open="jump"/>
  <p class="risk" v-for="w in warnings">{{w}}</p>
  <section v-for="(row,i) in summary.material" :key="i">
    <h3>[{{i+1}}] {{row.source}}</h3>
    <p v-for="item in row.notes.facts"><em>{{item.kind}}</em>　{{item.text}}</p>
    <p v-if="row.notes.suggestion" class="muted">参考判断 · {{row.notes.suggestion}}</p>
    <p v-if="!row.notes.facts.length">{{parts[i].body.slice(0,240)}}</p>
    <details class="sourceText"><summary>查看提取原文</summary><pre>{{parts[i].body}}</pre></details>
  </section>
  <p v-if="summary.material.some(row=>row.short)" class="muted">模型材料按来源平均截取，可在提交前修改。</p>
  <Assistant :body="summary.prompt" :mailbox="mailbox" initial="多封对比" label="对比变化与待办"/>
</dialog>
</template>
<style scoped>dialog{width:min(740px,95%)}section{border-top:1px solid var(--line);margin-top:16px}summary{color:var(--accent);cursor:pointer}</style>
