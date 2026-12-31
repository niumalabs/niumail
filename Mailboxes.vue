<script setup>
import {ref,computed,onMounted,onUnmounted,watch} from 'vue'
import {Unplug,Settings,RefreshCw,Plus,Mail,ShieldCheck,ChevronRight} from 'lucide-vue-next'
import {allowAlerts} from './morning'
import {webmail,settings,setPreference,defaultSender,setDefaultSender} from './workspace'
import {providers,defaultBox} from './providers'
import AccountLogin from './AccountLogin.vue'
import InboxView from './InboxView.vue'
import PendingReports from './PendingReports.vue'
defineProps(['revision'])
import ReportQueue from './ReportQueue.vue'
import {api} from './local'

const status=defineModel('status',{required:true})
const id=defineModel('selected',{required:true})
const emit=defineEmits(['import'])
const connected=computed(()=>status.value.accounts)
const active=computed(()=>connected.value.find(a=>a.id===id.value))
const reconnect=computed(()=>connected.value.find(a=>id.value==='reconnect:'+a.id))
const adding=computed(()=>id.value==='add'||!!reconnect.value)
const managing=computed(()=>id.value==='manage')
const previousId=ref(''),prefs=ref(null),busy=ref(''),error=ref(status.value.error||''),message=ref('')
const request=(action,body={})=>api('mail/'+action,body)
const time=value=>new Date(value).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})
const access=a=>a.manageEnabled?(a.sendEnabled?'收发与管理':'收信与管理'):(a.sendEnabled?'收发邮件':'只读收信')
function latest(a){
  if((a.inboxStatus?.time||0)>(a.connection?.time||0)){
    if(a.inboxStatus.ok&&a.connection?.ok===false&&a.smtp)return a.connection
    return a.inboxStatus
  }
  return a.connection
}
function edit(a){
  prefs.value=prefs.value?.id===a.id?null:{id:a.id,alias:a.alias||'',rank:a.rank??50,color:a.color||'#2059ce'}
}
function back(){
  const previous=previousId.value
  id.value=previous==='manage'||reconnect.value?'manage':connected.value.some(a=>a.id===previous)?previous:defaultBox(connected.value)
}
watch(id,(next,prev)=>{
  if(next==='add'||next==='manage')previousId.value=prev
  prefs.value=null
  message.value=error.value=''
  if(next==='manage')refresh()
})
let poll,alive=true,revision=0
async function refresh(chosen){
  const version=++revision,selected=id.value
  try{
    const result=await request('status')
    if(!alive||version!==revision)return
    status.value=result
    if(result.error)error.value=result.error
    if(selected!==id.value)return
    if(chosen&&result.accounts.some(a=>a.id===chosen))id.value=chosen
    else if(managing.value||id.value==='add')return
    else if(!result.accounts.some(a=>a.id===selected||'reconnect:'+a.id===selected))
      id.value=defaultBox(result.accounts)
  }catch(e){if(version===revision)error.value=e.message}
}
onMounted(()=>{
  if(managing.value)refresh()
  poll=setInterval(()=>{if(!busy.value&&!adding.value&&!prefs.value)refresh()},60000)
})
onUnmounted(()=>{alive=false;clearInterval(poll)})
async function run(label,task){
  if(busy.value)return
  revision++
  busy.value=label
  error.value=message.value=''
  try{await task()}catch(e){error.value=e.message}
  finally{busy.value=''}
}
function savePrefs(){
  const data={...prefs.value}
  run('正在保存…',async()=>{
    await request('preferences',data)
    prefs.value=null
    await refresh()
    message.value='账号设置已保存'
  })
}
function test(a){
  run('正在测试 '+a.user+'…',async()=>{
    try{
      const result=await request('test',{id:a.id})
      message.value=a.user+' · '+result.message
    }finally{await refresh()}
  })
}
function diagnose(a){
  run('只读检查收件箱、已发送和已授权的发信连接…',async()=>{
    try{
      await request('diagnose',{id:a.id})
    }finally{await refresh()}
  })
}
function testNotification(){
  run('正在检查系统通知权限…',async()=>{
    if(!await allowAlerts())throw Error('请在系统设置中允许 NiuMail 通知。')
    await window.webkit.messageHandlers.niu.postMessage({op:'testNotification'})
    message.value='已安排 10 秒后显示测试通知。可以关闭窗口观察提醒，请保持应用运行。'
  })
}
function background(a){
  run('更新新信提醒…',async()=>{
    if(!a.background&&!await allowAlerts())throw Error('系统未允许通知，请在系统设置中检查 NiuMail 的通知权限。')
    await request('background',{id:a.id,enabled:!a.background})
    await refresh()
    message.value=a.background?'已停止后台提醒':'已开启后台提醒，关闭窗口仍可接收通知。'
  })
}
function probe(a,send){
  if(send&&!confirm('将用当前账号给自己发送一封真实的收发测试邮件。\n发件人和唯一收件人均为 '+a.user+'\n不含附件及业务内容。确认发送？'))return
  run(send?'正在向本人发送自测邮件…':'检查自测邮件是否到达…',async()=>{
    try{await request(send?'probeSend':'probeCheck',{id:a.id,mailbox:a.user,confirm:send})}
    finally{await refresh()}
  })
}
function disconnect(a){
  if(!confirm('从本机移除 '+a.user+'？将断开连接、停用自动归集、清除缓存和保存的登录信息。原邮箱邮件、已导入的周报、待核对材料和草稿会保留。'))return
  run('正在断开…',async()=>{
    await request('disconnect',{id:a.id})
    if(defaultSender.value===a.box)setDefaultSender('')
    prefs.value=null
    await refresh()
    message.value=a.user+' 已从本机移除'
  })
}
</script>
<template>
<div class="mailbox">
  <div v-if="managing" class="managerHead">
    <h2>账号管理 <span class="muted">{{connected.length}} 个邮箱</span></h2>
    <button v-if="status.desktopAlerts" :disabled="!!busy" @click="testNotification">测试系统通知</button>
    <button v-if="connected.length" @click="back">返回收件箱</button>
    <button class="primary" @click="id='add'"><Plus/>添加邮箱</button>
  </div>
  <div class="actions switcher" v-else-if="connected.length">
    <select v-model="id" aria-label="当前邮箱" :disabled="!!busy">
      <option v-if="adding" disabled :value="id">{{reconnect?'重新登录':'添加邮箱'}}</option>
      <option v-if="connected.length>1" value="all">统一收件箱 · {{connected.length}} 个账号</option>
      <option v-for="a in connected" :key="a.id" :value="a.id">{{a.alias||a.user}} · {{providers[a.provider][0]}}</option>
    </select>
    <button v-if="adding" @click="back">{{reconnect||previousId==='manage'?'返回账号管理':'返回收件箱'}}</button>
    <template v-else>
      <button @click="id='manage'"><Settings/>账号管理</button>
      <button v-if="active" @click="edit(active)">账号设置</button>
      <button class="paneToggle" :class="{active:settings.pane}" @click="setPreference('pane',!settings.pane)">阅读窗格</button>
      <button v-if="active" :disabled="!!busy" @click="disconnect(active)"><Unplug/>断开</button>
    </template>
  </div>
  <p v-if="busy||message" role="status" class="muted">{{busy||message}}</p>
  <p v-if="error" role="alert" class="risk">{{error}}</p>
  <form v-if="prefs" class="prefs actions" @submit.prevent="savePrefs">
    <strong>{{connected.find(a=>a.id===prefs.id)?.user}}</strong>
    <input aria-label="账号别名" v-model.trim="prefs.alias" placeholder="账号别名" maxlength="50">
    <label>顺序 <input type="number" min="0" max="100" v-model.number="prefs.rank"></label>
    <input aria-label="账号颜色" type="color" v-model="prefs.color">
    <button :disabled="!!busy" class="primary">保存账号设置</button>
    <button type="button" @click="prefs=null">取消</button>
  </form>
  <section v-if="managing" class="manager">
    <p v-if="!connected.length" class="empty"><Mail/>尚未连接邮箱。添加后即可在这里检查连接或更新授权。</p>
    <section v-for="a in connected" :key="a.id" class="connectionRow" :aria-label="a.user">
      <div class="identity">
        <i class="acct" :style="{background:a.color||'var(--brand)'}"></i>
        <button class="open" @click="id=a.id">{{a.alias||a.user}}<ChevronRight/></button>
        <span v-if="a.alias" class="muted">{{a.user}}</span>
        <span v-if="a.box&&a.box===defaultSender&&a.sendEnabled" class="default">默认发件</span>
        <span class="health" :class="{failed:latest(a)?.ok===false,ok:latest(a)?.ok}">
          {{latest(a)?.ok===false?'连接异常':latest(a)?.ok?'最近检查正常':'待验证'}}
        </span>
      </div>
      <p class="muted">{{providers[a.provider][0]}} · {{access(a)}} · {{a.remember?'已记住登录':'临时登录至 '+time(a.expires)}}{{a.cache?' · 已开启缓存':''}}</p>
      <p v-if="a.imap" class="muted">IMAP　{{a.imap.host}}:{{a.imap.port}}<template v-if="a.smtp">　 SMTP　{{a.smtp.host}}:{{a.smtp.port}}</template></p>
      <p v-else-if="['google','microsoft'].includes(a.provider)" class="muted">OAuth 授权 · {{a.provider==='google'?'Gmail API':'Microsoft Graph'}}</p>
      <p v-if="latest(a)" :class="latest(a).ok?'muted':'risk'">{{time(latest(a).time)}}　{{latest(a).message}}</p>
      <p v-if="a.scanError" class="risk">{{a.scanError}}</p>
      <div class="actions">
        <button :disabled="!!busy" @click="test(a)"><ShieldCheck/>测试连接</button>
        <button :disabled="!!busy" @click="diagnose(a)">收发自检</button>
        <button v-if="status.desktopAlerts" :aria-pressed="!!a.background" :disabled="!!busy" @click="background(a)">{{a.background?'关闭后台提醒':'开启后台提醒'}}</button>
        <button :disabled="!!busy" @click="id='reconnect:'+a.id"><RefreshCw/>重新登录</button>
        <button :disabled="!!busy" @click="edit(a)">账号设置</button>
        <button v-if="a.sendEnabled&&a.box" @click="setDefaultSender(defaultSender===a.box?'':a.box)">{{defaultSender===a.box?'取消默认发件':'设为默认发件'}}</button>
        <button :disabled="!!busy" class="remove" @click="disconnect(a)">移除账号</button>
      </div>
      <p v-if="a.background" class="muted">每分钟检查新信，静音规则生效，通知仅显示数量。{{a.remember?'应用退出后停止，重启后恢复。':'临时登录结束即停止。'}}</p>
      <div v-if="a.diagnostics||a.probe" class="checks">
        <strong>收发自检</strong>
        <p v-for="f in a.diagnostics?.folders" :class="{risk:!f.ok}">{{f.folder==='inbox'?'收件箱':'已发送'}} · {{f.ok?'可读取，近 7 天 '+f.count+(f.more?'+':'')+' 封':f.error}} · {{f.ms}} ms</p>
        <p v-if="a.smtp&&a.connection?.ok">SMTP 登录验证通过</p>
        <p v-if="a.restored">已从钥匙串恢复 · {{time(a.restored)}}</p>
        <p v-if="a.renewed">最近授权续期 · {{time(a.renewed)}}</p>
        <p class="muted">{{a.sendEnabled?'以上检查不投递邮件。可单独向本人发信验证实际到达。':'当前未开启发信权限。'}}</p>
        <p v-if="a.probe" role="status">{{a.probe.state==='received'?'已在收件箱找到自测邮件 · '+time(a.probe.received):a.probe.state==='accepted'?'服务商已接受，尚未核实到达':'服务商未确认，请先检查原邮箱，勿直接重发'}}<br>{{a.probe.title}}</p>
        <div class="actions" v-if="a.sendEnabled">
          <button v-if="!a.probe||Date.now()-a.probe.started>=600000" :disabled="!!busy" @click="probe(a,true)">向本人发送测试邮件</button>
          <button v-if="a.probe&&a.probe.state!=='received'" :disabled="!!busy" @click="probe(a,false)">检查是否到达</button>
        </div>
      </div>
    </section>
    <p v-if="connected.length" class="muted">更换授权码、调整发信或管理权限，请选择「重新登录」。更新失败时保留原连接。测试连接不会发送邮件。</p>
  </section>
  <AccountLogin v-else-if="adding" :key="id" :status="status" :account="reconnect" @connected="refresh"/>
  <template v-else>
    <template v-for="a in connected"><p class="risk" v-if="a.scanError">{{a.user}} · {{a.scanError}}</p></template>
    <template v-if="active">
      <p class="muted"><i class="acct" :style="{background:active.color||'var(--brand)'}"></i>{{active.user}} · {{access(active)}} · {{active.remember?'已记住登录':'临时连接至 '+time(active.expires)}}　{{active.cache?'后台缓存已开':''}} {{active.checked?'最近检查 '+time(active.checked):''}}
        <a v-if="webmail[active.provider]" :href="webmail[active.provider]" target="_blank" rel="noopener noreferrer">打开原邮箱</a>
      </p>
      <ReportQueue :key="id" :account="active" @import="data=>emit('import',data)"/>
    </template>
    <PendingReports v-if="id==='all'" :accounts="connected" :revision="revision" @import="data=>emit('import',data)"/>
    <InboxView v-if="active||id==='all'" @reconnect="value=>id='reconnect:'+value" :key="id" :unified="id==='all'" :accounts="active?[active]:connected" @import="data=>emit('import',data)"/>
  </template>
