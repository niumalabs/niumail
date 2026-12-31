<script setup>
import {ref,computed,onMounted,onUnmounted,watch,shallowRef} from 'vue'
import {X,Send} from 'lucide-vue-next'
import {api} from './local'
import {composer,defaultSender} from './workspace'
import {update,work} from './workflow'
import Assistant from './Assistant.vue'
const modal=ref(),draft=ref({...composer.data}),accounts=ref([]),id=ref(''),note=ref(''),busy=ref(false),dirty=ref(false),submitted=ref(false)
const account=computed(()=>accounts.value.find(a=>a.id===id.value))
const signature=computed(()=>work.signatures.find(s=>s.mailbox===account.value?.user?.toLowerCase())?.body)
function insertSignature(){
  draft.value.body=[draft.value.body,signature.value].filter(Boolean).join('\n\n')
  dirty.value=true
}
onMounted(async()=>{
  modal.value.showModal()
  try{
    accounts.value=(await api('mail/status',{})).accounts
    const match=accounts.value.filter(a=>a.user===draft.value.mailbox&&(!draft.value.box||a.box===draft.value.box))
    if(match.length===1){id.value=match[0].id;draft.value.box=match[0].box}
    else if(!draft.value.mailbox&&!draft.value.id&&defaultSender.value){
      const preferred=accounts.value.find(a=>a.box===defaultSender.value&&a.sendEnabled)
      if(preferred){
        id.value=preferred.id
        draft.value.mailbox=preferred.user
        draft.value.box=preferred.box
      }
    }
  }catch(e){note.value=e.message}
})
const files=shallowRef([]),key=crypto.randomUUID()
draft.value.pending=[...(draft.value.pending||[])]
let timer,writing=Promise.resolve(true)
function persist(){
  const item={...draft.value,key,pending:[...draft.value.pending,...files.value.map(f=>f.name)]}
  writing=writing.then(async()=>{
    item.expected=draft.value.revision||''
    const ok=await update({op:'draft',id:draft.value.id,item})
    if(ok){
      draft.value.id??=key
      draft.value.revision=work.drafts.find(d=>d.id===draft.value.id)?.revision
    }
    note.value=ok?'已自动保存到本机 · 附件仅记录文件名':work.error
    return ok
  })
  return writing
}
function schedule(){
  if(submitted.value||busy.value||draft.value.delivery)return
  dirty.value=true
  clearTimeout(timer)
  timer=setTimeout(persist,1000)
}
watch(()=>[draft.value.to,draft.value.cc,draft.value.bcc,draft.value.title,draft.value.body,draft.value.pending.join('|'),files.value],schedule)
function onLeave(){if(dirty.value&&!busy.value&&!submitted.value){clearTimeout(timer);persist()}}
window.addEventListener('pagehide',onLeave)
onUnmounted(()=>{clearTimeout(timer);window.removeEventListener('pagehide',onLeave)})
function attach(event){
  const next=[...files.value,...event.target.files]
  event.target.value=''
  if(next.length>10||next.some(f=>!f.size||f.name.length>200)||next.reduce((n,f)=>n+f.size,0)>8388608){note.value='请选择非空附件，最多 10 件、合计 8 MB';return}
  files.value=next
  const names=next.map(f=>f.name)
  draft.value.pending=draft.value.pending.filter(n=>{
    const i=names.indexOf(n)
    if(i<0)return true
    names.splice(i,1)
    return false
  })
}
function encode(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve({name:file.name,data:reader.result.split(',')[1]})
    reader.onerror=()=>reject(Error('附件读取失败，请重新选择'))
    reader.readAsDataURL(file)
  })
}
function close(){
  if(busy.value)return
  if(dirty.value&&!submitted.value)return save()
  composer.data=null
}
async function save(){
  if(busy.value)return
  busy.value=true
  clearTimeout(timer)
  if(await persist())composer.data=null
  busy.value=false
}
async function release(){
  const d=draft.value
  if(!d.delivery||!confirm('我已经核对原邮箱和已接受的收件人。解除保护后可以重新编辑，重复发送可能造成重复投递。'))return
  if(await update({op:'draft',id:d.id,patch:{release:d.delivery.id}})){
    draft.value={...work.drafts.find(x=>x.id===d.id)}
    note.value='请核对收件人与附件后再发送。'
  }else note.value=work.error
}
async function send(){
  const a=account.value
  if(!a?.sendEnabled||busy.value||submitted.value||draft.value.delivery)return
  if(draft.value.pending.length||draft.value.body?.length>60000||draft.value.box!==a.box)return
  if(draft.value.matterIds?.length&&!confirm((draft.value.purpose==='outside'?'这是对外草稿，请核对适用范围、承诺和附件。':'这是内部跟进稿，请确认所有收件人均可查看本内容。')+'\n已核对正文和收件人，继续发送确认？'))return
  if(!confirm('确认实际发送邮件？\n发件人 '+a.user+'\n收件人 '+draft.value.to+'\n抄送 '+(draft.value.cc||'无')+'\n密送 '+(draft.value.bcc||'无')+'\n主题 '+draft.value.title+'\n附件 '+(files.value.map(f=>f.name).join('、')||'无')))return
  busy.value=true
  try{
    clearTimeout(timer)
    if(!await persist())return
    const attachments=await Promise.all(files.value.map(encode))
    const {accepted,rejected,settled}=await api('mail/send',{...draft.value,draftId:draft.value.id,attachments,id:a.id,from:a.user,confirm:true})
    submitted.value=true
    dirty.value=false
    note.value='服务商已接受 '+accepted.join('、')
    if(rejected?.length)note.value+='。未接受 '+rejected.join('、')+'，请单独处理。'
    else if(!settled&&draft.value.id&&!await update({op:'draft',id:draft.value.id,patch:{remove:true}}))note.value+='。旧草稿未清除，请勿重复发送。'
    if(settled)await update()
  }catch(e){
    note.value=e.message
    if(await update()){
      const saved=work.drafts.find(d=>d.id===draft.value.id)
      if(saved?.delivery||!saved){
        dirty.value=false
        submitted.value=true
        note.value+=' 请核对原邮箱和本地草稿，避免重复发送。'
      }
    }else{
      submitted.value=true
      dirty.value=false
      note.value+=' 无法确认发送状态，请先在原邮箱核对。'
    }
  }
  finally{busy.value=false}
}
</script>
<template>
<dialog ref="modal" @cancel.prevent="close">
  <button class="close" aria-label="关闭写信" @click="close"><X/></button>
  <h2>写邮件</h2>
  <p v-if="draft.matterIds?.length" class="muted">{{draft.purpose==='outside'?'对外沟通稿 · 已排除原文、抄送和附件，请重新核对适用范围与收件人。':'内部跟进稿 · 请核对收件人，勿将内部意见直接向外发送。'}}关联 {{draft.matterIds.length}} 项，已锁定来源邮箱。</p>
  <div v-if="draft.delivery" class="risk" role="status">
    {{draft.delivery.state==='partial'?'部分收件人已接受，已从草稿移除这些地址。':'上一次发送结果未确认，请先核对原邮箱。'}}
    <p v-if="draft.delivery.accepted?.length">已接受 · {{draft.delivery.accepted.join('、')}}</p>
    <button @click="release">核对后继续编辑</button>
  </div>
  <form @submit.prevent="send"  @input="dirty=true">
    <fieldset :disabled="busy||submitted||!!draft.delivery">
      <label>发件账号<select :disabled="!!draft.matterIds?.length" v-model="id" @change="schedule();draft.mailbox=account?.user||'';draft.box=account?.box||''"><option value="">选择已连接邮箱</option><option v-for="a in accounts" :value="a.id">{{a.user}} · {{a.sendEnabled?'可发送':'未开启发信'}}</option></select></label>
      <small v-if="draft.matterIds?.length&&!id">请先重新连接原邮箱并开启发信权限。</small>
      <label>收件人<input required list="contacts" v-model.trim="draft.to" placeholder="多个地址用逗号分开" maxlength="1000"></label>
      <label>抄送<input list="contacts" v-model.trim="draft.cc" maxlength="1000"></label>
      <label>密送<input list="contacts" v-model.trim="draft.bcc" maxlength="1000"></label>
      <label>附件<input type="file" multiple @change="attach"></label>
      <small>最多 10 件，共 8 MB。草稿仅保留文件名，重新打开时需重选附件。</small>
      <div v-for="(f,i) in files">{{f.name}} <button type="button" @click="files=files.filter((_,k)=>k!==i)">移除</button></div>
      <div class="risk" v-for="(n,i) in draft.pending">需重新选择 · {{n}} <button type="button" @click="draft.pending.splice(i,1)">不再附带</button></div>
      <datalist id="contacts"><option v-for="c in work.contacts" :key="c.id" :value="c.email">{{c.name}}</option></datalist>
      <label>主题<input required v-model.trim="draft.title" maxlength="500"></label>
      <textarea required aria-label="邮件正文" rows="10" v-model="draft.body" maxlength="60000"/>
      <button v-if="signature" type="button" :disabled="draft.body?.endsWith(signature)" @click="insertSignature">插入此邮箱签名</button>
      <p class="muted">编辑后自动保存草稿，关闭写信将保留更改。发送需在连接时单独开启权限。SMTP 不自动写入已发送文件夹。</p>
      <p v-if="draft.body?.length>60000" class="risk">引用原文后超过 6 万字，请删减后保存或发送。</p>
      <div class="actions"><button type="button" @click="save">保存本地草稿</button><button class="primary" :disabled="!account?.sendEnabled||!!draft.pending.length"><Send/>确认发送</button></div>
    </fieldset>
  </form>
  <p role="status">{{busy?'处理中…':note}}</p>
  <Assistant v-if="!submitted&&!draft.delivery" :body="draft.body" label="AI 润色或起草回复" initial="回复草稿" :mailbox="[draft.mailbox,composer.data.mailbox,draft.originalMailbox]" @insert="draft.body=$event.slice(0,60000);dirty=true"/>
</dialog>
</template>
<style scoped>
dialog{width:min(740px,95%)}fieldset{border:none;margin:0;padding:0;min-width:0}
label{display:grid;grid-template-columns:76px minmax(0,1fr);align-items:center;margin:12px 0;font-size:14px}
input{border:1px solid var(--line);border-radius:8px;padding:9px}
</style>
