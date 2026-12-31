<script setup>
import {computed,ref,onMounted,nextTick} from 'vue'
import {ArrowUp,ArrowDown,Plus,X,Trash2,EyeOff} from 'lucide-vue-next'
import {download} from './workspace'
import {importCenter,defaultCenter,layouts,presets,validateCenter,matchesEntryFilter} from './intelligence'
import {update,work} from './workflow'

const props=defineProps(['sources','items','initial'])
const emit=defineEmits(['close','saved'])
const modal=ref(),nameField=ref(),saving=ref(false),message=ref('')
const draft=ref(JSON.parse(JSON.stringify(work.center)))
for(const entry of draft.value.entries)entry.fields??=[]
if(draft.value.title==='情报中心')draft.value.title='关注主题'
const current=ref(draft.value.entries.find(e=>e.id===props.initial)||draft.value.entries[0])
const index=computed(()=>draft.value.entries.indexOf(current.value))
const custom=computed(()=>!presets.includes(current.value.id))
const preview=computed(()=>props.items.filter(m=>matchesEntryFilter(current.value,m)&&
  (current.value.layout==='邮件列表'||current.value.layout==='开源动态'||m.items)))
onMounted(()=>modal.value.showModal())
async function add(){
  const entry={id:'topic-'+crypto.randomUUID(),name:'',layout:'邮件列表',visible:true,mailbox:'',sender:'',terms:'',fields:[],any:false,collect:false}
  draft.value.entries.push(entry)
  current.value=entry
  message.value=''
  await nextTick()
  nameField.value.focus()
}
function move(by){
  const from=index.value
  draft.value.entries.splice(from,1)
  draft.value.entries.splice(from+by,0,current.value)
}
function remove(){
  if(!confirm('删除这个栏目？已收集的邮件和周报会保留。'))return
  draft.value.entries.splice(index.value,1)
  current.value=draft.value.entries[0]
}
function reset(){
  if(!confirm('重置默认栏目和排序，并移除自定义栏目？已有邮件和周报会保留，保存后生效。'))return
  draft.value={...defaultCenter(),version:draft.value.version}
  current.value=draft.value.entries[0]
  message.value=''
}
function exportTemplate(){
  try{
    const center=validateCenter(draft.value)
    if(!confirm('将栏目名称、排序、邮箱地址和匹配条件导出到未加密的 JSON 文件？不包含邮件正文。'))return
    download(new Blob([JSON.stringify({format:'NiuMail-Center-1',center},null,2)],{type:'application/json'}),'NiuMail-栏目.json')
  }catch(e){message.value=e.message}
}
const picker=ref()
async function loadTemplate(){
  const file=picker.value.files[0]
  picker.value.value=''
  if(!file)return
  try{
    if(file.size>262144)throw Error('请选择 256 KB 以内的模板')
    const next=importCenter(await file.text(),draft.value.version)
    if(!confirm('用模板替换当前编辑内容？自动收集将关闭。核对并保存设置后生效。'))return
    for(const e of next.entries)e.fields??=[]
    draft.value=next
    current.value=next.entries[0]
    message.value='已加载模板，自动收集已关闭。请核对后保存。'
  }catch{message.value='模板无效，请核对文件内容与大小。'}
}
async function save(){
  if(saving.value)return
  message.value=''
  try{
    const config=validateCenter(draft.value)
    saving.value=true
    if(await update({op:'center',item:{...config,version:draft.value.version}})){
      emit('saved')
      modal.value.close()
    }else message.value=work.error
  }catch(e){message.value=e.message}
  finally{saving.value=false}
}
</script>
<template>
<dialog class="centerEditor" ref="modal" aria-labelledby="centerTitle" @close="emit('close')" @cancel="saving&&$event.preventDefault()">
  <button class="close" aria-label="关闭栏目设置" :disabled="saving" @click="modal.close()"><X/></button>
  <h2 id="centerTitle">自定义关注主题</h2>
  <form @submit.prevent="save">
    <fieldset :disabled="saving">
      <label class="groupTitle">分组名称<input maxlength="16" v-model="draft.title" required></label>
      <div class="editorGrid">
        <div>
          <select class="pickEntry" aria-label="选择栏目" :value="current.id" @change="current=draft.entries.find(e=>e.id===$event.target.value);message=''">
            <option v-for="e in draft.entries" :key="e.id" :value="e.id">{{e.name||'未命名栏目'}}{{e.visible?'':'（已隐藏）'}}</option>
          </select>
          <div class="entries">
            <button type="button" v-for="e in draft.entries" :key="e.id" :class="{active:e===current}" :aria-pressed="e===current" @click="current=e;message=''">
              <span>{{e.name||'未命名栏目'}}</span><EyeOff v-if="!e.visible" aria-label="已隐藏"/>
            </button>
          </div>
          <button type="button" class="add" @click="add"><Plus/>新建栏目</button>
        </div>
        <section>
          <div class="rowHead">
            <label class="check"><input type="checkbox" v-model="current.visible">在侧栏显示</label>
            <button type="button" title="上移" aria-label="上移栏目" :disabled="!index" @click="move(-1)"><ArrowUp/></button>
            <button type="button" title="下移" aria-label="下移栏目" :disabled="index===draft.entries.length-1" @click="move(1)"><ArrowDown/></button>
          </div>
          <label>栏目名称<input ref="nameField" v-model="current.name" maxlength="24" placeholder="例如 客户招标" required></label>
          <template v-if="custom">
            <div class="filters">
              <label>展示方式<select v-model="current.layout" @change="current.collect=false"><option v-for="layout in layouts">{{layout}}</option></select></label>
              <label>限定邮箱<select v-model="current.mailbox"><option value="">不限来源</option><option v-for="source in new Set([...sources,current.mailbox].filter(Boolean))">{{source}}</option></select></label>
            </div>
            <label>发件人包含<input v-model.trim="current.sender" maxlength="254" placeholder="姓名、地址或域名"></label>
            <label>关键词<input v-model.trim="current.terms" maxlength="254" placeholder="空格或逗号分隔"></label>
            <label>排除词<input v-model.trim="current.exclude" maxlength="254" placeholder="包含任一排除词时隐藏"></label>
            <div v-if="current.layout==='邮件列表'">摘录内容 · 留空显示全部
              <div class="buttons"><label class="check" v-for="k in ['动作','团队动作','时限','进度','变化','风险']" :key="k"><input type="checkbox" :value="k" v-model="current.fields">{{k}}</label></div>
            </div>
            <label class="check"><input type="checkbox" v-model="current.any">匹配任一关键词</label>
            <label class="check" v-if="current.layout==='邮件列表'"><input type="checkbox" v-model="current.collect">长期保留匹配的来信标题</label>
            <p class="muted" v-if="current.collect">连接期间按发件人、主题和标签匹配，只保存标题与来源。隐藏栏目时暂停收集。</p>
            <p class="muted" v-if="current.layout==='开源动态'">从已追踪的仓库通知中筛选，保留原有仓库订阅设置。</p>
            <p class="muted" v-else>速览会自动匹配近期来信和本地记录。当前有 {{preview.length}} 条符合条件的记录。</p>
            <button type="button" class="risk" @click="remove"><Trash2/>删除栏目</button>
          </template>
          <p v-else class="muted">默认视图为「{{current.layout}}」。改名和隐藏只影响入口，原有资料和功能会保留。需要筛选特定内容时，可以新建栏目。</p>
        </section>
      </div>
      <div class="saveBar">
        <p v-if="message" role="alert" class="risk">{{message}}</p>
        <div class="buttons">
        <input hidden ref="picker" type="file" accept=".json" aria-label="栏目模板" @change="loadTemplate">
        <button type="button" @click="picker.click()">导入模板</button>
        <button type="button" @click="exportTemplate">导出模板</button>
        <button type="button" @click="reset">恢复默认</button>
        <button type="button" @click="modal.close()">取消</button>
        <button class="primary" :disabled="saving">保存设置</button>
        </div>
      </div>
    </fieldset>
  </form>
