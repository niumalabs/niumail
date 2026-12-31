import {namesFor} from './signals.js'
import {weekStart} from './mail.js'
import {family,stageOf,isWeekly,boilerplate} from './insights.js'
import {stamp,queryFor} from './overview.js'
const norm=s=>s.toLowerCase().replace(/\s+/g,'')
const occurrences=(text,pattern)=>[...text.matchAll(pattern)].map(m=>m[1]||m[0])
export function labels(m){
  const {fresh,scene}=m.notes
  const text=m.title+'\n'+fresh
  const names=new Set()
  function add(v){
    const s=v?.trim().replace(/\s+/g,'')
    if(s&&s.length>=2&&s.length<=36&&!/^(?:本周|计划|版本|周报|产品|工作|测试|研发|平台|项目|环境|客户|业务|关于|如需|现场|本次|使用|已经|进行|目前|支持|优化|完成|针对|推动|推进|配合|需求|解决|当前|以下|上线|继续|新增|相关|公司|部署|验证|实现|下周|通过|对接|开展|提供|负责|计划中|完成了|本项目|该项目|重点项目|其他项目|各项目|多个项目|客户项目|交付项目|测试项目|重点同步)$/i.test(s))names.add(s)
  }
  if(isWeekly(m.title))add(family(m.title))
  else if(m.items)add(m.product)
  if(scene==='开源发布')add(m.title.match(/^\[([^\]]+)\]/)?.[1])
  if(scene==='项目跟进')add(m.title.replace(/^(?:(?:回复|re|fw|fwd)[:：]\s*)+/i,'').match(/^(.{2,16}?)项目/)?.[1])
  for(const s of occurrences(text,/^[ \t]*[一二三四五六七八九十]+、[^\n&]{1,20}[&＆][ \t]*([^：:\n]{2,22})[：:]\s*$/gm))add(s)
  for(const s of occurrences(text,/(?:^|[^a-zA-Z0-9])([A-Z][a-zA-Z]{2,20})\s*[vV]\d+(?:\.\d+)+/g))add(s)
  for(const s of occurrences(text,/(?:^|[\s、，。：「【])([\u4e00-\u9fff]{2,6}(?:证券|航空|银行|物联网|电力|保险|大学|医院|研究院|职业学院)|[\u4e00-\u9fff]{2,4}\s*[A-Za-z]{2,10}\s*工厂|[\u4e00-\u9fff]{2,7}(?=项目(?:[：:，。\s]|$)))/gm))add(s.replace(/^(?:推进|完成|配合|支持|针对|关于|跟进|协助|本周|下周|目前|当前|在|为|与|向)/,''))
  for(const s of occurrences(text,/\b(?:IPv[46]|RDMA|SDN|GPU|Kubernetes|DNS|VPC|FASS|Ceph|ARM|Linux)\b/gi))add(s)
  return [...names].slice(0,36)
}
export function topicsOf(items){
  const lookup=new Map()
  for(const m of items){
    for(const name of m.notes.labels||labels(m)){
      const key=norm(name)
      if(!lookup.has(key))lookup.set(key,{key,name,count:0})
    }
  }
  const bodies=items.map(m=>norm(m.title+' '+m.notes.fresh+' '+(m.items?m.product:'')))
  return [...lookup.values()].map(t=>({...t,count:bodies.filter(s=>s.includes(t.key)).length}))
    .sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name)).slice(0,100)
}
export function invoiceSummary(items){
  const seen=new Map(),headers=new Set()
  let cents=0,duplicates=0,incomplete=0,conflict=0
  for(const m of items){
    if(m.notes.scene!=='发票')continue
    const fields=Object.fromEntries(m.notes.facts.map(f=>[f.kind,f.text]))
    const number=fields.票号,amount=fields.金额?.replaceAll(',',''),buyer=fields.抬头?.trim()
    if(buyer)headers.add(buyer)
    if(!number||!/^\d+(?:\.\d{1,2})?$/.test(amount||'')){incomplete++;continue}
    const value=Math.round(Number(amount)*100)
    if(seen.has(number)){
      duplicates++
      const old=seen.get(number)
      if(!old.invalid&&(old.value!==value||old.buyer!==buyer)){
        conflict++
        old.invalid=true
        cents-=old.value
      }
    }else{
      seen.set(number,{value,buyer})
      cents+=value
    }
  }
  return {count:seen.size-conflict,total:(cents/100).toFixed(2),duplicates,incomplete,conflict,headers:[...headers]}
}
export function questionFor(raw,today){
  const q=raw.trim().replace(/[?？。]+$/,'').replace(/^(?:帮我查一下|查一下|请问|帮我看看)/,'')
  const parsed=queryFor(q,today)
  const intent=/风险|阻塞|延期|卡在|待核实/.test(q)?'风险':
    /谁|跟进|负责|动作|待办|做什么/.test(q)?'动作':
    /测试中|在测试/.test(q)?'测试':
    /发布|上线|发版|交付|版本|支持/.test(q)?'版本':
    /变化|进展|进度|阶段|情况|怎么样|到哪/.test(q)?'进度':''
  // Apply question grammar only when requested. Preserve verbatim subject keywords and version numbers.
  const text=parsed.text.replace(/(?:哪些产品|哪些项目|有哪些|多少钱|有没有|最近|最新|目前|现在|本次|哪些|有什么|什么时候|是否|还需|需要|已经|进展如何|到哪一步|怎么样|怎么了|如何|由谁|谁在|谁来|谁|还有|做什么|什么|可以|能否|为啥|的|了[吗么]?|吗|呢|多少|合计|一共|总额|金额|风险|阻塞|延期|卡在|待核实|跟进|负责|动作|待办|在测试|测试中|发布|上线|发版|交付|版本|支持|变化|进展|进度|阶段|情况|时间|为何|[，,？?])/g,' ').trim()
  const terms=text.split(/\s+/).filter(Boolean).map(t=>t.length>3?t.replace(/项目$/,''):t)
  return {intent:parsed.intent&&intent!=='风险'?'':intent,terms,parsed,owner:/谁|负责人/.test(q)}
}
const relevant={
  风险:/待定|风险|延期|仍需|待核实|故障|晚于|未解决|受阻|不能|未通过/,
  动作:/负责|牵头|跟进|配合|安排|请.{0,30}确认|给出|下周.{1,18}(?:完成|开展|计划|推进|验证|配置)/,
  测试:/测试中|正在.{0,20}测试|转入测试|测试阶段/,
  版本:/发布|发版|上线|测试|交付|版本|支持|推出|适配|v\d/i,
  进度:/完成|通过|测试|验证|正在|已|计划|交付|开发|联调|发布|待定|预计/
}
function excerpts(m,terms,intent,owner,groups){
  const {fresh,facts,events}=m.notes
  const needles=terms.map(t=>namesFor(t,groups))
  const matches=s=>needles.every(group=>group.some(t=>norm(s).includes(t)))
  const hits=[]
  const eventMap=new Map(events.map(e=>[e.text,e]))
  const titleMatches=matches(m.title+' '+m.notes.scene+' '+(m.items?m.product:''))
  const focus=relevant[intent]
  for(const f of events.filter(e=>e.owner)){
    if((titleMatches||matches(f.text))&&(!intent||intent==='动作'||focus.test(f.text)))hits.push({...f,score:intent==='动作'?18:3})
  }
  if(!intent&&(!needles.length||matches(m.notes.scene)))return facts.slice(0,6)
  let heading='',topic='',last=''
  for(const match of fresh.matchAll(/[^。！？；;!?\n\r]+[。！？；;!?]?/g)){
    const t=match[0].trim()
    if(!t||boilerplate(t)||t.startsWith('>'))continue
    if(/^[一二三四五六七八九十]+、/.test(t)){heading=t;topic=last=''}
    if(/^(?:\d+[、.]\s*|[（(]\d+\))/.test(t)){topic=t.split(/[:：]/)[0].slice(0,70);last=''}
    const exact=matches(t),context=matches([m.title,m.notes.scene,heading,topic,last,t].join(' '))
    last=t.slice(0,140)
    if(!exact&&!titleMatches&&!context)continue
    const event=eventMap.get(t)
    const quoted=/又提到|曾提到|邮件中提到|此前邮件|曾在.{0,8}提到|容易据此认为/.test(t)
    if(quoted&&intent){last='';continue}
    if(owner&&!event?.actor&&!/负责|牵头|由.{1,16}(?:安排|配合|完成)/.test(t))continue
    const stage=quoted?'历史转述':event?.stage||stageOf(t)
    const kind=event?.kind||'原文'
    const target=focus&&(focus.test(t)||kind.includes(intent))
    if(intent==='风险'&&/无风险|风险已解除|无延期|没有风险|不存在风险|故障已解决/.test(t))continue
    if(focus&&!target)continue
    const score=(exact?6:0)+(intent==='进度'&&/已处理完毕|已定稿|已解决|已完成/.test(t)?3:0)+(kind==='变化'&&/^\d+\./.test(t)?-2:0)+(target?3:0)+(stage?2:0)+(kind.includes(intent)&&intent?2:0)+(/时间待定|转入测试|验证通过|计划于|正式发布|已于|下周[一二三四五六日]进入|请.{1,12}确认/.test(t)?3:0)
    hits.push({kind,actor:event?.actor,text:t.slice(0,360),start:match.index+match[0].indexOf(t),stage,score})
  }
  const sorted=hits.sort((a,b)=>b.score-a.score||a.start-b.start)
  if(!sorted.length&&titleMatches&&!focus)return facts.length?facts:[{kind:'主题',text:m.title,subject:true}]
  return sorted.slice(0,6)
}
export function answers(items,raw,today,topic='',groups=[]){
  const {terms,intent,parsed,owner}=questionFor(raw,today)
  const search=topic?[topic,...terms]:terms
  const rows=[]
  for(const m of [...items].sort((a,b)=>stamp(b)-stamp(a))){
    if(parsed.period&&(!m.date||m.date<parsed.start||m.date>parsed.end))continue
    if(parsed.intent&&parsed.intent!=='有风险'&&!parsed.match(m))continue
    const hay=norm([m.title,m.from,m.notes.fresh,m.notes.scene,m.items?m.product:'',...(m.attachmentNames||[])].join(' '))
    if(!search.every(t=>namesFor(t,groups).some(n=>hay.includes(n))))continue
    const facts=excerpts(m,search,intent,owner,groups)
    if(facts.length||!intent)rows.push({m,facts})
  }
  return rows
}

