<script setup>
import {ref,watch} from 'vue'
import {api} from './local'
import {settings} from './workspace'
import {model,profiles} from './workflow'
const props=defineProps(['body','label','initial','mailbox','questionText'])
defineEmits(['insert'])
const maxTokens=ref(2048),usage=ref('')
const question=ref(props.questionText||''),profile=ref('')
watch(()=>props.questionText,v=>question.value=v||'')
function redact(){
  text.value=text.value.replace(/[\w.+%-]+@[\w.-]+\.\w+/g,'[邮箱]').replace(/1[3-9]\d{9}/g,'[电话]').replace(/(?:\d{1,3}\.){3}\d{1,3}/g,'[IP]')
}
const text=ref(props.body.slice(0,24000)),busy=ref(false),mode=ref(props.initial||'售前摘要'),answer=ref(''),error=ref('')
let generation=0
watch(()=>props.body,value=>{
  generation++
  text.value=value.slice(0,24000)
  usage.value=error.value=answer.value=''
})
async function ask(){
  const request=generation
  const chosen=profiles.find(p=>p.id===profile.value)||model
  const restricted=model.restricted.toLowerCase().split(/[,，\s]+/).filter(Boolean)
  const localOnly=settings.privateAI||[props.mailbox].flat().some(v=>restricted.includes(v?.toLowerCase()))
  if(!confirm('将下方文本提交给 '+chosen.base+' 的 '+chosen.model+' 模型？输出上限 '+maxTokens.value+' tokens。请确认已移除敏感信息。'))return
  busy.value=true
  usage.value=error.value=answer.value=''
  try{
    const result=await api('assistant',{base:chosen.base,model:chosen.model,key:chosen.key,localOnly,maxTokens:maxTokens.value,text:mode.value==='产品问答'?(question.value+'\n'+text.value).slice(0,24000):text.value,mode:mode.value,confirmed:true})
    if(request===generation){
      answer.value=result.output
      usage.value=(result.used===null?'服务商未提供用量':'本次用量 '+result.used+' tokens')+(result.truncated?' · 达到输出上限':'')
    }
  }
  catch(e){if(request===generation)error.value=e.message}
  finally{busy.value=false}
}
</script>
<template>
<details v-if="body" class="ai">
  <summary>{{label||'AI 助手'}}</summary>
  <p class="muted" v-if="!model.model">请先在侧栏「模型设置」配置服务。</p>
  <template v-else>
    <p class="muted">{{model.model}} · 可删改待提交文本，{{body.length>24000?'已截取前 24000 字':'最多 24000 字'}}</p>
    <input v-if="mode==='产品问答'" v-model="question" placeholder="输入要核实的产品问题" maxlength="300">
    <textarea v-model="text" rows="5" maxlength="24000" aria-label="待提交文本"/>
    <div class="actions"><select v-model="mode" aria-label="分析方式"><option>售前摘要</option><option>多封对比</option><option>提取待办</option><option>翻译中文</option><option>回复草稿</option><option>产品问答</option><option>每日晨报</option><option>邮件分类</option></select>
      <select aria-label="使用模型" v-if="profiles.length" v-model="profile"><option value="">默认模型</option><option v-for="p in profiles" :value="p.id">{{p.model}}</option></select>
      <label>输出上限 <select v-model="maxTokens"><option v-for="n in [512,1024,2048,4096]" :value="n">{{n}} tokens</option></select></label>
      <button @click="redact">遮盖邮箱、手机和 IP</button>
      <button class="primary" :disabled="busy||!text.trim()||mode==='产品问答'&&!question.trim()" @click="ask">{{busy?'分析中…':'确认分析'}}</button>
    </div>
    <div class="risk" v-if="error">{{error}}</div>
    <small v-if="usage">{{usage}}</small>
    <pre v-if="answer">模型建议 · 请核对原文

{{answer}}</pre>
    <button v-if="answer&&initial==='回复草稿'" @click="$emit('insert',answer)">替换为草稿</button>
  </template>
</details>
</template>
<style scoped>.ai{margin:16px 0;overflow-wrap:anywhere}summary{cursor:pointer;color:var(--accent)}input{width:100%;padding:10px;border:1px solid var(--line)}textarea{width:100%;margin-top:10px}</style>
