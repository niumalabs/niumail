<script setup lang="ts">
import {reactive,ref} from 'vue'
import {useWork} from './core/store'
import {update} from './workflow'
import type {Contact,Signature} from './core/records'
const work=useWork()
const blank=()=>({id:'',name:'',email:'',body:'',mailbox:''})
const form=reactive(blank())
const mode=ref<'contact'|'signature'>('contact')
const busy=ref(false),message=ref('')
function edit(item?:Contact|Signature){
  Object.assign(form,blank(),item)
  message.value=''
}
async function save(remove=''){
  if(busy.value||remove&&!confirm('从本机删除这条记录？'))return
  busy.value=true
  const ok=await update({op:mode.value,item:{...form},id:remove||form.id,patch:{remove:!!remove}})
  if(ok)edit()
  message.value=ok?(remove?'已删除':'已保存'):work.error
  busy.value=false
}
</script>
<template>
<section>
  <h2>联系人与签名</h2>
  <div class="tabs">
    <button :disabled="busy" :class="{chosen:mode==='contact'}" @click="mode='contact';edit()">本地联系人</button>
    <button :disabled="busy" :class="{chosen:mode==='signature'}" @click="mode='signature';edit()">邮箱签名</button>
  </div>
  <form @submit.prevent="save()">
    <template v-if="mode==='contact'">
      <input required v-model="form.name" maxlength="80" placeholder="联系人姓名" aria-label="联系人姓名">
      <input required type="email" v-model="form.email" placeholder="联系人邮箱" aria-label="联系人邮箱">
    </template>
    <template v-else>
      <input required type="email" v-model="form.mailbox" placeholder="发件邮箱" aria-label="签名所属邮箱">
      <textarea required v-model="form.body" maxlength="3000" rows="3" placeholder="纯文本签名" aria-label="纯文本签名"/>
    </template>
    <button :disabled="busy" class="primary">{{form.id?'更新':'添加'}}{{mode==='contact'?'联系人':'签名'}}</button>
    <button v-if="form.id" :disabled="busy" type="button" @click="edit()">取消编辑</button>
  </form>
  <p role="status">{{message}}</p>
  <div class="actions" v-for="item in mode==='contact'?work.contacts:work.signatures" :key="item.id">
    <button :disabled="busy" @click="edit(item)">{{'email' in item?item.name+' · '+item.email:item.mailbox}}</button>
    <button :disabled="busy" @click="save(item.id)">删除</button>
  </div>
</section>
</template>
<style scoped>
form{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:12px 0}
input,textarea{flex:1;min-width:min(200px,100%);padding:9px;border:1px solid var(--line);border-radius:8px}
</style>
