<script setup>
import {computed,ref} from 'vue'
import {ChevronRight} from 'lucide-vue-next'
import {reportKey} from './timeline'
import {dateKey, stages} from './mail'
import {extractReport, attributes} from './report'

const props=defineProps(['mails','existing'])
const emit=defineEmits(['save'])
const today=dateKey()
const draft=ref({product:'',body:'',date:today})
const review=ref(false), items=ref([]), message=ref(''), duplicates=ref(0)
if(props.existing){
  draft.value={...props.existing}
  items.value=props.existing.items.map(i=>({...i}))
  review.value=true
}
const kept=computed(()=>items.value.filter(i=>!i.skip))
const unclear=computed(()=>kept.value.filter(i=>i.stage==='待核实').length)
function submit(){
  const d=draft.value
  message.value=''
  if(!d.product.trim()||!d.date||d.date>today){message.value='请核对产品名称和日期。';return}
  if(props.mails.some(m=>m.user&&m.id!==d.id&&reportKey(m)===reportKey(d))){
    message.value='这份周报已经导入。可在原文中修改提炼结果。'
    return
  }
  if(!review.value){
    const result=extractReport(d.body)
    if(!result.items.length){message.value='未找到进展正文，请补充具体内容。';return}
    items.value=result.items
    duplicates.value=result.duplicates
    review.value=true
    return
  }
  if(!kept.value.length)return
  emit('save',{...d,items:kept.value.map(i=>({...i,...attributes(i.text)}))})
}
</script>
<template>
<form @submit.prevent="submit">
<h2>{{review?'核对售前简报':'导入产品周报'}}</h2>
<template v-if="!review">
<p class="muted">粘贴一个产品的周报，本机按句提取进展、版本和售前关注点。请使用脱敏文本。</p>
<input required placeholder="产品名称" v-model.trim="draft.product" maxlength="60">
<div class="actions"><input aria-label="周报日期" required type="date" v-model="draft.date" :max="today"></div>
<textarea required rows="9" maxlength="50000" v-model="draft.body" placeholder="粘贴周报正文，可包含段落标题、编号和列表"></textarea>
</template>
<template v-else>
<p class="muted">{{draft.product}} · 保留 {{kept.length}} 项 · 待核实 {{unclear}} 项<template v-if="duplicates"> · 合并 {{duplicates}} 条重复内容</template><br>阶段由本地规则建议。核对原句后可改写摘要、调整阶段或取消勾选。只有手动选择「已发布」才会计入发布数。</p>
<div class="actions" v-if="existing">
  <input required aria-label="产品名称" v-model.trim="draft.product" maxlength="80">
  <input required aria-label="周报日期" v-model="draft.date" type="date" :max="today">
</div>
<details class="original"><summary>查看完整周报</summary><pre>{{draft.body}}</pre></details>
<div v-for="(item,index) in items" :key="index" class="verify">
  <div class="checkline">
    <label><input type="checkbox" :checked="!item.skip" @change="item.skip=!$event.target.checked"> 保留</label>
    <strong>{{attributes(item.text).tags.join(' · ')||'其他进展'}}</strong>
    <select aria-label="阶段" v-model="item.stage" :disabled="item.skip"><option v-for="s in stages">{{s}}</option></select>
  </div>
  <textarea v-if="!item.skip" aria-label="摘要" required rows="2" v-model.trim="item.text"></textarea>
  <div class="muted">{{item.context}} {{item.source||item.text}}</div>
  <div v-if="item.reason" :class="item.releaseHint?'hint':'muted'">{{item.reason}}</div>
</div>
</template>
<p role="alert" v-if="message">{{message}}</p>
<div class="actions">

<button v-if="review&&!existing" type="button" @click="review=false">返回重新提炼</button>
<button class="primary" :disabled="review?(!kept.length||kept.some(i=>!i.text.trim())):(!draft.body.trim()||!draft.product)">{{review?'保存到简报':'自动提炼'}}<ChevronRight/></button>
</div>
</form>
</template>
<style scoped>
.verify{display:grid;gap:6px;padding:16px 0}
.checkline{display:flex;gap:10px;align-items:center;font-size:13px}
.checkline label,.checkline select{flex:none}
input[type=checkbox]{accent-color:var(--accent)}
textarea{margin-top:4px;line-height:1.6}
.hint,summary{color:var(--accent);font-size:14px}
summary{cursor:pointer}
.hint{font-weight:600}
.actions:last-child{position:sticky;bottom:-24px;background:white;padding:10px 0}
[role=alert]{color:#a0381c;margin:8px 0}
</style>
