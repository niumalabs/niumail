import {dateKey,weekStart} from './mail.js'
import {extractReport} from './report.js'

export const fields={reviewed:'对照邮件数',missed:'漏报数',falseAlerts:'误报数',original:'原邮箱用时（分钟）',actual:'工作台用时（分钟）'}
const dayOK=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&dateKey(new Date(d+'T12:00'))===d
export function validReview(row,today=dateKey()){
  return dayOK(row?.day)&&row.day<=today&&Object.keys(fields).every(k=>Number.isSafeInteger(row[k])&&row[k]>=0&&row[k]<=1000000)
    &&row.reviewed>0&&row.missed<=row.reviewed&&row.original<=1440&&row.actual<=1440&&validDeskReview(row)
}
export function trialSummary(rows,today=dateKey()){
  const days=new Map()
  for(const row of rows)if(validReview(row,today))days.set(row.day,row)
  let longest=0,streak=0,previous=0,missed=0,falseAlerts=0,saved=0,reviewed=0
  for(const day of [...days.keys()].sort()){
    const stamp=Date.parse(day)
    streak=stamp-previous===86400000?streak+1:1
    previous=stamp
    longest=Math.max(longest,streak)
    const r=days.get(day)
    reviewed+=r.reviewed
    missed+=r.missed
    falseAlerts+=r.falseAlerts
    saved+=r.original-r.actual
  }
  return {longest,missed,falseAlerts,saved,reviewed}
}

// Labels use unique verbatim fragments. Unlabelled predictions are never treated as confirmed.
export function benchmark(reports){
  if(!Array.isArray(reports)||!reports.length)throw Error('请选择标注周报数组')
  const weeks=new Set(),sources=new Set(),formats=new Set()
  const result={expected:0,matched:0,missing:0,extra:0,wrongStage:0,falseRelease:0,unverified:0,untraceable:0,issues:[]}
  for(const [index,r] of reports.entries()){
    if(!dayOK(r?.date)||typeof r.format!=='string'||!r.format.trim()||typeof r.body!=='string'||!r.body.trim()||
      !Array.isArray(r.labels)||!r.labels.length||sources.has(r.body.trim()))throw Error('第 '+(index+1)+' 份周报内容重复或格式无效')
    sources.add(r.body.trim())
    weeks.add(weekStart(r.date))
    formats.add(r.format.trim())
    const items=extractReport(r.body).items
    const used=new Set()
    const issue=(kind,n)=>{result[kind]++;result.issues.push({report:index+1,kind,number:n+1})}
    for(const [i,label] of r.labels.entries()){
      if(typeof label?.quote!=='string'||!label.quote.trim()||r.body.split(label.quote).length!==2||
        !['待核实','计划中','开发中','测试中','已取消','延期','已发布'].includes(label.stage))
        throw Error('第 '+(index+1)+' 份标注 '+(i+1)+' 需使用唯一原句和有效阶段')
      result.expected++
      const item=items.find(x=>x.source.includes(label.quote))
      if(!item||used.has(item)){issue('missing',i);continue}
      used.add(item)
      result.matched++
      const hint=item.stage==='已发布'||item.releaseHint===true
      if(label.stage!=='已发布'&&hint)issue('falseRelease',i)
      if(item.stage!==label.stage){
        if(label.stage==='已发布'&&hint)issue('unverified',i)
        else issue('wrongStage',i)
      }
    }
    for(const [i,item] of items.entries()){
      if(!item.source||r.body.slice(item.start,item.start+item.source.length)!==item.source)issue('untraceable',i)
      if(!used.has(item)){
        issue('extra',i)
        if(item.releaseHint||item.stage==='已发布')issue('unverified',i)
      }
    }
  }
  return {...result,weeks:weeks.size,formats:formats.size,reports:reports.length}
}

export const deskMeasures={decide:'指出本人要决定的问题',results:'分清已答与未答事项',agenda:'准备单项目提纲'}
export const deskMistakes={missedAsk:'漏掉本人请示',assignedTeam:'把团队动作派给本人',wrongClose:'把回信误当完成',unsafeCopy:'将内部或待核信息写入对外承诺'}
export const deskTimers=Object.keys(deskMeasures).flatMap(k=>[k+'Old',k+'New'])
export function validDeskReview(row){
  if(!row?.compareDesk)return true
  return deskTimers.every(k=>Number.isSafeInteger(row[k])&&row[k]>0&&row[k]<=86400)&&
    Object.keys(deskMistakes).every(k=>Number.isSafeInteger(row[k])&&row[k]>=0&&row[k]<=1000000)
}
export function deskReviewSummary(rows){
  const valid=rows.filter(r=>r.compareDesk&&validDeskReview(r))
  const total=k=>valid.reduce((sum,r)=>sum+r[k],0)
  return {days:valid.length,measurements:Object.keys(deskMeasures).map(k=>({
    key:k,original:total(k+'Old'),actual:total(k+'New')
  })),mistakes:Object.fromEntries(Object.keys(deskMistakes).map(k=>[k,total(k)]))}
}

export function makeTrialClock(trialClock={}){
  Object.assign(trialClock,{field:'',start:0,elapsed:0,draft:null})
  function startTrial(field,row){
    if(trialClock.field||!['original','actual',...deskTimers].includes(field)||row.day!==dateKey())return
    Object.assign(trialClock,{field,start:Date.now(),elapsed:0,draft:{...row}})
  }
  function pauseTrial(now=Date.now()){
    const c=trialClock
    if(c.start)c.elapsed+=Math.max(0,now-c.start)
    c.start=0
  }
  function finishTrial(cancel=false){
    const c=trialClock
    if(!c.field)return
    pauseTrial()
    if(!cancel&&c.elapsed>0&&c.elapsed<=86400000)c.draft[c.field]=deskTimers.includes(c.field)?Math.max(1,Math.round(c.elapsed/1000)):Math.round(c.elapsed/60000)
    Object.assign(c,{field:'',start:0,elapsed:0})
  }
  return {trialClock,startTrial,pauseTrial,finishTrial}
}