// Literal attachment hits have their own offsets. Keep them out of the
// message body excerpts, progress classification and AI context.
export function fileMatches(mail,raw,groups=[],today,topic){
  const term=raw.trim().toLowerCase()
  if(!mail.session||!mail.review||!term)return []
  const {terms,parsed,intent}=questionFor(term,today||mail.date||'1970-01-01')
  if(parsed.period&&(!mail.date||mail.date<parsed.start||mail.date>parsed.end))return []
  const tokens=[...terms,...(topic?[topic]:[])].map(t=>namesFor(t,groups))
  const context=norm(mail.title+' '+mail.notes?.fresh)
  const hits=[]
  for(const [index,part] of mail.review.parts.entries()){
    const body=part.body.toLowerCase()
    const hay=norm(part.sourceName+' '+body)
    if(topic&&!namesFor(topic,groups).some(n=>(context+hay).includes(n)))continue
    let start=body.indexOf(term),size=term.length
    if(start===-1){
      if(!tokens.length||!tokens.every(g=>g.some(n=>hay.includes(n)||context.includes(n))))continue
      const hit=tokens.flat().find(n=>body.includes(n))
      if(!hit)continue
      start=body.indexOf(hit);size=hit.length
      if(intent&&!relevant[intent].test(body.slice(Math.max(start-100,0),start+160)))continue
    }
    const text=part.body.slice(start,start+size)
    hits.push({index,text,start,attachment:true,name:part.sourceName,method:part.method,
      context:part.body.slice(Math.max(0,start-32),start+term.length+75).replace(/\s+/g,' ')})
  }
  return hits
}

