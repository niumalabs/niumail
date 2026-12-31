<script setup>
import {computed,ref,watch} from 'vue'
import {trialClock as clock,startTrial} from './trialClock'
import {dateKey} from './mail'
import {trialSummary,validReview,benchmark,fields,deskMeasures,deskMistakes,deskReviewSummary,validDeskReview} from './trial'
import {download} from './workspace'
const props=defineProps(['today'])
const key='nm-trial-v1'
const row=ref(clock.draft||{day:props.today||dateKey()}),notice=ref(''),report=ref(),warning=ref('')
watch(()=>clock.field,field=>{if(!field&&clock.draft)row.value=clock.draft})
function load(){
  try{return JSON.parse(localStorage.getItem(key)||'[]').filter(r=>validReview(r))}catch{return []}
}
const days=ref(load())
const comparison=computed(()=>deskReviewSummary(days.value))
const stats=computed(()=>trialSummary(days.value,props.today))
function write(next){
  try{
    localStorage.setItem(key,JSON.stringify(next))
    days.value=next
    clock.draft=null
    notice.value='已更新本机记录'
  }catch{notice.value='本机存储不可用，记录未保存'}
}
function save(){
  if(!validDeskReview(row.value)){notice.value='请核对每项用时和四类错误。用时为 1 至 86400 秒。';return}
  if(!validReview(row.value,props.today)){notice.value='请填写真实对照数据，漏报不能超过对照邮件数，每项用时不超过一天。';return}
  const rest=days.value.filter(r=>r.day!==row.value.day)
  if(rest.length!==days.value.length&&!confirm('更新这一天的对照记录？'))return
  write([...rest,{...row.value}].sort((a,b)=>b.day.localeCompare(a.day)))
}
function remove(day){
  if(confirm('删除这一天的试用记录？'))write(days.value.filter(r=>r.day!==day))
}
async function check(file){
  report.value=null
  warning.value=''
  if(!file)return
  try{
    if(file.size>2*1024*1024)throw Error('请选择 2 MB 以内的脱敏 JSON 文件')
    report.value=benchmark(JSON.parse(await file.text()))
  }catch(e){warning.value=e instanceof SyntaxError?'JSON 格式无效':e.message}
}
function output(){
  download(new Blob([JSON.stringify({days:days.value,summary:stats.value,executive:comparison.value,benchmark:report.value},null,2)],{type:'application/json'}),'NiuMail-试用记录-'+dateKey()+'.json')
}
</script>
<template>
<details class="trial">
  <summary>试用与核对 · 最长连续 {{stats.longest}} 天</summary>
  <p>连续 7 天对照原邮箱，按天记录同一批邮件的处理情况。仅保存在当前浏览器，不含邮件内容。</p>
  <div class="actions" v-if="row.day===today&&!clock.field">
    <button @click="startTrial('original',row)">原邮箱计时</button>
    <button @click="startTrial('actual',row)">工作台计时</button>
  </div>
  <p v-if="row.day===today">可切换页面对照相同邮件。计时含切换和离开时间，可暂停，结束后按分钟四舍五入。手动核对后再保存，刷新将丢失未保存的计时。</p>
  <form @submit.prevent="save">
    <fieldset :disabled="!!clock.field">
    <label>对照日期<input type="date" required v-model="row.day" :max="today"></label>
    <label v-for="(name,k) in fields" :key="k">{{name}}<input type="number" required v-model.number="row[k]" :min="k==='reviewed'?1:0" step="1"></label>
    <label><input type="checkbox" v-model="row.compareDesk"> 同时核对领导速览</label>
    <div class="deskCompare" v-if="row.compareDesk">
      <p>请用相同邮件轮换顺序。建议今天先用{{days.filter(r=>r.compareDesk).length%2?'工作台':'原邮箱'}}。每项以秒计，包含页面切换。用时和错误须人工确认。</p>
      <div v-for="(label,k) in deskMeasures" :key="k">
        <strong>{{label}}</strong>
        <div class="actions" v-for="suffix in ['Old','New']" :key="suffix">
          <label>{{suffix==='Old'?'原邮箱':'工作台'}}（秒）<input type="number" step="1" min="1" max="86400" v-model.number="row[k+suffix]" required></label>
          <button type="button" v-if="row.day===today" @click="startTrial(k+suffix,row)">开始计时</button>
        </div>
      </div>
      <label v-for="(name,k) in deskMistakes" :key="k">{{name}}（次）<input type="number" min="0" step="1" v-model.number="row[k]" required></label>
    </div>
    <button class="primary">记录当天结果</button>
  </fieldset></form>
  <p role="status">{{notice}}</p>
  <p>对照 {{stats.reviewed}} 封，漏报 {{stats.missed}}，误报 {{stats.falseAlerts}}，净节省 {{stats.saved}} 分钟</p>
  <div class="actions" v-for="r in days" v-show="!clock.field" :key="r.day"><button @click="row={...r}">{{r.day}} · {{r.reviewed}} 封 · 编辑</button><button @click="remove(r.day)">删除记录</button></div>
  <details v-if="comparison.days">
    <summary>领导速览对照 · {{comparison.days}} 天</summary>
    <p v-for="m in comparison.measurements">{{deskMeasures[m.key]}} · 原邮箱累计 {{m.original}} 秒，工作台累计 {{m.actual}} 秒</p>
    <p v-for="(v,k) in comparison.mistakes">{{deskMistakes[k]}} · {{v}} 次</p>
  </details>
  <h3>周报提炼核对</h3>
  <p>选择两周不同格式的脱敏标注，文件只在本页解析。正式发布提示仍需人工核实。</p>
  <input aria-label="周报标注文件" type="file" accept=".json" @change="check($event.target.files[0])">
  <p v-if="warning" class="risk">{{warning}}</p>
  <template v-if="report">
    <p>{{report.reports}} 份周报，覆盖 {{report.weeks}} 周、{{report.formats}} 种格式。匹配 {{report.matched}} / {{report.expected}} 条，漏提 {{report.missing}}，额外提取 {{report.extra}}。</p>
    <p>阶段不符 {{report.wrongStage}}，发布误报 {{report.falseRelease}}，发布待核 {{report.unverified}}，原文定位失败 {{report.untraceable}}。</p>
  </template>
  <button :disabled="!report&&!days.length" @click="output">导出核对结果</button>
</details>
</template>
<style scoped>
.trial{margin-top:24px;border-top:1px solid var(--line);padding:18px 0}
summary{font-weight:600;cursor:pointer}fieldset{margin:0;padding:0;border:0;min-width:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(185px,100%),1fr));gap:12px;align-items:end}
input{margin-top:5px;display:block;width:100%;box-sizing:border-box;border:1px solid var(--line);padding:8px;border-radius:8px}
button{border:1px solid var(--line);padding:8px 12px;border-radius:8px;margin-top:8px}p{margin:12px 0;line-height:1.65}
</style>
