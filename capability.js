import {productKey} from './timeline.js'
const platforms=[
  ['麒麟',/麒麟/],['统信',/统信|\bUOS\b/i],['Windows',/Windows/i],['Linux',/Linux/i],['达梦',/达梦/],['MySQL',/MySQL/i],['Oracle',/Oracle/i],['PostgreSQL',/PostgreSQL/i],['鲲鹏',/鲲鹏/],['海光',/海光/],['ARM',/\barm(?:64)?\b/i],['x86',/x86/i],['单机',/单机/],['集群',/集群/],['离线',/离线/]
]
export function platformsOf(c){
  return platforms.filter(([,pattern])=>pattern.test(c.text)).map(([label])=>label)
}
export function matrix(items){
  const columns=new Set(),lines=new Map()
  for(const item of items){
    const version=item.versions.join(' / ')||'未标版本'
    if(!lines.has(version))lines.set(version,new Map())
    const row=lines.get(version)
    const tags=platformsOf(item)
    for(const key of tags.length?tags:['其他']){
      columns.add(key)
      if(!row.has(key))row.set(key,[])
      row.get(key).push(item)
    }
  }
  return {columns:[...columns],rows:[...lines]}
}
// Match only the same reviewed subject on the same product, platform and version.
export function subjectKey(c){
  const text=c.text.replace(/^第\d+行\s*·\s*/,'').replace(/^能力[：:]/,'')
    .replace(/[，,]?\s*(?:状态[：:])?(?:正在开发|开发中|测试中|计划中|适配中|已正式发布|正式发布|已发布|已上线|延期|已取消|待核实)[。；]?$/,'')
    .replace(/\s+/g,'').toLowerCase()
  return text.length>=3?JSON.stringify([productKey(c.mail),c.versions,platformsOf(c),text]):null
}
export function transitions(rows){
  const groups=new Map(),result=new Map()
  for(const item of rows){
    const key=subjectKey(item)
    if(!key)continue
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push(item)
  }
  for(const group of groups.values()){
    const days=new Map()
    for(const c of group){
      if(!days.has(c.mail.date))days.set(c.mail.date,new Set())
      days.get(c.mail.date).add(c.stage)
    }
    let previous
    for(const c of [...group].sort((a,b)=>a.mail.date.localeCompare(b.mail.date))){
      if(days.get(c.mail.date).size>1)result.set(c,{kind:'同日阶段冲突'})
      else if(previous&&days.get(previous.mail.date).size===1&&previous.mail.date!==c.mail.date&&previous.stage!==c.stage){
        result.set(c,{kind:previous.stage+' → '+c.stage,previous})
      }
      previous=c
    }
  }
  return result
}
