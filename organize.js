export function address(value=''){
  return (value.match(/<([^<>]+)>/)?.[1]||value).trim().toLowerCase()
}
export function classify(rules,m){
  const tags=new Set()
  let priority='',todo=false
  for(const r of rules){
    if(!r.enabled||r.mailbox&&address(r.mailbox)!==address(m.mailbox))continue
    const sender=address(m.from)
    if(r.sender&&!(r.exact?sender===address(r.sender):sender.includes(r.sender.toLowerCase())))continue
    if(r.subject&&!m.title.toLowerCase().includes(r.subject.toLowerCase()))continue
    if(r.tag)tags.add(r.tag)
    if(!priority&&['关注','静音'].includes(r.action))priority=r.action
    if(r.action==='待处理')todo=true
  }
  return {tags:[...tags],priority,todo}
}
