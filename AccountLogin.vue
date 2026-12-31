<script setup>
import {computed,ref,watch,onBeforeUnmount} from 'vue'
import {ShieldCheck,Server,MailCheck,KeyRound,CheckCircle2} from 'lucide-vue-next'
import {providers,serviceFor,smtpEndpoint} from './providers'
import {api} from './local'

const props=defineProps(['status','account'])
const emit=defineEmits(['connected'])
const existing=props.account
const form=ref(),secret=ref(),busy=ref(''),error=ref(''),verified=ref('')
const user=ref(existing?.user||''),manual=ref(existing?.provider||'')
const host=ref(existing?.imap?.host||''),port=ref(existing?.imap?.port||993)
const smtpHost=ref(existing?.smtp?.host||''),smtpPort=ref(existing?.smtp?.port||465)
const remember=ref(!!existing?.remember),manageEnabled=ref(!!existing?.manageEnabled),sendEnabled=ref(!!existing?.sendEnabled)
const provider=computed(()=>manual.value||serviceFor(user.value,props.status.google))
const info=computed(()=>providers[provider.value])
const oauth=computed(()=>info.value?.[1]===null)
const custom=computed(()=>provider.value==='custom')
const outgoing=computed(()=>smtpEndpoint({provider:provider.value,smtpHost:smtpHost.value,smtpPort:smtpPort.value}))
const disabled=computed(()=>!!busy.value||!provider.value||oauth.value&&!props.status[provider.value])
function resetFeedback(){error.value=verified.value=''}
watch(provider,()=>{
  host.value=smtpHost.value=''
  port.value=993
  smtpPort.value=465
  sendEnabled.value=manageEnabled.value=false
})
watch([user,provider,host,port],()=>{
  if(secret.value)secret.value.value=''
  resetFeedback()
})
let alive=true
onBeforeUnmount(()=>{alive=false;if(secret.value)secret.value.value=''})
async function submit(test=false){
  if(disabled.value||!form.value.reportValidity())return
  if(!test&&existing?.remember&&!remember.value&&!confirm('重新登录成功后会从系统钥匙串移除该账号的登录信息，改为临时登录。继续吗？'))return
  const config={provider:provider.value,remember:!test&&remember.value,sendEnabled:sendEnabled.value,
    manageEnabled:manageEnabled.value,reconnectId:existing?.id}
  resetFeedback()
  busy.value=test?'测试连接中…':'登录中…'
  try{
    if(oauth.value){
      const {url}=await api('mail/authorize',config)
      if(alive)location.assign(url)
      return
    }
    if(custom.value)Object.assign(config,{host:host.value,port:port.value,smtpHost:smtpHost.value,smtpPort:smtpPort.value})
    const result=await api(test?'mail/test':'mail/connect',{...config,user:user.value,password:secret.value.value})
    if(!alive)return
    if(test)verified.value=result.message+(existing?'。尚未更新登录。':'。尚未保存账号。')
    else{
      secret.value.value=''
      emit('connected',result.id)
    }
  }catch(e){error.value=e.message}
  finally{busy.value=''}
}
</script>
<template>
<div class="connection">
  <form ref="form" class="setup" @submit.prevent="submit()" @input="resetFeedback" @change="resetFeedback">
    <h2>{{existing?'重新登录':'登录邮箱'}}</h2>
    <fieldset :disabled="!!busy">
      <label v-if="!manual||!oauth||existing">邮箱地址
        <input :required="!oauth" type="email" placeholder="name@example.com" v-model.trim="user" autocomplete="username" :readonly="!!existing" maxlength="254">
      </label>
      <label>邮箱服务商
        <select :value="provider" :disabled="!!existing" @change="manual=$event.target.value">
          <option value="">根据邮箱地址识别，或手动选择</option>
          <option v-for="(p,key) in providers" :key="key" :value="key">{{p[0]}}</option>
        </select>
      </label>
      <template v-if="!oauth">
        <div v-if="custom" class="endpoint">
          <label>IMAP 主机<input required v-model.trim="host" :readonly="!!existing" placeholder="imap.company.com" maxlength="253" spellcheck="false"></label>
          <label>收信端口<select v-model.number="port"><option :value="993">993 · TLS</option><option :value="143">143 · STARTTLS</option></select></label>
        </div>
        <label>应用授权码
          <input ref="secret" type="password" required autocomplete="off" :placeholder="provider?'请输入服务商提供的专用授权码':'请先填写邮箱地址或选择服务商'" :disabled="!provider">
        </label>
      </template>
      <template v-else>
        <p class="muted">前往 {{info[0]}} 授权。{{existing?'请登录上方同一邮箱。':'以服务商确认的账号为准。'}}</p>
        <div v-if="!status[provider]" class="notice">尚未配置 OAuth 应用。请在本机配置 NIUMAIL_{{provider.toUpperCase()}}_CLIENT_ID 并重启服务。<br>回调地址 <code>{{status.redirect}}</code>
          <p v-if="provider==='google'">账号允许应用专用密码时，也可选择 Gmail · 应用专用密码。</p>
        </div>
      </template>
      <label class="remember"><input type="checkbox" v-model="manageEnabled">允许手动同步已读、星标、归档和移动（含已删除），每次操作需确认</label>
      <label class="remember"><input type="checkbox" v-model="sendEnabled">单独开启发信权限，每次发送需确认</label>
      <div v-if="custom&&sendEnabled" class="endpoint">
        <label>SMTP 主机<input required v-model.trim="smtpHost" placeholder="smtp.company.com" maxlength="253" spellcheck="false"></label>
        <label>发信端口<select v-model.number="smtpPort"><option :value="465">465 · TLS</option><option :value="587">587 · STARTTLS</option></select></label>
      </div>
      <p v-if="provider&&!oauth" class="muted destinations">
        授权码将提交给 {{info[1]||host||'指定的收信主机'}}（{{port}}）<template v-if="sendEnabled">和 {{outgoing.host||'指定的发信主机'}}（{{outgoing.port}}）</template>。请核对服务器地址。
      </p>
      <label class="remember"><input type="checkbox" v-model="remember">记住登录 · 使用系统钥匙串</label>
      <p v-if="error" class="risk" role="alert">{{error}}</p>
      <p v-if="verified" class="verified" role="status"><CheckCircle2/>{{verified}}</p>
      <div class="submit">
        <button v-if="!oauth" class="test" type="button" :disabled="disabled" @click="submit(true)"><Server/>测试连接</button>
        <button class="primary" :disabled="disabled">{{busy||(oauth?'前往授权':existing?'更新登录并打开收件箱':'登录并打开收件箱')}}</button>
      </div>
      <p class="muted">{{remember?'授权会保存在系统钥匙串，断开时移除。仅在个人设备上使用。':'临时登录最多保留 1 小时，服务重启后需重新登录。'}}</p>
    </fieldset>
  </form>
  <section class="guide">
    <h3><KeyRound/>{{oauth?'浏览器授权':'如何获取授权码'}}</h3>
    <p>{{oauth?'授权后会检查收件箱访问权限，发信仍需单独确认。':'在服务商网页邮箱的设置中开启 IMAP，生成应用专用授权码。企业邮箱请向管理员确认服务商和服务器地址。'}}</p>
    <h3><MailCheck/>{{oauth?'验证连接':'测试连接'}}</h3>
    <p>{{oauth?'登录后可从账号管理中重新验证收件箱。':'开启发信时会同时验证 SMTP 登录。测试不会下载邮件正文、发送邮件或保存账号。'}}</p>
    <h3><ShieldCheck/>{{manageEnabled?'允许管理原邮箱':'预览保持只读'}}</h3>
    <p>预览不会标为已读。{{manageEnabled?'服务商可能授予更广的读写权限。':'需要操作原邮件时，可在账号管理里重新授权。'}}</p>
  </section>