</div>
</template>
<style scoped>
.checks{padding:14px 16px;background:var(--surface);border-radius:10px;font-size:13px;overflow-wrap:anywhere}.checks p{line-height:1.55;margin:5px 0}
.mailbox{margin-top:20px;overflow-wrap:anywhere}
.mailbox p{margin:12px 0}
.acct{display:inline-block;width:9px;height:9px;flex:none;border-radius:50%;margin-right:6px}
.prefs{padding:14px;background:var(--surface);border-radius:12px}
.prefs input{width:auto;max-width:100%}.prefs input[type=color]{padding:2px;width:36px;height:34px}
.switcher select{min-width:0;max-width:100%}
.manager,.managerHead{max-width:940px}
.managerHead,.identity{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.managerHead h2{font-size:18px;margin:0 auto 0 0}
.managerHead h2 span{margin-left:6px}
.managerHead button{font-size:14px}.managerHead .primary{margin:0}
.connectionRow{padding:22px 0;border-bottom:1px solid var(--line)}
.connectionRow p{margin:6px 0}
.identity{gap:6px}.identity .acct{margin:0}
.open{font-weight:600;font-size:16px;padding:0;gap:4px;text-align:left;overflow-wrap:anywhere}
.open svg{color:var(--gray);width:16px}
.health,.default{font-size:12px;padding:3px 8px;border-radius:6px;color:var(--gray);background:var(--surface)}
.default{color:var(--accent);background:var(--tint)}
.health{margin-left:auto}.health.ok{color:#137958;background:#e8f7f1}.health.failed{color:#ac3b17;background:#fff1eb}
.manager .actions button{font-size:13px;border-color:var(--line)}.manager .actions svg{width:16px;height:16px}
.remove{margin-left:auto;color:var(--gray)}
@media(max-width:1079px){.paneToggle{display:none}}
@container workspace (max-width:600px){
  .switcher select{flex:1;min-width:110px;width:0}
  .switcher button,.manager .actions button{font-size:13px;padding:8px 6px;gap:4px}
  .switcher button svg{display:none}
  .remove{margin-left:0}.managerHead h2{width:100%}.managerHead .primary{margin-left:auto}
}
</style>
