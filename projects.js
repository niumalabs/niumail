// Only use a recognised sender domain and a bracketed repository identifier.
// Sender identity is a display hint, never authentication or permission to follow a link.
export function eventOf(m){
  const host=String(m.from).match(/@(?:[\w-]+\.)*(github\.com|gitlab\.com|gitee\.com)(?=[>\s]|$)/i)?.[1].toLowerCase()
  if(!host)return
  const title=String(m.title).replace(/^(?:(?:re|fw|fwd|回复|转发)[:：]\s*)+/i,'')
  const match=title.match(/^\[([\w.-]+(?:\/[\w.-]+)+)\]\s*(.*)/)
  if(!match||match[1].split('/').some(s=>s==='.'||s==='..'))return
  const repo=match[1],text=match[2],number=text.match(/(?:#|!)(\d+)\)?/)?.[1]
  const type=/review requested|requested your review|请求审查/i.test(text)?'审查':
    /\brelease(?:d)?\b|新版本|正式发布/i.test(text)?'Release':
    /pull request|merge request|\bPR\b|!\d+/i.test(text)?'PR':number?'Issue':'讨论'
  const project=host+'/'+repo
  return {project,repo,host,type,number,link:'https://'+project,subject:text,
    key:JSON.stringify([m.box,project,number?'#'+number:type==='Release'?text:m.thread||text])}
}
export function projectFeed(mails,subscriptions){
  const seen=new Map()
  for(const m of [...mails].sort((a,b)=>b.stamp-a.stamp)){
    const event=eventOf(m)
    if(!event)continue
    const rule=subscriptions.find(r=>r.name.toLowerCase()===event.project.toLowerCase())
    if(rule?.mute||rule?.events.length&&!rule.events.includes(event.type))continue
    if(!seen.has(event.key))seen.set(event.key,{...event,items:[]})
    seen.get(event.key).items.push(m)
  }
  return [...seen.values()]
}