// A new issue of the same report may contain several messages and corrections.
// Compare actual reporting weeks, and retain an original source for every row.
export function weeklyGroups(results){
  const groups=new Map()
  for(const {m,facts} of results){
    if(!/^\d{4}-\d\d-\d\d$/.test(m.date))continue
    const start=weekStart(m.date)
    if(!groups.has(start))groups.set(start,{start,messages:0,entries:[],keys:new Set()})
    const group=groups.get(start)
    group.messages++
    for(const f of facts){
      const key=f.text.replace(/\s+/g,' ').trim()
      if(!key||group.keys.has(key))continue
      group.keys.add(key)
      group.entries.push({m,f,key})
    }
  }
  return [...groups.values()].sort((a,b)=>b.start.localeCompare(a.start))
}
export function compareWeeks(groups,start,prior){
  const latest=groups.find(g=>g.start===start)||groups[0]
  const earlier=groups.filter(g=>g.start<latest?.start)
  const previous=earlier.find(g=>g.start===prior)||earlier[0]
  if(!latest||!previous)return {latest,earlier,columns:[]}
  return {latest,previous,earlier,columns:[latest,previous].map((group,i)=>{
    const other=i?latest:previous
    const entries=group.entries.map(row=>({...row,repeated:other.keys.has(row.key)}))
    return {...group,entries:entries.sort((a,b)=>Number(a.repeated)-Number(b.repeated))}
  })}
}
