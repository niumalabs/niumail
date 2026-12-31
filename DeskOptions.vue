<script setup>
import {computed,ref,watch} from 'vue'
import {deskPref,useDesk} from './useDesk'
import {update,work} from './workflow'
import {settings,digestAt,setPreference,setDigestAt} from './workspace'
import {allowAlerts} from './morning'
const d=useDesk(),{accounts,account,batches,sentBatches,working,views}=d
const options=computed(()=>accounts.value.filter(a=>!account.value||a.user===account.value))
const box=ref(options.value.some(a=>a.box===d.popup.value.box)?d.popup.value.box:options.value[0]?.box||'')
const selected=computed(()=>options.value.find(a=>a.box===box.value))
const form=ref({}),time=ref(digestAt.value),enabled=ref(settings.alerts),notice=ref('')
watch(box,()=>{form.value={sent:false,aliases:'',...deskPref(box.value)};notice.value=''},{immediate:true})
const batch=a=>batches.value.find(b=>b.id===a.id)
const sent=a=>sentBatches.value.find(b=>b.box===a.box)
const excluded=computed(()=>new Set(views.value.filter(t=>(!account.value||account.value===t.mailbox)&&!options.value.some(a=>a.box===t.box)).map(t=>t.mailbox)))
function coverage(a){
  const b=batch(a)
  if(!b)return '本次未读取'
  const headers=b.rows.filter(m=>!m.body).length
  const clipped=b.rows.filter(m=>m.clipped).length
  const files=b.rows.filter(m=>m.unknown||m.attachmentCount).length
  return [b.rows.length+' 封',headers?headers+' 封仅标题':'',clipped?clipped+' 封正文节选':'',files?files+' 封附件未读':'',b.more?'还有更早来信':'',b.error].filter(Boolean).join(' · ')
}
async function save(){
  working.value=true
  try{
    if(enabled.value&&!settings.alerts&&!await allowAlerts()){notice.value='未获得系统通知权限，仍可在速览中查看。';enabled.value=false}
    setDigestAt(time.value)
    setPreference('alerts',enabled.value)
    const a=selected.value
    if(a){
      if(!await update({op:'desk',item:{...form.value,box:a.box,mailbox:a.user}})){
        d.message.value=work.error
        await update()
        return
      }
      form.value={...deskPref(a.box)}
    }
    notice.value=notice.value||'已保存，按当前邮箱单独生效。'
  }finally{working.value=false}
}
</script>
<template>
<h2>速览设置与覆盖范围</h2>
<form @submit.prevent="save" @input="notice=''">
  <template v-if="selected">
    <label>邮箱<select v-model="box"><option v-for="a in options" :value="a.box" :key="a.box">{{a.alias||a.user}} · {{a.provider}} · {{a.box.slice(0,6)}}</option></select></label>
    <div class="line">
      <label>邮件里别人怎么称呼我<input v-model.trim="form.aliases" placeholder="姓名或称呼，用逗号分隔" maxlength="300"></label>
      <small>仅用于本邮箱的点名识别。请避免填写「领导」等通用称呼。</small>
    </div>
    <div class="line">
      <label class="inlineCheck"><input type="checkbox" v-model="form.sent">核对这个邮箱的已发送，识别我答应的事情</label>
      <small>只读近 31 天最新 20 封正文节选，不含附件。开启后从本机发信且服务商全部接受时，明确的本人承诺会记入本地跟进。关闭后不再读取，已保存的记录保留。</small>
    </div>
  </template>
  <h3>本机通知</h3>
  <label class="inlineCheck"><input type="checkbox" v-model="enabled">到期与关注事项通知，仅显示数量</label>
  <label v-if="enabled">每日汇总时间<input type="time" v-model="time" required></label>
  <p class="deskHint">应用运行时每天汇总一次。到期的本人决策、承诺和需要复查的冲突单独提醒。同一事项没有新事实时不重复催促。</p>
  <div class="bar"><span role="status">{{notice}}</span><button class="primary" :disabled="working">保存设置</button></div>
</form>
<h3>本次依据</h3>
<small>收件箱覆盖近 31 天已加载的来信和本地记录，速览不主动下载附件。未读到结果不代表线下未完成。</small>
<div class="line" v-for="a in options" :key="a.box">
  <strong>{{a.user}} · {{a.provider}}</strong>
  <p>收件箱　{{coverage(a)}}</p>
  <p>已发送　{{!sent(a)?'未开启':sent(a).loading?'读取中':sent(a).error||sent(a).rows.length+' 封，'+(sent(a).skipped||0)+' 封正文或身份待核'}}</p>
</div>
<p v-if="!options.length" class="deskHint">没有连接的邮箱，只能核对已在本机保存的记录。</p>
<p v-for="m in excluded" class="deskHint">{{m}} · 有本地跟进，部分来源未连接或为本地导入。</p>
</template>
