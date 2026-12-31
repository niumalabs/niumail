import {currentText,sceneOf,structured,stageOf,tableRows,boilerplate,isReply} from './insights.js'
// Extract exact excerpts only. Keep advice separate from statements by the sender.
import {timePhrase,milestone} from './executive.js'
import {dateKey,weekStart} from './mail.js'
const request=/请示|待审批|待确认|待回复|征求意见|请批示|请指示|请审阅|(?:(?<!申)请|烦请|麻烦|需要您|务必|还需|仍需|需在|须在).{0,48}?(?:确认|核对|定夺|决定|签字|审批|批准|批复|审核|审阅|签署|同意|回复|答复|回信|反馈|提交|填写|补充|协调|处理|更新|参加|安排|提供|发送|完成|审查|查收并|报送|转发|上传|准备)|(?:前|之前)(?:提供|提交|确认|回复|反馈)|\b(?:action required|please (?:review|approve|reply|send|confirm|provide|submit)|requested your review|approval required|can you|could you)\b/i
const negative=/无[须需]|不[必用]|不需要|请勿|勿回|免回复|仅供|已(?:经)?(?:确认|审批通过|回复|提交|解决)(?:[，。；]|$)|do not reply|no (?:action|reply|response) (?:is )?(?:needed|required)/i
const danger=/延期|推迟|延误|逾期|风险|阻塞|阻断|受阻|超出|超过.{0,12}上限|超预算|故障|无法按期|尚未解决|未通过|暂停|暂缓|存在冲突|\b(?:delayed|blocked|at risk|overdue|failed)\b/i
const safe=/无(?:明显|交付)?风险|没有风险|风险(?:已)?(?:解除|关闭|消除)|不会?延期|未延期|未超过|故障已(?:解决|修复)|没有延期|无延期|无需延期|未发现风险|未见风险|没有超出|未超出|风险已解决|no (?:risk|delay)|risk resolved/i
const changed=/勘误|更正|撤回此前|以此为准|新增|变更|改为|改至|调整|更新|取消|修复|变动|变为|替换|从.{1,48}改到|\b(?:changed|added|updated|cancelled|fixed)\b/i
const progress=/已(?:经)?(?:完成|通过|交付|确认|发布|上线|签署|提交|解决|启动|安排|验收|进入|转入|批准|同意)|尚未|未发布|未上线|开发中|测试中|验证中|进行中|计划|预计|正在|进展|进入.{0,12}阶段|\b(?:in progress|released|completed|approved|testing|scheduled)\b/i
const day=String.raw`(?:(?:20\d{2}[-年/.])?\d{1,2}[-月/.]\d{1,2}日?|今天|今日|明天|明日|后天|(?:本|下)?(?:周|星期)[一二三四五六日天]|本?月底)`
const clock=String.raw`(?:(?:[01]?\d|2[0-3])[:：][0-5]\d|[零一二三四五六七八九十\d]{1,3}\s{0,3}点半?)`
const hour=String.raw`(?:(?:上午|下午|晚上|中午|今晚|下班)(?:\s{0,3}${clock})?|${clock})`
const time=String.raw`(?:${day}(?:\s{0,3}${hour})?|${hour})`
const when=new RegExp(String.raw`(?:截至|截止(?:到|时间)?[：:]?|最迟|不晚于|务必于)\s{0,4}${time}|${time}\s{0,4}(?:之前|以前|前|截止|为止)|\b(?:by|before|due)\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|today|\d{1,2}:\d{2})\b`,'i')
function sentences(body){
  const rows=[]
  for(const line of body.split(/\r?\n/)){
    if(/^\s*>/.test(line))continue
    for(const s of line.match(/[^。！？；;!?]+[。！？；;!?]?/g)||[]){
      const text=s.trim()
      if(text.length>1&&!boilerplate(text)&&!/^\|.*\|$/.test(text))rows.push(text.slice(0,300))
      if(rows.length>=600)return rows
    }
  }
  return rows
}
const team=/(?:请|由|安排|还需|需要)(?:各)?([\u4e00-\u9fff]{0,8}?(?:项目组|小组|团队|同事|人员|研发中心|部门|负责人|测试组|研发部))|((?:研发|项目|实施|测试|销售|产品|交付|技术)(?:团队|中心|人员|同事|组|部))(?:将|会|安排|牵头|负责|配合)|请([\u4e00-\u9fff]{2,4})(?=下周|明天|牵头|负责)/
const assigned=/(?:请|麻烦|由|烦请)\s*(@[\w\u4e00-\u9fff]{2,5}?(?=本周|下周|负责|完成|\s|，)|[\u4e00-\u9fff]{1,3}(?:总|经理|老师)|[\u4e00-\u9fff]{2,4}(?=、[\u4e00-\u9fff]{2,4}(?:提前|负责|跟进)))/
const teamPlan=/牵头|配合|安排|将落实|请.{0,12}(?:确认|提交|办理|核对|准备|同步|验证|提供|写清|负责)/
export function extractNotes({body='',title='',mailbox='',cc='',to=''}){
  const prefix=currentText(body||'')
  const fresh=prefix.slice(0,64000)
  const lines=sentences(fresh)
  const subject=(title||'').slice(0,500)
  const addresses=s=>String(s).toLowerCase().match(/[-\w.+%]+@[\w.-]+/g)||[]
  const copied=!!mailbox&&addresses(cc).includes(mailbox.toLowerCase())&&!addresses(to).includes(mailbox.toLowerCase())
  const reply=isReply(subject)
  const scene=sceneOf(subject,fresh)
  const details=structured(scene,subject,fresh)
  const facts=details.facts
  const special=['发票','火车票','航班','酒店','域名变更','开源发布'].includes(scene)
  const events=[]
  function item(kind,text,extra={}){
    const start=fresh.indexOf(text)
    return {kind,text,start,subject:start<0,...extra}
  }
  function add(kind,text,extra){
    if(text&&!facts.some(f=>f.kind===kind))facts.push(item(kind,text,extra))
  }
  let action='',risk='',change='',progressLine=''
  if(!special){
    for(const s of lines){
      const actor=s.match(team)?.slice(1).find(Boolean)||s.match(assigned)?.[1]||s.match(/([\u4e00-\u9fff]{2,4}(?:\/[\u4e00-\u9fff]{2,4})+)(?=需要|负责|安排)/)?.[1]
      const requestLine=s.split(/[，,]/).some(part=>request.test(part)&&!negative.test(part))
      const group=copied&&requestLine||actor&&(requestLine||teamPlan.test(s)&&!negative.test(s))||scene==='产品周报'&&requestLine&&!/请您|请你/.test(s)
      const isRisk=s.split(/[，,]/).some(part=>(danger.test(part)||/时间待定|晚于.{0,10}计划|仍未解决|尚不支持|未达标/.test(part))&&!safe.test(part)&&!/风险点和行动建议|后续风险点|故障.{0,10}已解决/.test(part))
      const status=milestone(s)
      const stage=['已处理','已定稿','待定'].includes(status)?status:stageOf(s)
      const isProgress=progress.test(s)||stage&&stage!=='计划中'||/转入|将于.{0,24}(?:测试|交付|发版|开发|上线)|给出.{0,8}排期|交付到位/.test(s)
      const isChange=changed.test(s)&&!/无变化|无变更|未变更|没有变化/.test(s)
      const kind=group?'团队动作':requestLine?'动作':isRisk?'风险':isChange?'变化':isProgress?'进度':''
      if(!kind)continue
      const deadline=s.match(when)?.[0]||timePhrase(s)
      const event=item(kind,s,{stage,actor,deadline})
      events.push(event)
      if(kind==='动作')action||=s
      if(isRisk)risk||=s
      if(kind==='变化'&&!/^\|/.test(s))change||=s
      if((kind==='进度'||stage==='有进展'&&s!==action&&s!==risk)&&!/^.{0,18}下周规划/.test(s)){
        if(!progressLine||/转入测试|已于.{1,12}发布|正式推出/.test(s)&&!/转入测试|已于.{1,12}发布|正式推出/.test(progressLine))progressLine=s
      }
    }
    if(!reply){
      if(request.test(subject)&&!negative.test(subject)&&!team.test(subject)&&!assigned.test(subject)&&!lines.some(s=>negative.test(s)))action||=subject
      if(danger.test(subject)&&!safe.test(subject)&&!lines.some(s=>safe.test(s)))risk||=subject
      if(changed.test(subject))change||=subject
      if(progress.test(subject))progressLine||=subject
    }
    if(action){
      add('动作',action)
      const deadline=action.match(when)?.[0]||(!reply&&request.test(subject)&&subject.match(when)?.[0])
      if(deadline)add('时限',deadline,{subject:!action.includes(deadline)||!fresh.includes(action),start:fresh.indexOf(action)+action.indexOf(deadline)})
    }
    add('风险',risk)
    const group=events.find(e=>e.kind==='团队动作')
    if(group)facts.push(group)
    add('变化',change)
    add('进度',progressLine,{stage:progressLine&&stageOf(progressLine)})
    for(const row of tableRows(fresh)){
      events.push({...row,actor:row.owner,kind:row.owner?'团队动作':'进度',stage:row.owner?'计划中':stageOf(row.status+" "+row.detail)})
    }
    if(!facts.some(f=>f.kind==='团队动作')&&events.some(e=>e.owner))facts.push(events.find(e=>e.owner))
    if(scene==='产品周报'||scene==='项目跟进'){
      const plan=events.find(e=>e.stage==='计划中'&&e.kind==='进度'&&e.text!==progressLine)
      if(plan)facts.push({...plan,kind:'计划'})
    }
  }
  if(!facts.length||facts.every(f=>f.subject)&&!special)add('摘要',lines[0])
  else if(action&&facts.every(f=>['动作','时限'].includes(f.kind)))add('摘要',lines.find(s=>s!==action))
  const suggestion=details.suggestion||(risk?
    /报价|折扣|上限|预算/.test(risk)?'建议核对价格上限和审批条件。':
    /延期|推迟|延误|逾期|交付|发版时间|delay/i.test(risk)?'建议确认新的交付时间和受影响范围。':'建议核实影响范围和当前处理情况。':
    lines.some(s=>/未发布|测试中|验证中|未上线|转入测试/.test(s))?'仍需核实正式发布状态，暂勿据此承诺上线。':'')
  return {facts,suggestion,events,scene,fresh,limited:prefix.length>fresh.length,history:prefix.length<(body||'').trimEnd().length}
}
export function fact(m,kind){return m.notes?.facts.find(f=>f.kind===kind)}
export function stamp(m){return m.stamp||Date.parse(m.date+'T'+(m.time||'00:00'))||0}
export function category(m,tab){
  if(tab==='全部')return true
  if(tab==='需回应')return m.state==='待处理'||!m.state&&!!fact(m,'动作')
  if(tab==='风险')return !!fact(m,'风险')
  if(tab==='团队动作')return !!fact(m,'团队动作')
  if(tab==='进度变化')return !!(fact(m,'团队动作')||fact(m,'进度')||fact(m,'变化'))
  if(tab==='知悉')return !!m.body?.trim()&&!m.clipped&&!m.attachmentCount&&!m.state&&!['需回应','风险','进度变化'].some(t=>category(m,t))
  return false
}
export function rank(m,today){
  if(m.state==='已完成')return 9
  if(m.due&&m.due<=today)return 0
  if(m.reply&&m.state==='待处理'||category(m,'需回应')&&(fact(m,'时限')||/紧急|urgent/i.test(m.title)))return 1
  if(category(m,'风险'))return 2
  if(category(m,'需回应'))return 3
  if(m.priority==='关注'||m.state==='等回复')return 4
  return category(m,'进度变化')?5:6
}
// Small, deterministic query vocabulary. Unknown words remain literal constraints.
export function queryFor(raw,today){
  let text=raw.trim().toLowerCase()
  const period=text.match(/^(今天|今日|昨天|本周|这周|上周|最近七天|最近7天)/)?.[0]
  let start='',end=today
  if(period){
    const shift=(day,n)=>{const d=new Date(day+'T12:00');d.setDate(d.getDate()+n);return dateKey(d)}
    const monday=weekStart(today)
    if(period==='昨天')end=shift(today,-1)
    if(period==='上周')end=shift(monday,-1)
    start=period==='上周'?shift(monday,-7):/本周|这周/.test(period)?monday:period.startsWith('最近')?shift(today,-6):end
    text=text.slice(period.length).replace(/^的/,'').trim()
  }
  const intent=text.match(/(需要我回复|需要我处理|需要回复|需回应|有风险|进度变化|仅知悉|未读|等回复|待处理)(?:的邮件|邮件|的)?$/)?.[1]
  if(intent)text=text.slice(0,text.lastIndexOf(intent)).trim()
  if(period||intent)text=text.replace(/的?邮件$/,'').replace(/^(?:来自|发件人[:：]?)|发来的?$/g,'').trim()
  const terms=text.split(/\s+/).filter(Boolean)
  return {text,period,intent,start,end,match(m){
    if(period&&(!m.date||m.date<start||m.date>end))return false
    if(intent&&!(intent==='未读'?m.unread:['等回复','待处理'].includes(intent)?m.state===intent:
      category(m,{'有风险':'风险','仅知悉':'知悉','进度变化':'进度变化'}[intent]||'需回应')))return false
    const hay=[m.title,m.from,m.notes?.fresh??m.body,m.notes?.scene,...(m.attachmentNames||[]),m.mailbox,m.repo,m.product,m.date,...(m.tags||[])].join(' ').toLowerCase()
    return terms.every(t=>hay.includes(t))
  }}
}

export function mayFold(m){
  return !!m.remote&&!m.remote.offline&&/^[0-9a-f]{64}$/.test(m.id)&&!m.priority&&!m.star&&!m.starred&&!m.due&&!m.reply&&!m.todo&&
    !m.unknown&&!m.notes.limited&&!fact(m,'时限')&&['一般邮件','企业通知'].includes(m.notes.scene)&&category(m,'知悉')
}
