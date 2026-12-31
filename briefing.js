import {addresses, decisionTime, explicitlyAsks, followingDay, freshBody, kindOf, plainTitle, resolveDay, roleFor, segments, sensitive, timePhrase, trimText} from './executive.js'
import {isWeekly} from './insights.js'

export const outcomes={waiting:'待确认',promised:'已承诺',progress:'执行中',reported:'报告完成',review:'待核验',verified:'已核实',changed:'变更待核',cancelled:'已取消'}
export const evidenceNames={receipt:'收到回信',promise:'对方已答应',progress:'有进展',answer:'给出答复',reported:'报告完成',conflict:'与原先说法有出入',request:'新请求',candidate:'可能相关',header:'新回信 · 仅标题'}
export const eventNames={edit:'调整跟进',decide:'记录意见',need:'交回补证',note:'线下反馈',verify:'核实结果',cancel:'确认取消',reopen:'重新跟进',unlink:'解除关联',accept:'确认关联',sent:'服务商已接受',partial:'部分接受',undo:'撤回操作',link:'补充依据',join:'合并议题',split:'单独跟进'}
export const sameBox=(a,b)=>!!a?.box&&a.box===b?.box&&!!a.mailbox&&a.mailbox===b.mailbox
export function refOf(m,r={}){
  const fields=['id','box','mailbox','provider','folder','title','date','from','to','cc','messageId','replyTo','thread','stamp']
  return {...Object.fromEntries(fields.map(k=>[k,m[k]])),quote:r.quote||'',start:r.start??-1,attachment:r.attachment||'',page:r.page||'',incomplete:!!(m.unknown||m.clipped||m.attachmentCount||m.attachmentNames?.length)}
}
const negative=/未能|暂未|并未|仍未|没有|没能|未(?:收到|提交|给出|回复|提供|确认|处理|完成|解决|复现|出具|定稿|通过)|待(?:验证|确认|定|补|反馈|提供|完成|回复)|正在|进行中|稍后|后续|另行|再补|待续|继续跟进|预计|争取|will (?:send|follow)|not (?:yet|completed|confirmed)/i
const reversal=/(?:撤[回销]|推翻|更正|推迟|推后|改为|改至|改到|延期|不再(?:认可|同意|要求|支持|接受)|作废|取消|延期|有误|不可行|失败|未通过|不同意|拒绝|无法按期|重新排期|与.{0,12}(?:冲突|不符)|retracted|cancelled|delayed)/i
const future=/(?:将于|计划|下周|尽快|会尽快|稍后|后续|随后|明天|预计|待补|再发|再给|会补|争取|安排.{0,6}跟进|待确认)/
const result=/(?:已(?:经)?(?:完成|解决|复现|验证|送达|处理|通过|反馈|答复|回复|给出|修复|提供|定稿|组织|整理|召开|提交|发出|发给|确认|落实|交付|同步|发来|发送|附上|出具|确定|提供|安排)|(?:已|均)?(?:附上|见附件|请查收|如下|处理完毕|结论为|验证通过|测试通过|答复如下|确认完毕|无遗留|已发)|completed|confirmed|attached)/i
const excludedScope=/(?:不含|不包含|无须|不要求|无需|不需要|暂不|不必|不作为|不纳入|不包括|不在.{0,8}范围|只需|只要|只包含|仅需|同意分期)/
const includedScope=/(?:必须|必需|要求包含|坚持|明确要求|纳入.{0,6}验收|不同意分期|拒绝分期|不能分期)/
export function scopeAnswer(s){
  if(!/(?:客户|甲方|对方|用户|业主|首期|一期|首批|验收条件|分期)/.test(s)||/是否|能否|如果|若|尚未|待确认|未确认|没有确认|疑问|可能|预计|[？?]/.test(s))return ''
  if(/(?:不同意|拒绝|不接受)分期/.test(s))return 'in'
  if(excludedScope.test(s))return 'out'
  if(includedScope.test(s))return 'in'
  return ''
}
function references(s){
  return (s.match(/\b(?:[a-z]{2,10}-\d{1,10}|v?\d+\.\d+\.\d+(?:\.\d+)?(?:-[\w.-]+)?)\b|#\d{2,10}/ig)||[]).map(v=>v.toLowerCase())
}
function differentReferences(before,after){
  if(!before.length||!after.length)return false
  const group=id=>/^[#a-z]+-?\d+$/i.test(id)?'ticket':'version'
  for(const kind of ['ticket','version']){
    const a=before.filter(id=>group(id)===kind)
    const b=after.filter(id=>group(id)===kind)
    if(a.length&&b.length&&b.some(id=>!a.includes(id)))return true
  }
  return !before.some(id=>after.includes(id))
}
function keyTerms(s){
  return new Set((s.toLowerCase().replace(/(?:本周工作|项目|反馈|请您|请确认|下周|优化|结果|问题|客户|安排|完成|回复|已经|提供|时间|计划|进展|要求|我们|研发团队|团队|进行|确认|需要|请问)/g,' ')
    .match(/[a-z][a-z0-9._-]{2,}|[\u4e00-\u9fff]{2,}/g)||[]).flatMap(w=>/^[a-z]/.test(w)?[w]:w.length===2?[w]:Array.from({length:w.length-2},(_,i)=>w.slice(i,i+3))))
}
function overlap(a,b){
  const terms=keyTerms(a)
  return [...keyTerms(b)].filter(w=>terms.has(w))
}
function speaksTo(t,s){
  const k=kindOf(s)
  switch(t.kind){
    case 'scope':return k==='scope'||/分期|负载均衡|验收条件|首期范围|首期|第一期|首批|验收边界/.test(s)
    case 'meeting':return k==='meeting'||/开会情况|纪要|专项会|问题清单|逐项(?:回复|评估)|会议记录/.test(s)
    case 'repro':return k==='repro'||/虚机|虚拟机|复测记录|故障验证/.test(s)
    case 'network':return k==='network'||/可行性|优化排期|网络排期|兼容性|PaaS/i.test(s)
    case 'tuning':return k==='tuning'||/存储性能|性能数据|前后数据|优化前后/.test(s)
    case 'product':return k==='product'||/云管|适配|对接|验证结果/.test(s)
    default:return overlap(t.label+' '+t.expected+' '+t.origin.quote,s).length>0
  }
}
function hasResult(t,s){
  if(negative.test(s)&&!/未复现/.test(s))return false
  if(t.kind==='scope')return !!scopeAnswer(s)
  if(t.kind==='repro'&&/未复现|无法复现|成功复现/.test(s))return true
  if(future.test(s)&&!result.test(s))return false
  return result.test(s)||/技术(?:上)?可行|结论[：:]|同意|不接受|答复[：:]|回复[：:]|排期[：:]|排期定在|排期为|已排期/.test(s)
}
function classify(t,s,ask){
  if(/(?:尚未|没有|未曾|并未|未能|仍未|尚无).{0,6}(?:完成|回复|确认|定稿|提交|解决|通过)|稍后补|待补充|后续补/.test(s)&&!/未通过/.test(s))return 'receipt'
  if(reversal.test(s.replace(/(?:未发生|未|没有|不会|并非|并未|无需|无须|不|无)(?:延期|撤回|撤销|取消|冲突|推迟|变更)/g,'')))return 'conflict'
  if(hasResult(t,s))return /已(?:经)?(?:完成|处理|解决|修复|交付)|处理完毕|completed/i.test(s)?'reported':'answer'
  if(ask)return 'request'
  if(/(?:正在|已启动|已开始|已进[入行]|联调中|测试中|处理中|核查中|排查中|在验证|进行中)/.test(s))return 'progress'
  if(/(?:将于|承诺|我会|由我|我们将|负责|答应)/.test(s)&&timePhrase(s))return 'promise'
  return 'receipt'
}
const weight={header:0,receipt:1,promise:2,progress:3,request:4,answer:5,reported:5,conflict:6}
function threadOf(t,m){
  const o=t.origin
  const events=activeEvents(t)
  const ids=[o.messageId,...events.filter(e=>['sent','partial'].includes(e.action)).map(e=>e.messageId),
    ...events.filter(e=>e.source&&e.type!=='candidate').map(e=>e.source.messageId)].filter(Boolean)
  return !!(o.thread&&o.thread===m.thread||m.replyTo&&ids.includes(m.replyTo))
}
// A thread narrows the search but cannot prove a deliverable. Only a single
// well-supported item gets automatic evidence. Weaker ties require a user.
export function relate(t,m,aliases='',peers=[]){
  const o=t.origin
  if(!sameBox(t,m)||o.id===m.id||m.folder!=='inbox'||!m.from||addresses(m.from).includes(m.mailbox.toLowerCase())||
    (m.messageId&&m.messageId===o.messageId)||m.session||m.date<o.date||
    (o.stamp&&m.stamp&&m.stamp<=o.stamp)||(!m.stamp&&!m.date))return null
  const thread=threadOf(t,m)
  const subject=plainTitle(o.title)===plainTitle(m.title)
  const chain=thread||subject&&/^(?:re|答复|回复)\s*[:：]/i.test(m.title)
  if(!m.replyTo&&isWeekly(m.title)&&!/^\s*(?:re|回复|答复)\s*[:：]/i.test(m.title)&&!references(m.title).length)return null
  const object=o.title+' '+o.quote+' '+t.label
  const ids=references(object)
  if(!chain&&!subject&&!ids.length)return null
  const text=freshBody(m)
  if(!text)return thread?{type:'header',source:refOf(m,{quote:m.title||'（无主题）'}),reason:'回复链一致，尚未读取正文'}:null
  const other=references(m.title+' '+text)
  const common=ids.some(v=>other.includes(v))
  const scopeTerms=s=>[...new Set((s.toLowerCase().replace(/\blb\b/g,'负载均衡').match(/负载均衡|双活|容灾|数据迁移|备份|快照|监控|计费|审计/g)||[]))]
  const before=scopeTerms(o.quote),after=scopeTerms(text)
  const different=differentReferences(ids,other)||t.kind==='scope'&&before.length&&after.length&&!before.some(x=>after.includes(x))
  if(!chain&&!common&&(!subject||isWeekly(m.title)))return null
  const rows=segments(text)
  const possible=rows.filter(r=>speaksTo(t,r.quote))
  const group=peers.filter(p=>p.origin.id===o.id)
  const single=group.length<=1
  const asks=rows.flatMap((r,i)=>{
    if(!explicitlyAsks(r.quote))return []
    const previous=rows[i-1]?.quote||''
    const intro=/^@?[\u4e00-\u9fa5a-zA-Z]{2,10}[，,:：]$/.test(previous)?previous:''
    const role=roleFor(m,intro+r.quote,aliases)
    if(!['decision','reply'].includes(role))return []
    const refersBack=/(?:上[述面]|以[上述]|此事|这项|该项|原(?:决定|约定|意见|方案)|下一步|照此|就此|据此)/.test(r.quote)||
      /^(?:烦请|请)(?:您|你)?(?:于|在)?(?:今天|明天|本周|下周|周[一二三四五六日])?(?:前)?(?:批示|审批|定夺|决定|批准|批复|确认|答复)[。！]?$/.test(r.quote)
    if(!possible.includes(r)&&!(refersBack&&(single||possible.includes(rows[i-1]))))return []
    return [{r,role}]
  })
  const direct=asks.find(a=>a.role==='decision')||asks[0]
  const check=direct?.r,ask=direct?.role
  let best
  for(const r of possible){
    const s=r.quote
    const type=classify(t,s,check===r&&ask)
    const collision=group.some(p=>p.id!==t.id&&p.kind===t.kind&&speaksTo(p,s))
    const mix=group.some(p=>p.id!==t.id&&p.kind!==t.kind&&speaksTo(p,s))&&!/均已|都已|一并(?:附上|提交|发出)/.test(s)
    const exact=overlap(object,s)
    const strong=!different&&!collision&&!mix&&(thread||common&&exact.length>=1||subject&&exact.length>=2)
    const decision=ask||''
    const entry={source:refOf(m,r),type:strong?type:'candidate',suggested:type,
      reason:different?'编号或版本不同':collision||mix?'可能涉及多个交付物':thread?'回复链与具体事项相符':common?'问题编号或版本相符':'同题来信，需确认具体对象',
      scope:t.kind==='scope'?scopeAnswer(s):'',ask:decision,question:decision?check.quote:''}
    if(!best||weight[type]>weight[best.suggested])best=entry
  }
  if(best&&(best.type!=='receipt'||!thread))return best
  if(thread&&possible.length&&single&&check&&['decision','reply'].includes(ask)&&!different){
    return {type:'request',source:refOf(m,check),reason:'同一事项收到直接请求',ask,question:check.quote}
  }
  // A direct reply to one issue may withdraw a decision without naming it.
  if(thread&&single&&!different){
    const change=rows.find(r=>classify(t,r.quote)==='conflict'&&
      (possible.includes(r)||/原(?:计划|决定|意见|方案|结论|答复|约定|排期)|(?:撤回|撤销)(?:此前|之前|原先|上次)|上述|这项|此事|以此为准/.test(r.quote)))
    if(change||ask==='decision'||ask==='reply'){
      const r=change||check
      return {type:change?'conflict':'request',source:refOf(m,r),reason:'单项回复链，需本人复核',ask:ask||'',question:ask?check.quote:''}
    }
  }
  if(best)return best
  if(!thread)return null
  const ack=rows.find(r=>/^(?:好的|好[，。]|收到|已阅|知悉|了解|谢谢|稍后|尽快|got it|thanks|noted|ok\b)/i.test(r.quote))
  return {type:'receipt',reason:'有同会话来信，未见本项结果',source:refOf(m,ack||{quote:m.title})}
}

export function activeEvents(t){
  const omitted=new Set()
  for(const e of [...t.events].reverse())if(e.action==='undo'&&!omitted.has(e.id))omitted.add(e.target)
  for(const e of t.events)if(e.action==='unlink'&&!omitted.has(e.id))omitted.add(e.target)
  return t.events.filter(e=>!omitted.has(e.id)&&!['undo','unlink'].includes(e.action))
}
export function viewOf(t,drafts=[],today=''){
  let state=t.promised?'promised':'waiting',role=t.initial?.role||t.role,opinion=role==='decision'?'待本人决定':'未记录'
  let contact=t.origin.folder==='sent'?'已在发件记录中':'未发送',decision,review=false,scope='',reply,proof,question='',last,change=''
  let deadline=t.initial?.decision??t.decision,deadlineRaw=t.decisionRaw
  let latestReport=0,latestContact=0,signal,lastFact
  const historical=new Set()
  const events=activeEvents(t),pending=[],links=[]
  const approved=new Map(events.filter(e=>e.action==='accept').map(e=>[e.target,e]))
  const eligible=new Set(events.filter(e=>e.action==='note'||['answer','reported'].includes(approved.get(e.id)?.type||e.type)).map(e=>e.id))
  for(const e of events){
    if(e.action==='edit'&&Object.hasOwn(e.fields||{},'decision'))deadline=e.fields.decision
    if(['decide','need','reopen'].includes(e.action)){last=undefined;proof=undefined}
    if(e.action==='edit'&&e.role){
      role=e.role
      if(role==='decision'&&!decision)opinion='待本人决定'
      if(role!=='decision'&&opinion==='待本人决定')opinion='未记录'
    }
    if(e.action==='decide'){
      decision=e;opinion='本人已记录';role='wait';review=false;question=''
      if(!['verified','cancelled'].includes(state))state='waiting'
      change='内部方向已记录，仍需核对执行结果'
    }
    if(e.action==='need'){opinion='需补证';role='wait';state='waiting';review=false;question='';change='已记下待补材料，尚需核对反馈'}
    if(e.action==='sent'||e.action==='partial')contact=e.action==='sent'?'服务商已接受':'部分接受 · 待核对'
    if(e.action==='note'){state='review';proof=e;change='已补线下反馈，等本人核实'}
    if(e.action==='verify'){
      if(e.basedOn&&!eligible.has(e.basedOn)){
        state='changed';review=true;opinion='需补证';change='核验依据已撤下，请复查原结论'
      }else{state='verified';proof=e;review=false;change='本人已核实'}
    }
    if(e.action==='cancel'){state='cancelled';review=false;change='本人已确认取消'}
    if(e.action==='reopen'){state='waiting';change='已恢复跟进';review=false}
    if(!['link','observed'].includes(e.action))continue
    const accepted=approved.get(e.id)
    const type=accepted?.type||e.type
    if(type==='candidate'){pending.push(e);continue}
    const closed=['verified','cancelled'].includes(state)
    const item=accepted?{...e,type}:e
    links.push(item)
    // IMAP header scans and later body reads can arrive in different orders.
    // Keep older evidence in the history without overriding a newer answer.
    const at=e.source.stamp||0
    if(at&&at<latestReport&&e.action==='observed'){
      historical.add(e.id)
      continue
    }
    if(!at||at>=latestContact||e.action==='link'){
      reply=item
      contact=type==='header'?'收到回信 · 仅标题':'收到回复'
      latestContact=Math.max(latestContact,at)
    }
    if(['header','receipt'].includes(type)){
      if(!change)change=type==='header'?'只见回信标题，正文尚待核对':'有来信，已查正文中未见本项结果'
      continue
    }
    if(e.action==='observed'){
      latestReport=Math.max(latestReport,at)
      // Preserve every citation, but re-reading or receiving the same fact
      // must not create another decision or invalidate a recorded answer.
      const fact=JSON.stringify([type,e.source.from,e.source.quote,e.ask,e.question,e.scope,
        timePhrase(e.question||e.source.quote)?e.source.date:''])
      if(lastFact===fact)continue
      lastFact=fact
    }
    const confirmed=!accepted||['answer','reported','conflict'].includes(type)
    const conflict=type==='conflict'||confirmed&&e.scope&&scope&&scope!==e.scope
    if(confirmed&&e.scope)scope=e.scope
    if(!conflict&&!e.ask&&['progress','promise'].includes(type)&&['review','reported'].includes(state))continue
    last=item
    signal=item
    if(conflict){
      state='changed';review=true;opinion=decision?'原意见需复查':'需补证'
      change=decision?'新证据与原意见可能冲突':'有变更，需对照原文核实'
    }else if(!closed&&!review){
      if(type==='progress'){state='progress';change='有新进展，尚未核实结果'}
      if(type==='promise'){state='promised';change='对方给出新承诺'}
      if(['answer','reported'].includes(type)){
        state=type==='reported'?'reported':'review';proof=item;change=scope==='out'?'范围已有答复，仍需验证交付条件':scope==='in'?'首期范围与排期可能冲突':'有具体答复，请对照预期核验'
      }
    }
    if(confirmed&&['decision','reply'].includes(e.ask)){
      if(closed){state='changed';review=true;change='结案后收到新请求，需复核'}
      role=e.ask;question=e.question||e.source.quote
      if(role==='decision'){
        opinion=review&&decision?'原意见需复查':'待本人决定'
        const time=decisionTime(question)
        if(time||decision){deadlineRaw=time;deadline=resolveDay(time,e.source.date)}
      }
    }
  }
  const linked=drafts.filter(d=>d.matterIds?.includes(t.id)&&d.box===t.box)
  const draft=linked.find(d=>d.delivery)||linked[0]
  if(draft)contact=draft.delivery?.state==='partial'?'部分接受 · 待核对':draft.delivery?'发送待核':'草稿已保存'
  const closed=['verified','cancelled'].includes(state)
  const missing=['waiting','promised','progress'].includes(state)
  const reviewDue=!!today&&!!t.review&&t.review<=today
  const changed=t.updated>t.seen
  const near=followingDay(today)
  const endOfDay=!!(!closed&&role!=='info'&&(
    review||role==='reply'||(role==='decision'&&(!deadline||deadline<=near))||
    (role==='mine'&&(!t.dueDay||t.dueDay<=near))||
    (t.review||t.dueDay)&&(t.review||t.dueDay)<=near))
  const reminderKey=[signal?.id||'start',deadline||'',t.review||'',t.dueDay||'',role,review?'review':''].join('-')
  const date=role==='decision'?deadline:role==='mine'?t.dueDay:t.review||t.dueDay
  const urgent=!!(!closed&&role!=='info'&&(review||date&&date<=today&&['decision','mine'].includes(role)))
  return {...t,role,state,reminderKey,endOfDay,decision:deadline,decisionRaw:deadlineRaw,closed,contact,opinion,decisionLog:decision,question,reviewConflict:review,scope,reply,proof,last,links,pending,missing,changed,reviewDue,urgent,draft,historical,
    change:change||'已开始跟进，已查范围内未见结果'}
}

export function guidance(t){
  if(t.closed)return {lead:'记录已保留，出现矛盾证据时再复查。',ask:'还有哪些条件发生变化？'}
  if(t.reviewConflict)return {lead:'先核对两次说法的适用范围，原意见暂不沿用。',ask:'上次结论哪一条已变？谁确认了新条件？',risk:'沿用旧结论可能造成错误承诺。',first:'请原确认方补充书面依据',cost:'需要等待复核',other:'召集相关方重新确认',trade:'占用会议时间'}
  if(t.need&&t.role==='wait'&&t.missing)return {lead:'已记下要补充的材料，等落实人答复。',ask:t.need}
  if(t.decisionLog&&t.missing&&t.role==='wait')return {lead:'内部方向已记录。等执行方反馈，核实前保留原约定。',ask:t.need||t.expected}
  if(t.kind==='scope'){
    if(t.scope==='in'&&t.role==='decision')return {lead:'客户要求的范围与已有排期可能冲突，需要选择沟通方向。',ask:'先谈分期，还是维持范围重新排期？',risk:'双方重新确认前，原约定仍需保留。',first:'先谈分期，书面确认首期边界',cost:'需要客户接受分阶段验收',other:'维持完整范围，重新评估交付日期',trade:'原交付窗口可能顺延'}
    if(t.scope==='out')return {lead:'范围已有反馈，进测、通过和现场验证仍需分别核对。',ask:'哪项测试已通过？现场验证由谁确认？'}
    return {lead:'先向项目组核对验收条件，暂不对外确认交付日。',ask:t.expected+'。',risk:'内部进测时间无法证明客户可用。'}
  }
  if(t.role==='decision')return {lead:'先核对授权边界和影响，再定方向。',ask:t.question||t.origin?.quote||t.quote,risk:'未核实的范围和时限可能形成额外承诺。',first:'沿用现有授权，补齐依据后再决定',cost:'可能延后答复',other:'明确本次例外的范围、期限及责任人',trade:'需核对额外资源和权限'}
  if(t.role==='reply')return {lead:'本人需要回应，先核对原信要求。',ask:t.expected}
  if(t.role==='mine')return {lead:'核对我方答应的内容和时间，未发出前不算履约。',ask:'承诺的材料是否发出并获确认？'}
  if(t.kind==='product')return {lead:'区分版本能力、单一环境实测与现场可用性。',ask:'目标平台是否完成对接和性能验证？'}
  if(t.role==='unknown')return {lead:'核对请求对象及正文，再确定由谁处理。',ask:'这项请求是否确实发给本人？'}
  if(['change','info'].includes(t.role))return {lead:t.reason||'供查阅',ask:'这项变化会影响已有约定吗？'}
  return {lead:t.missing===false?'对照预期检查已有答复，材料不全可退回补证。':'只追问尚缺的结果。',ask:t.expected}
}
export function internalDraft(items,mode='follow'){
  const t=items[0]
  if(!t)return ''
  if(mode==='direction')return t.decisionLog?'请按以下内部意见推进，未经双方确认，请勿向外承诺。\n'+t.decisionLog.note+'\n请反馈执行安排及确认依据。':''
  if(mode==='reply')return /参会|出席|参加/.test(t.origin.quote)?'您好，已收到会议安排。我会核对日程后回复能否参加。':'您好，已收到您的请求。我会核对相关情况后答复。'
  const need=items.filter(i=>sameBox(t,i)&&i.group===t.group&&!i.closed&&(mode==='ask'||i.missing)&&i.role!=='info')
  if(!need.length)return ''
  const lines=need.map((i,n)=>{
    const s=(i.need||i.expected).replace(/[。？?]+$/,'')
    return (need.length>1?(n+1)+'．':'')+(s.startsWith('请')?s:'请反馈'+s)+'。'
  })
  if(need.some(i=>i.kind==='scope'&&i.plan))lines.push('请分开说明测试结论与现场验证安排。')
  return ['大家好，',...lines,'谢谢。'].join('\n')
}
// Outward copy is assembled from positive, bounded capabilities. It never
// interpolates original text, subject, recipients, filenames or estimates.
export function outwardDraft(t){
  const text=[t.origin.quote,...(t.milestones||[]).map(x=>x.quote)].join('\n')
  if(t.kind!=='product'||t.role==='unknown'||sensitive(t.origin.title+' '+text)||t.sensitive||t.reviewConflict||t.closed)return ''
  if(/不再支持|尚不支持|暂不支持|已撤回|待撤回|已回滚|禁止外传|仅供内部|严禁转发|内部机密/.test(text))return ''
  const features=[]
  if(/混闪.{0,12}支持.{0,10}卷常驻\s*ssd\s*缓存/i.test(text)&&!/(?:不|暂未|尚未)支持.{0,10}卷常驻/i.test(text))features.push('在混闪环境中让指定卷常驻 SSD 缓存')
  if(/支持单独更换缓存盘/.test(text)&&!/(?:不|暂未|尚未)支持单独更换缓存盘/.test(text))features.push('单独更换缓存盘')
  return (features.length?'该版本支持'+features.join('，并支持')+'。':'')+'针对贵方平台和负载，建议先完成对接和性能验证，再确认验收指标。'
}
export const windowLabels={request:'客户要求',plan:'内部计划',decision:'决策窗口',review:'复查日'}
export function datesOf(t){
  return Object.entries(windowLabels).flatMap(([k,n])=>{
    const raw=t[k+'Raw']
    if(!raw&&!t[k])return []
    return [n+' '+(t[k]||'')+(raw&&raw!==t[k]?(t[k]?'（'+raw+'）':raw):'')]
  })
}
const suggestedQuestions={
  meeting:'逐项答复和时间表是否已给齐？',
  network:'技术可行性是否已确认，优化排到哪天？',
  repro:'能否复现，下一步由谁验证？',
  tuning:'调优前后有何差异，还有什么遗留问题？'
}
export function agendaData(items,day){
  if(!items.length||items.some(i=>!sameBox(items[0],i)))return null
  const key=s=>JSON.stringify([s.id,s.attachment||'',s.page||''])
  const byTime=(a,b)=>String(a.date||'').localeCompare(String(b.date||''))||(a.stamp||0)-(b.stamp||0)
  const sourcesOf=t=>[t.origin,...(t.links||[]).map(l=>l.source)].sort(byTime)
  const sources=[...new Map(items.flatMap(sourcesOf).map(s=>[key(s),s])).values()].sort(byTime)
  const numbers=new Map(sources.map((s,i)=>[key(s),i+1]))
  const entries=items.map((t,i)=>{
    const g=guidance(t),applied=activeEvents(t)
    const previous=applied.filter(e=>e.action==='decide').at(-1)
    const feedback=applied.filter(e=>e.action==='note').at(-1)
    const prompt=t.role==='wait'&&!t.reviewConflict&&!t.decisionLog&&!t.need?suggestedQuestions[t.kind]||g.ask:g.ask
    const who=t.role==='decision'?'会上要定':t.role==='mine'?'我方核对':t.role==='reply'?'本人答复':'问 '+(t.owner||'负责人待确认')
    const detail=t.last?trimText(t.last.source.quote,110):''
    const missing=t.need||t.expected
    return {id:t.id,title:t.label,topic:t.topic,state:outcomes[t.state]||'尚未跟进',
      previous:previous?[previous.when,previous.who,previous.note].join(' · '):'',
      change:detail?[(t.reviewConflict?'说法待核':'新反馈'),detail].join(' · '):t.change||t.reason,
      note:feedback?[feedback.when,feedback.who,feedback.note].join(' · '):'',
      question:who+'　'+prompt,
      choices:(t.role==='decision'||t.reviewConflict)&&g.first?g.first+'（'+g.cost+'） / '+g.other+'（'+g.trade+'）':'',
      missing:missing===prompt?'':missing,
      dates:[...datesOf(t),t.due&&'原定 '+t.due].filter(Boolean).join(' · '),
      refs:[...new Set(sourcesOf(t).map(s=>numbers.get(key(s))))].map(n=>'['+n+']').join(' ')}
  })
  return {title:'内部会前提纲 · '+day,mailbox:items[0].mailbox,entries,
    topic:items.every(t=>t.topic===items[0].topic)?items[0].topic:'',
    sources:sources.map((s,i)=>'['+(i+1)+'] '+[s.date,s.title,s.attachment,s.page].filter(Boolean).join(' · '))}
}
export function agendaOf(items,day){
  const agenda=agendaData(items,day)
  if(!agenda)return ''
  const blocks=[agenda.title,[agenda.topic,agenda.mailbox,items.length+' 项'].filter(Boolean).join(' · ')]
  for(const [n,e] of agenda.entries.entries()){
    blocks.push([(n+1)+'．'+(agenda.topic?'':e.topic+' · ')+e.title+'　'+e.state+' '+e.refs,
      e.previous?'上次意见　'+e.previous:'', '变化　'+e.change,e.note?'线下　'+e.note:'',e.question,
      e.choices?'可选　'+e.choices:'',e.missing?'核对　'+e.missing:'',e.dates].filter(Boolean).join('\n'))
  }
  blocks.push('依据（按时间排列）\n'+agenda.sources.join('\n'))
  return blocks.join('\n\n')
}
export function rating(t){
  if(t.closed)return -1
  return (t.urgent?100:0)+(t.reviewDue?40:0)+(t.changed?12:0)+({decision:32,reply:25,mine:21,wait:20,unknown:10,change:6,info:0}[t.role]||0)
}

// One routine briefing per day while the app is running. Persistent matter
// signals can interrupt it only once per new decision window or contradiction.
export function noticeBatch(rows,today,saved={}){
  const daily=new Set(saved.day===today&&Array.isArray(saved.ids)?saved.ids:[])
  const held=new Set(Array.isArray(saved.held)?saved.held:[])
  const fresh=new Map()
  for(const row of rows){
    if(!row.id||daily.has(row.id)||row.keep&&held.has(row.id))continue
    if(!row.urgent&&saved.digest===today)continue
    fresh.set(row.id,row)
  }
  let digest=saved.digest
  for(const row of fresh.values()){
    daily.add(row.id)
    if(row.keep)held.add(row.id)
    if(!row.urgent)digest=today
  }
  return {count:fresh.size,next:{day:today,digest,ids:[...daily].slice(-2000),held:[...held].slice(-2000)}}
}