</div>
</template>
<style scoped>
.connection{display:grid;grid-template-columns:minmax(0,530px) minmax(260px,320px);gap:6%;align-items:start;margin:26px 0}
fieldset{border:0;margin:0;padding:0;min-width:0}
.setup h2{font-size:19px;margin:0 0 16px}
.setup label{display:grid;gap:6px;margin-bottom:15px;font-size:14px;font-weight:500}
.setup input,.setup select{width:100%;padding:11px;border-color:var(--line)}
.setup input:read-only:not([type=checkbox]){background:var(--surface)}
.setup .remember{display:flex;align-items:center;gap:9px;font-weight:400;margin-bottom:11px}
.remember input{width:16px;height:16px;flex:none;margin:0}
.endpoint{display:grid;grid-template-columns:minmax(0,1fr) 155px;gap:10px}
.submit{display:flex;gap:10px;margin:16px 0 10px}
.submit button{min-height:44px;font-size:14px}
.test{color:var(--accent);border:1px solid var(--line);padding:8px 16px}
.primary{flex:1;margin:0}
.notice,.destinations,.guide{background:var(--surface);border-radius:12px;padding:12px;margin:0 0 14px}
.guide{padding:22px}
.guide h3,.verified{display:flex;align-items:center;gap:9px;font-size:15px;margin:0;color:var(--accent)}
.guide p{font-size:14px;color:var(--gray);margin:7px 0 20px;line-height:1.75}
.guide p:last-child{margin-bottom:0}
@container workspace (max-width:740px){.connection{display:block}.guide{margin-top:24px}}
@container workspace (max-width:415px){.endpoint{display:block}.submit{flex-wrap:wrap}.test{padding:8px}.primary{min-width:150px}}
</style>
