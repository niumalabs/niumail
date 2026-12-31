import {dateKey,weekStart,changes} from './mail.js'
import {productKey} from './timeline.js'
import {presales} from './report.js'

function shift(day,days){
  const d=new Date(day+'T12:00')
  d.setDate(d.getDate()+days)
  return dateKey(d)
}
export function weekOptions(records,today){
  const monday=weekStart(today)
  const last=shift(monday,-7)
  const earlier=new Set(records.filter(m=>m.items?.length&&m.date<last).map(m=>weekStart(m.date)))
  return [
    {value:'本周',label:'本周'},{value:'上周',label:'上周'},
    ...[...earlier].sort().reverse().map(value=>({value,label:value+' 起'})),
    {value:'全部日期',label:'全部日期'}
  ]
}
export function ranges(period,today){
  if(period==='全部日期')return [{start:'',end:today,label:'全部日期'}]
  const monday=weekStart(today)
  const start=period==='本周'?monday:period==='上周'?shift(monday,-7):period
  function range(day){
    const end=shift(day,6)>today?today:shift(day,6)
    return {start:day,end,label:day+' 至 '+end}
  }
  return [range(start),range(shift(start,-7))]
}
export function entries(records,range){
  return changes(records,range.start,range.end).map(c=>({...c,...presales(c)}))
}
export function matchesEntry(c,query){
  return [c.text,c.source,c.context,c.mail.product,c.mail.from,c.mail.sourceName,...c.tags].join(' ').toLowerCase().includes(query)
}
export function groupByLine(rows){
  const groups=new Map()
  for(const c of rows){
    const key=productKey(c.mail)
    if(!groups.has(key))groups.set(key,{key,product:c.mail.product,mailbox:c.mail.mailbox,example:!c.mail.user,items:[]})
    groups.get(key).items.push(c)
  }
  return [...groups.values()]
}
export function compareWeeks(current,previous){
  const prior=new Map(groupByLine(previous).map(g=>[g.key,g]))
  const result=groupByLine(current).map(group=>{
    const before=prior.get(group.key)?.items||[]
    prior.delete(group.key)
    return {...group,before}
  })
  for(const g of prior.values())result.push({...g,before:g.items,items:[]})
  const paired=g=>Number(g.before.length>0&&g.items.length>0)
  return result.sort((a,b)=>paired(b)-paired(a))
}

export function questionFor(c){
  if(c.risk)return '哪些客户和版本受到影响？调整后的交付日期和替代方案是什么？'
  if(c.stage==='待核实')return '实际进展到哪个阶段？有哪些可核对的发布或测试记录？'
  if(c.stage!=='已发布')return '何时可以对外承诺？还需要完成哪些验证？'
  if(c.tags.includes('授权与报价'))return '适用哪些授权方式、计费规则和报价模板？'
  if(c.tags.includes('部署要求')||c.tags.includes('兼容适配'))return '已验证哪些版本和部署环境？有哪些限制？'
  return ''
}
export function sourceLine(c){
  const quote=c.source||c.text
  if(!quote||!c.mail.body)return null
  const offset=Number.isInteger(c.start)?c.start:c.mail.body.indexOf(quote)
  if(offset<0||c.mail.body.slice(offset,offset+quote.length)!==quote)return null
  return {quote,line:c.mail.body.slice(0,offset).split(/\r\n?|\n/).length}
}

export function excerpt(rows,{today,range,questions=true,includeMailbox=false}){
  const selected=rows.filter(c=>c.mail.user)
  if(!selected.length)return ''
  const groups=groupByLine(selected)
  const lines=['产品简报 · 内部摘录','生成日期 '+today+'　周报范围 '+range.label,
    groups.length+' 条产品线，'+selected.length+' 项变化。阶段以各期周报为准，未发布内容请勿承诺交付。']
  const sources=new Map()
  let n=0
  for(const g of groups){
    const account=g.mailbox?(includeMailbox?g.mailbox:'邮件导入'):'本地导入'
    lines.push('',g.product+'〔'+account+'〕')
    for(const c of g.items){
      const m=c.mail
      const id=m.id
      if(!sources.has(id))sources.set(id,{number:sources.size+1,mail:m})
      const evidence=sourceLine(c)
      const ref='['+sources.get(id).number+']'
      lines.push(++n+'. 【'+c.stage+'】'+c.text+' '+ref)
      if(evidence){
        if(c.context)lines.push('   所在段落　'+c.context)
        lines.push('   原句（提取文本第 '+evidence.line+' 行）　'+evidence.quote)
      }else lines.push('   原句未定位，请回查原文。')
      if(c.advice)lines.push('   售前建议　'+c.advice)
      const question=questions&&questionFor(c)
      if(question)lines.push('   待确认　'+question)
    }
  }
  lines.push('','来源')
  for(const {number,mail} of sources.values()){
    const name=mail.sourceName||mail.title||mail.product
    lines.push('['+number+'] '+mail.date+'　'+name+'　'+mail.product)
  }
  return lines.join('\n')
}