</dialog>
</template>
<style scoped>
.centerEditor{width:min(760px,95vw);max-height:90dvh;overflow:auto;padding-bottom:0}
h2{margin-bottom:16px}.pickEntry{display:none}
.filters{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr);gap:12px}
.filters label{min-width:0}
.saveBar{position:sticky;bottom:0;background:white;padding-bottom:16px}
:global(.dark .centerEditor .saveBar){background:#101a29}
fieldset{min-width:0;border:0;margin:0;padding:0}
label{display:grid;gap:5px;font-size:14px;margin-bottom:12px}
input,select{min-width:0;width:100%;margin:0}
.groupTitle,.check,.rowHead,.buttons{display:flex;align-items:center;gap:8px}
.groupTitle input{flex:1}.check{margin:0 auto 8px 0}.check input{width:auto;accent-color:var(--accent)}
.editorGrid{display:grid;grid-template-columns:minmax(155px,34%) minmax(0,1fr);gap:24px;margin:18px 0}
.entries{max-height:43vh;overflow:auto}.entries button{justify-content:space-between;text-align:left;width:100%}
.entries span{overflow-wrap:anywhere}.rowHead button{padding:6px}.rowHead{margin-bottom:10px}
.add{color:var(--accent);margin-top:6px}section{min-width:0}
.muted{line-height:1.55}p{margin:6px 0}.buttons{border-top:1px solid var(--line);padding-top:14px;flex-wrap:wrap}
.buttons :first-child{margin-right:auto}.buttons .primary{margin:0}
@media(max-width:620px){.editorGrid{display:block;margin:10px 0}.editorGrid>div{display:flex;gap:6px;align-items:center;margin-bottom:12px}.entries{display:none}.pickEntry{display:block;flex:1}.add{margin:0;gap:3px;padding:6px}.buttons{gap:2px}.buttons button{padding:8px}.filters{gap:6px;grid-template-columns:repeat(2,minmax(0,1fr))}.filters select{padding-inline:6px}}
</style>
