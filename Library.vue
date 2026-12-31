<script setup>
import {actionRuleCount,resetActions} from './preferences'
import AddressBook from './AddressBook.vue'
import {useDesk} from './useDesk'
const desk=useDesk()
import {ref,onMounted} from 'vue'
import {api} from './local'
import {homeOrderSettings,changeSection,download,settings,setPreference} from './workspace'
import {dateKey} from './mail'
import {work,update} from './workflow'
import {allowAlerts} from './morning'
import Trial from './Trial.vue'
defineProps(['encrypted','today'])
defineEmits(['draft'])
const stats=ref({}),password=ref(''),busy=ref(false),notice=ref(''),file=ref(null),data=ref(''),review=ref()
const label={compact:'紧凑邮件列表',summaries:'自动提炼近期来信正文（仅在本机，关闭后只读取标题）',dark:'深色模式',pane:'宽屏阅读窗格',alerts:'到期与关注事项通知',excerpts:'列表显示提炼结果（关闭后显示正文开头）',privateAI:'仅允许本机模型'}
const request=(op,body={})=>api('library',{op,...body})
async function toggle(key,value){
  if(key==='alerts'&&value&&!await allowAlerts()){
    notice.value='未获得系统通知权限，仍可在重点摘录中查看提醒。'
    return
  }
  setPreference(key,value)
}
async function run(op){
  if(busy.value)return
  busy.value=true
  notice.value=''
  try{
    if(op==='backup'){
      const result=await request(op,{password:password.value})
      download(new Blob([result.data],{type:'application/octet-stream'}),'NiuMail-'+dateKey()+'.nmbackup')
      password.value=''
    }else if(op==='startBackup'){
      if(!confirm('立即写入加密备份，并在本地服务运行期间每 24 小时备份一次？密码仅留在本次服务内存中，历史文件不会自动删除。'))return
      await request(op,{confirm:true,password:password.value})
      password.value=''
      notice.value='首次备份成功，本次服务运行期间已开启自动备份。'
    }else if(op==='stopBackup'){
      await request(op)
      notice.value='已停止自动备份，已有备份文件保留。'
    }else if(op==='preview'){
      if(!file.value||file.value.size>128*1024*1024)throw Error('请选择 128 MB 以内的备份')
      data.value=await file.value.text()
      review.value=await request(op,{data:data.value,password:password.value})
    }else if(op==='restore'){
      if(!review.value||!confirm('确认合并？已有同标识记录优先保留，完成后刷新页面。'))return
      await request(op,{data:data.value,password:password.value})
      location.reload()
    }else if(op==='index'){
      const {ok,failed}=await request(op)
      notice.value='已索引 '+ok+' 个附件，未能提取 '+failed+' 个。'
    }else if(op==='clear'&&confirm('清除所有账号的邮件缓存和附件索引？已归档文件、待办、周报不受影响。'))await request(op,{confirm:true})
    stats.value=await request('stats')
  }catch(e){notice.value=e.message}
  finally{busy.value=false}
}
onMounted(()=>run('stats'))
</script>
<template>
<section class="library">
<h2>使用偏好</h2>
<div class="options">
  <label v-for="(text,key) in label"><input type="checkbox" :checked="settings[key]" @change="toggle(key,$event.target.checked);$event.target.checked=settings[key]"> {{text}}</label>
</div>
<button v-if="actionRuleCount" @click="resetActions">清除本机动作归属偏好（{{actionRuleCount}} 条）</button>
<h2>今日速览</h2>
<button class="source" @click="desk.panel('settings')">速览设置与覆盖范围</button>
<div class="actions" v-for="(entry,i) in homeOrderSettings" :key="entry.name">
  <label><input type="checkbox" :checked="entry.visible" @change="changeSection(i,0)"> {{entry.name}}</label>
  <button :disabled="!i" @click="changeSection(i,-1)">上移</button>
  <button :disabled="i===homeOrderSettings.length-1" @click="changeSection(i,1)">下移</button>
</div>
<h2>本机数据</h2>
<p>{{stats.reports}} 份周报　{{stats.pending}} 份待核对　{{stats.cached}} 封缓存（含 {{stats.bodies}} 封正文）</p>
<p>{{stats.files}} 个附件，占 {{((stats.bytes||0)/1048576).toFixed(2)}} MB　已索引 {{stats.indexed}} 个</p>
<p class="muted">附件索引会在本机保留可提取的前 20 万字，供全局搜索。{{encrypted?'正在使用独立加密工作区。':'数据库和缓存未加密。'}}</p>
<div class="actions"><button :disabled="busy" @click="run('index')">建立附件索引</button><button :disabled="busy" @click="run('clear')">清理缓存与索引</button></div>
<h2>加密备份与合并恢复</h2>
<p class="muted">包含已保存周报、订阅、待办、跟进事项与关联原句、本人意见、规则、关注清单、联系人、签名、本地草稿和归档附件。排除授权、已发送读取开关、个人称呼、模型配置、栏目设置、待核对队列、浏览器偏好及缓存。恢复的草稿与跟进项解除关联。恢复后新增规则停用，新增项目静音。「等回复」会在对应邮箱连接后继续跟进。忘记密码无法恢复。</p>
<form @submit.prevent><fieldset :disabled="busy">
  <label>备份密码 <input type="password" v-model="password" placeholder="至少 12 个字符" autocomplete="new-password" @input="review=null"></label>
  <button :disabled="password.length<12" class="primary" @click="run('backup')">导出加密备份</button>
  <template v-if="stats.automatic?.available">
    <div class="muted">本次服务运行期间每天备份到 {{stats.automatic.directory}}，历史文件需自行管理。
      <p v-if="stats.automatic.last">最近成功 {{new Date(stats.automatic.last).toLocaleString()}}</p>
      <span class="risk">{{stats.automatic.error}}</span>
    </div>
    <button v-if="stats.automatic.active" @click="run('stopBackup')">停止自动备份</button>
    <button v-else :disabled="password.length<12" @click="run('startBackup')">开启每日备份</button>
  </template>
  <input type="file" aria-label="备份文件"  accept=".nmbackup" @change="file=$event.target.files[0];review=null">
  <button :disabled="!file||password.length<12" @click="run('preview')">预览恢复</button>
  <template v-if="review"><p>将新增 {{review.reports}} 份周报、{{review.records}} 条记录、{{review.files}} 个附件，跳过 {{review.skipped}} 条重复记录。</p><button @click="run('restore')">合并并刷新</button></template>
</fieldset></form>
<p role="status">{{busy?'正在处理…':notice}}</p>
<AddressBook/>
<h2>本地草稿</h2>
<p v-if="!work.drafts.length" class="muted">暂无草稿</p>
<div class="actions" v-for="d in work.drafts"><span class="risk" v-if="d.delivery">{{d.delivery.state==='partial'?'部分接受':'发送待核对'}}</span><button @click="$emit('draft',d)">{{d.title||'无主题'}} · {{d.to||'未填写收件人'}}</button><button @click="update({op:'draft',id:d.id,patch:{remove:true}})">删除草稿</button></div>
<Trial :today="today"/>
</section>
</template>
<style scoped>
.library{max-width:820px;overflow-wrap:anywhere}.library h2{margin:26px 0 12px;font-size:18px}.options{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}.library p{margin:8px 0}
fieldset{min-width:0;padding:0;margin:15px 0;border:0;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px;align-items:center}fieldset input{max-width:100%}input[type=password],fieldset button{border:1px solid var(--line);border-radius:8px;padding:9px}
@media(max-width:620px){fieldset{display:flex;align-items:start;flex-direction:column}}
</style>
