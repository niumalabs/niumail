import {reportParts} from './insights.js'
// Legacy subscriptions used [category, user, product, mailbox?].
// Translate them on read without rewriting old reports or their original evidence.
export const productKey=m=>JSON.stringify([!!m.user,m.product,m.mailbox||''])
export function normalizeLine(value){
  if(!value)return value
  try{
    const key=JSON.parse(value)
    if(Array.isArray(key)&&typeof key[1]==='boolean'){
      return productKey({user:key[1],product:key[2],mailbox:key[3]})
    }
  }catch{}
  return value
}
export const reportKey=m=>JSON.stringify([m.mailbox||'',m.date,m.product,m.body.trim().replace(/\r\n/g,'\n')])

export function linesOf(records,subscriptions){
  const lines=new Map()
  for(const m of records){
    if(!m.items)continue
    const id=productKey(m)
    if(!lines.has(id))lines.set(id,{id,product:m.product,mailbox:m.mailbox,user:m.user,count:0,last:m.date,follow:subscriptions.includes(id)})
    const line=lines.get(id)
    line.count++
    if(line.last<m.date)line.last=m.date
  }
  return [...lines.values()].sort((a,b)=>b.follow-a.follow||b.last.localeCompare(a.last))
}

export function historyOf(records,key,query=''){
  const match=query.trim().toLowerCase()
  return records.filter(m=>m.items&&productKey(m)===key)
    .map(m=>({...m,items:m.items.filter(i=>[i.text,i.source,i.context,i.stage].join(' ').toLowerCase().includes(match))}))
    .filter(m=>m.items.length).sort((a,b)=>b.date.localeCompare(a.date))
}

export function prepareBatch(parts,existing,extract){
  const seen=new Set(existing.filter(m=>m.user).map(reportKey))
  return parts.flatMap(reportParts).map(p=>{
    const draft={...p}
    const key=reportKey(draft)
    const {items}=extract(p.body)
    const issue=seen.has(key)?'已重复':!items.length?'没有进展正文':''
    if(!issue)seen.add(key)
    return {...draft,items,issue,include:!issue}
  })
}
