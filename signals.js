import {stageOf} from './insights.js'
import {stamp} from './overview.js'
import {weekStart} from './mail.js'
const norm=s=>s.toLowerCase().replace(/\s+/g,'')
export function aliasGroups(value){
  const used=new Set(),groups=[]
  for(const line of value.split(/\r?\n/).filter(s=>s.trim())){
    const words=[...new Set(line.split(/[=＝,，]/).map(norm).filter(Boolean))]
    if(words.length<2||words.length>8||words.some(t=>t.length<2||t.length>48||used.has(t))||groups.length>=30)throw Error('每行填 2 至 8 个不同名称，每个 2 至 48 字，不可跨行重复，最多 30 行。')
    words.forEach(t=>used.add(t))
    groups.push(words)
  }
  return groups
}
export const namesFor=(term,groups)=>groups.find(g=>g.includes(norm(term)))||[norm(term)]
export function stateOf(text){
  if(/更正|勘误|以此为准|撤回此前|前文有误/.test(text))return '更正'
  if(/是否|会否|[?？]|尚未取消|未取消|没有取消|不再延期|并未延期|不代表/.test(text))return ''
  if(/(?:已取消|取消了|终止|不再推进|已撤销)/.test(text)&&!/未取消|尚未|是否|计划取消|拟取消|未终止|未撤销/.test(text))return '取消'
  if(/延期|推迟|延后/.test(text)&&!/无延期|未延期|不延期|不会延期|没有延期|无需延期|是否|不推迟/.test(text))return '延期'
  if(/尚未|未解决|未完成|未发布|未上线|受阻|时间待定|仍需|未通过|待核实|待确认/.test(text))return '待核实'
  if(/[?？]|能否|会否|拟将|并未|不代表|未曾|尚无|假如|是否|预计已|没有|并非|不等于|据称/.test(text))return ''
  const stage=stageOf(text)
  if(stage&&stage!=='有进展')return stage
  if(/已(?:经)?(?:完成|解决|修复|处理完毕|交付|验收通过)/.test(text))return '已完成'
  return stage||(/新增/.test(text)?'新增':'')
}
function identity(text,groups){
  const s=norm(text).replace(/^(?:更正|勘误)[:：]/,'').replace(/^(?:\d+[、.]|[一二三四五六七八九十]+、)/,'')
  const version=s.match(/([a-z][\w-]{1,25}|[\u4e00-\u9fa5]{2,10})v(\d+(?:\.\d+){1,4}(?:-(?:rc|beta|alpha|lts)[\d.]*)?)/)
  const name=version?.[1]||s.split(/[:：，,。；]|尚未|已完成|已解决|已取消|延期|推迟|未完成|未解决|计划|预计|正在|进入|下周|本周|更正|已发布|未发布/)[0]
  if(/^(?:\d+(?:日|号|月|年|点|:|：)|今天|明天|昨天|昨日|预计|下周|本周|上周|计划|此前|目前|完成了|截至|周[一二三四五六日])/.test(name))return ''
  if(!version&&!/[:：]/.test(s)&&name.length>16)return ''
  if(!name||name.length<2||name.length>42||/^(?:相关|当前|工作|项目|目前|产品|进度|研发|测试|说明|问题|备注|版本|风险|需求|情况|我们|计划|本次)$/.test(name))return ''
  return namesFor(name,groups)[0]+(version?' v'+version[2]:'')
}
export function transitions(comparison,groups=[]){
  if(!comparison.previous)return []
  const index=new Map(),out=[]
  for(const group of [comparison.previous,comparison.latest]){
    for(const {m,f} of group.entries){
      if(f.subject||!m.notes.fresh.includes(f.text))continue
      const state=stateOf(f.text),label=identity(f.text,groups)
      if(!state||!label)continue
      const key=JSON.stringify([m.box||m.mailbox||'',label])
      if(!index.has(key))index.set(key,{label})
      const item=index.get(key)
      const field=group===comparison.latest?'now':'before'
      if(!item[field]||stamp(m)>stamp(item[field].m))item[field]={m,f,state}
    }
  }
  for(const {label,before,now} of index.values()){
    if(before?.f.text===now?.f.text)continue
    const clash=before?.state==='已发布'&&/未发布|未上线|尚未发布/.test(now?.f.text||'')||
      before?.state==='已完成'&&/未完成|未解决/.test(now?.f.text||'')
    const status=!now?'本期未提及 · 待核实':now.state==='更正'?'有更正':!before?'本期新见':clash?'说法冲突 · 待核实':'进度变化'
    out.push({label,before,now,status})
  }
  return out.sort((a,b)=>Number(!!b.now)-Number(!!a.now))
}
export function digestRows(rows,date,weekly){
  if(!date)return []
  const start=weekly?weekStart(date):date
  const seen=new Set(),out=[]
  for(const {m,facts} of rows){
    if(!m.date||m.date<start||m.date>date)continue
    for(const f of facts){
      const kind=f.kind==='动作'?'需回应':f.kind==='团队动作'?'团队动作':f.kind==='风险'?'风险':stateOf(f.text)||f.kind
      const key=[m.box||m.mailbox,kind,f.text].join('\n')
      if(seen.has(key))continue
      seen.add(key)
      out.push({m,f,kind,weight:({需回应:1,风险:2,更正:2,延期:2,待核实:3,团队动作:4})[kind]||5})
    }
  }
  return out.sort((a,b)=>a.weight-b.weight||stamp(b.m)-stamp(a.m))
}
