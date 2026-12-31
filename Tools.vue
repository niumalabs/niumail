<script setup>
import {computed,ref} from 'vue'
import {profiles,work,update,saveFile,decode,model} from './workflow'
import {api} from './local'
import {classify} from './organize'
import Assistant from './Assistant.vue'
const props=defineProps(['page','account','search','scope'])
const matches=computed(()=>props.scope.filter(m=>{
  const result=classify([{...rule.value,enabled:true,action:'关注'}],m)
  return result.priority
}))
const emit=defineEmits(['import'])
const fresh=()=>({sender:'',mailbox:'',subject:'',tag:'',action:'分类',enabled:true})
const rule=ref(fresh()),config=ref({...model}),note=ref(''),preview=ref(),pending=ref(false)
const match=(...terms)=>terms.join(' ').toLowerCase().includes(props.search)
const files=computed(()=>work.files.filter(f=>(!props.account||f.mailbox===props.account)&&match(f.name,f.title,f.mailbox,f.day)))
const rules=computed(()=>work.rules.filter(r=>match(r.tag,r.sender,r.subject,r.action,r.mailbox)))
async function save(){
  if(await update({op:'rule',id:rule.value.id,item:rule.value})){rule.value=fresh();note.value='已保存规则'}
}
function configure(){
  const c=config.value
  localStorage.setItem('ai-restricted',c.restricted||'')
  localStorage.setItem('ai-base',c.base)
  localStorage.setItem('ai-model',c.model)
  Object.assign(model,c)
  note.value='配置已保存。密钥仅在当前页面有效。'
}
async function upload(event){
  pending.value=true
  note.value=''
  try{
    for(const f of Array.from(event.target.files)){
      if(!f.size||f.size>10485760)throw Error(f.name+' 为空或超过 10 MB')
      if(!await saveFile({name:f.name,title:'本地文件'},f))return
    }
    note.value=props.account?'已保存到本机，选择「所有邮箱」可查看本地文件。':'已归档，相同来源的同名同内容文件自动去重'
  }catch(e){note.value=e.message}
  finally{pending.value=false;event.target.value=''}
}
async function use(f,download){
  pending.value=true
  note.value=''
  preview.value=null
  try{
    const {data}=await api('files?id='+f.id,{})
    const blob=decode(data)
    if(download){
      const a=document.createElement('a')
      a.href=URL.createObjectURL(blob)
      a.download=f.name
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),60000)
    }else{
      const result=await api('parse?name='+encodeURIComponent(f.name),blob)
      for(const part of result.parts){part.mailbox=f.mailbox;part.date||=f.day}
      preview.value={...result,file:f,body:result.parts.map(p=>p.body).join('\n\n')}
    }
  }catch(e){note.value=e.message}
  finally{pending.value=false}
}
function remove(f){
  if(confirm('仅删除本地归档的 '+f.name+'？')){preview.value=null;update({op:'deleteFile',id:f.id})}
}
</script>
<template>
<section class="utilities">
<p role="status" v-if="note">{{note}}</p>
<template v-if="page==='分类规则'">
<p class="muted">条件同时满足时生效。发件人与主题按包含匹配，账号填完整邮箱。标签可叠加，关注与静音按列表从上到下取首条。</p>
<form @submit.prevent="save">
  <label>账号<input placeholder="所有邮箱" type="email" v-model.trim="rule.mailbox"></label>
  <label>发件人<input placeholder="邮箱或域名" v-model.trim="rule.sender"></label>
  <label>主题包含<input placeholder="例如 产品周报" v-model.trim="rule.subject"></label>
  <label>分类标签<input v-model.trim="rule.tag" maxlength="32" placeholder="例如 产品情报" :required="rule.action==='分类'"></label>
  <label>自动操作<select v-model="rule.action"><option>分类</option><option>关注</option><option>静音</option><option>待处理</option></select></label>
  <label v-if="rule.sender"><input type="checkbox" v-model="rule.exact"> 精确匹配发件人</label>
  <div class="wide" v-if="rule.sender||rule.mailbox||rule.subject">本地工作台匹配 {{matches.length}} 项
    <div v-for="m in matches.slice(0,3)" class="muted">{{m.from}} · {{m.title}}</div>
  </div>
  <button class="primary">{{rule.id?'保存修改':'添加规则'}}</button><button type="button" v-if="rule.id" @click="rule=fresh()">取消修改</button>
