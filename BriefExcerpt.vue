<script setup>
import {computed,ref} from 'vue'
import {Copy,Download,X,FileText} from 'lucide-vue-next'
import {api} from './local'
import {decode} from './workflow'
import {download as saveFile} from './workspace'
import {excerpt,sourceLine} from './weekly'
const props=defineProps(['visible','today','range'])
const dialog=ref(),output=ref(),notice=ref(''),show=ref(false)
const includeMailbox=ref(false),questions=ref(true)
const real=computed(()=>props.visible.filter(c=>c.mail.user))
const chosen=ref(new Set())
const selected=computed(()=>real.value.filter((_,i)=>chosen.value.has(i)))
const missing=computed(()=>selected.value.filter(c=>!sourceLine(c)).length)
const text=computed(()=>excerpt(selected.value,{today:props.today,range:props.range,questions:questions.value,includeMailbox:includeMailbox.value}))
function all(){chosen.value=new Set(real.value.keys())}
function start(){
  all()
  notice.value=''
  includeMailbox.value=false
  questions.value=true
  show.value=true
}
async function copy(){
  try{
    await navigator.clipboard.writeText(text.value)
    notice.value='已复制所选内容'
  }catch{
    output.value.focus()
    output.value.select()
    notice.value='已选中内容，请按 ⌘ C 或 Ctrl C 复制'
  }
}
async function word(){
  try{
    const result=await api('office',{format:'docx',text:text.value})
    saveFile(decode(result.data),'内部摘录-'+props.range.end+'.docx')
  }catch(e){notice.value=e.message}
}
function download(){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([text.value],{type:'text/plain;charset=utf-8'}))
  a.download='产品简报-'+(props.range.start||'全部')+'-'+props.range.end+'.txt'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
</script>
<template>
<button v-if="real.length" class="source" @click="start"><FileText/>生成摘录</button>
<Teleport to="body">
  <dialog v-if="show" :ref="el=>{dialog=el;if(el&&!el.open)el.showModal()}" @close="show=false" aria-label="内部方案摘录" @change="notice=''">
    <button class="close" aria-label="关闭摘录" @click="dialog.close()"><X/></button>
    <h2>内部方案摘录</h2>
    <p class="muted">仅包含筛选后的导入记录。复制或保存前请检查原文中的敏感信息。</p>
    <div class="columns">
      <section>
        <div class="bar">
          <strong>已选 {{selected.length}} / {{real.length}}</strong>
          <button @click="notice='';chosen.size===real.length?chosen.clear():all()">{{chosen.size===real.length?'取消全选':'全选'}}</button>
        </div>
        <div class="picks">
          <label v-for="(c,i) in real" :key="i">
            <input type="checkbox" v-model="chosen" :value="i">
            <span><b>{{c.mail.product}}</b>　{{c.stage}}<small>{{c.mail.date}}　{{c.mail.mailbox||'本地导入'}}</small>{{c.text}}</span>
          </label>
        </div>
        <label><input type="checkbox" v-model="questions">附上向产品经理确认的问题</label>
        <label v-if="real.some(c=>c.mail.mailbox)"><input type="checkbox" v-model="includeMailbox">附上来源邮箱地址</label>
      </section>
      <textarea readonly ref="output" aria-label="摘录预览" :value="text" placeholder="请至少选择一项进展"></textarea>
    </div>
    <p v-if="missing" class="risk">{{missing}} 项未定位到原句，请回查对应周报。</p>
    <div class="bar foot">
      <span role="status">{{notice}}</span>
      <button :disabled="!text" @click="word">保存 Word</button>
      <button :disabled="!text" @click="download"><Download/>保存 TXT</button>
      <button :disabled="!text" class="primary" @click="copy"><Copy/>复制摘录</button>
    </div>
  </dialog>
</Teleport>
</template>
<style scoped>
dialog{width:min(920px,95%);font-size:14px}
dialog p{margin:8px 0 16px}
.columns{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,3fr);gap:22px}
.bar,label{display:flex;gap:8px;align-items:center}
.bar button{color:var(--accent);margin-left:auto}
.picks{max-height:39vh;overflow:auto;overscroll-behavior:contain;border-block:1px solid var(--line);margin-bottom:8px}
label{padding:7px 0;align-items:baseline}
label input{flex:none}
label:hover{background:var(--surface)}
label+label{border-top:1px solid var(--line)}
small{display:block;color:var(--gray);font-size:12px;margin:3px 0}
textarea{margin:0;line-height:1.8;background:var(--surface);min-height:min(44vh,410px);resize:none}
.foot{margin-top:16px;flex-wrap:wrap}
.foot .primary{color:white;margin:0}
.foot span{font-size:13px;color:var(--gray)}
@media(max-width:700px){.columns{display:block}.picks{max-height:24vh}textarea{min-height:180px;height:28vh;margin-top:10px}.foot span{width:100%}}
</style>