</form>
<p class="muted">关注与待处理会在查询和后台检查时保存命中的收件箱标题及发件人。停用后保留已建记录。静音隐藏收件箱中的匹配邮件并停止新邮件提醒。</p>
<div class="entry" v-for="r in rules" :key="r.id">
 <div><strong>{{[r.action,r.tag].filter(Boolean).join(' · ')}}</strong><p class="muted">{{[r.mailbox||'全部账号',r.sender,r.subject].filter(Boolean).join(' / ')}}</p></div>
 <button @click="update({op:'rule',id:r.id,item:{...r,enabled:!r.enabled}})">{{r.enabled?'停用':'启用'}}</button>
 <button @click="rule={...r};note=''">编辑</button><button @click="update({op:'deleteRule',id:r.id});rule=fresh()">删除</button>
</div>
</template>
<template v-else-if="page==='附件中心'">
  <p class="muted">本机归档 · {{files.length}} 个文件 · 单个上限 10 MB · 未加密。可在邮件预览中保存附件，或直接导入本地文件。</p>
  <input type="file" multiple :disabled="pending" @change="upload" aria-label="归档文件">
  <div v-if="preview" class="viewer">
    <button class="close" @click="preview=null">关闭</button><strong>{{preview.file.name}}</strong>
    <p class="risk" v-for="w in preview.warnings">{{w}}</p>
    <pre>{{preview.body}}</pre>
    <Assistant :mailbox="preview.file.mailbox" :key="preview.file.id" :body="preview.body"/>
    <button class="primary" @click="emit('import',preview)">提炼为周报</button>
  </div>
  <div class="entry" v-for="f in files" :key="f.id">
    <div><strong>{{f.name}}</strong><p class="muted">{{f.day}} · {{Math.ceil(f.size/1024)}} KB · {{f.mailbox||'本地导入'}} · {{f.title}}</p></div>
    <button :disabled="pending" @click="use(f,false)">预览</button><button :disabled="pending" @click="use(f,true)">下载</button><button :disabled="pending" @click="remove(f)">移除</button>
  </div>
</template>
<template v-else>
<p class="muted">支持 OpenAI 兼容接口。默认不发送邮件，每次分析前可编辑文本并确认目标。修改地址时需重新输入密钥。</p>
<form @submit.prevent="configure">
  <label class="wide">服务地址<input type="url" required v-model.trim="config.base" @input="config.key='';note=''" placeholder="http://127.0.0.1:11434/v1"></label>
  <label>模型名称<input required v-model.trim="config.model" placeholder="服务中的模型 ID"></label>
  <label>API 密钥<input v-model.trim="config.key" type="password" autocomplete="off" placeholder="本地模型可留空"></label>
  <label class="wide">仅限本机模型的来源邮箱（逗号分隔）<input v-model.trim="config.restricted"></label>
  <button type="button" v-if="config.model&&config.base" @click="profiles.push({...config,id:crypto.randomUUID()});note='已添加到本次会话的可选模型'">添加会话模型</button>
  <button class="primary">保存配置</button>
  <button type="button" @click="profiles.splice(0);model.key=config.key='';note='密钥已清除'">清除密钥</button>
</form>
<Assistant v-if="model.model" :key="model.base+model.model" body="连接测试。请只回复连接成功。"/>
</template>
</section>
</template>
<style scoped>
.utilities{overflow-wrap:anywhere}.utilities form,.viewer{margin:18px 0;padding:20px;background:var(--surface);border-radius:14px}
form{display:flex;flex-wrap:wrap;align-items:end;gap:16px}label{flex:1 1 190px;font-size:14px}.wide{flex-basis:100%}
input:not([type=checkbox]),select{display:block;width:100%;background:white;border:1px solid var(--line);padding:10px;margin-top:6px;border-radius:8px}
.entry{display:flex;flex-wrap:wrap;align-items:center;padding:18px 0;border-bottom:1px solid var(--line)}.entry div{flex:1 1 240px}.entry button{color:var(--accent)}.viewer{position:relative}.viewer pre{max-height:320px;overflow:auto;white-space:pre-wrap}
</style>
