// Pure, local interpretation shared by the reader and the workspace. Excerpts
// always point into the decoded message. Suggestions never become evidence.
import {currentText,sceneOf,tableRows,boilerplate,isWeekly,stageOf} from './insights.js'
import {dateKey,weekStart} from './mail.js'

export const lanes={decision:'需要我决定',reply:'需要我回应',wait:'我在等的结果',mine:'我答应的事情',change:'值得关注的变化',info:'仅需知悉'}
export const roles={...lanes,unknown:'归属待确认'}
export const titles={meeting:'专题会与问题答复',network:'网络支持与优化排期',repro:'偶发故障复现',tuning:'性能调优',scope:'首期验收范围',product:'平台适配验证'}
const expected={
  meeting:'专题会纪要、问题逐项答复和优化时间表',
  network:'兼容性与支持能力的可行性结论、优化排期',
  repro:'故障复现记录。若能复现，请附修复和复测安排',
  tuning:'调优前后对比数据及遗留问题',
  scope:'客户对首期验收范围的明确答复和确认记录',
  product:'目标平台的对接、性能验证结果及适用条件'
}
export const plainTitle=t=>String(t||'').replace(/^(?:(?:re|fw|fwd|转发|回复|答复)\s*[:：]\s*)+/i,'').replace(/\s+/g,' ').trim()
export const trimText=(s,n=80)=>String(s||'').replace(/\s+/g,' ').trim().slice(0,n)
export const sensitive=s=>/仅供内部|内部资料|仅限内部|严禁转发|禁止外传|禁止对外|不得外发|未经授权|不对外|保密|机密|薪资|工资|薪酬|人事|任命|任免|处分|涉密|身份证|验证码|董事会|并购|收购|财报|离职|裁员|密级|confidential/i.test(s)
export const freshBody=m=>{
  const text=currentText(String(m.body||'').slice(0,64000))
  const footer=/^[\t 　]*(?:此致|祝好[!！。]?|顺颂商祺|敬上|Best regards|Kind regards|Sent from my .+|来自我的.+客户端|发自我的.+|免责声明)[，,：: ]*\r?$/im.exec(text)
  return text.slice(0,footer?.index).trimEnd()
}
export const addresses=s=>[...new Set(String(s||'').toLowerCase().match(/[-\w.+%]+@[\w.-]+/g)||[])]
export function isOwn(m){
  const own=String(m.mailbox||'').toLowerCase()
  const from=addresses(m.from)
  return m.folder==='sent'&&!!own&&from.length===1&&from[0]===own
}
export function validDay(v){
  return typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&dateKey(new Date(v+'T12:00'))===v
}
export function followingDay(day){
  if(!validDay(day))return ''
  const d=new Date(day+'T12:00')
  d.setDate(d.getDate()+1)
  return dateKey(d)
}
const timing=/(?:(?<![\d.vV])(?:20\d\d\s*年\s*)?\d{1,2}\s*月\s*\d{1,2}\s*[日号]|(?<![\d.vV])20\d\d[-/.]\d{1,2}[-/.]\d{1,2}|(?:本|下下?|这)?(?:周|星期|礼拜)[一二三四五六日天初末内]|今天|今日|明天|明日|后天|本?月底|今晚)(?:\s*(?:上午|下午|中午|晚上|早上|下班))?(?:\s*\d{1,2}(?:[:：]\d\d|点半?))?(?:之前|前|内)?|(?:[01]?\d|2[0-3])[:：][0-5]\d\s*(?:之前|前|截止)/i
export const timePhrase=text=>String(text||'').match(timing)?.[0]||''
// Keep vague windows verbatim. A review day must never invent a deadline.
export function resolveDay(raw,base){
  const s=String(raw||'').replace(/\s/g,'')
  const m=s.match(/^(?:(20\d\d)[年./-])?(\d{1,2})[月./-](\d{1,2})(?:日|号|(?=\D|$))/)
  if(m){
    if(!m[1]&&!validDay(base))return ''
    const d=[m[1]||base.slice(0,4),m[2].padStart(2,'0'),m[3].padStart(2,'0')].join('-')
    return validDay(d)&&!(!m[1]&&d<base)?d:''
  }
  if(!validDay(base))return ''
  const w=s.match(/^(下下?|本|这)?(?:周|星期|礼拜)([一二三四五六日天])/)
  if(w){
    const d=new Date(weekStart(base)+'T12:00')
    d.setDate(d.getDate()+({下:7,下下:14}[w[1]]||0)+'一二三四五六日'.indexOf(w[2].replace('天','日')))
    // Bare weekday names pointing into the past are ambiguous. Keep the
    // original words without inventing a due date in another week.
    return !w[1]&&dateKey(d)<base?'':dateKey(d)
  }
  if(/^(今[日天晚]|明[日天]|后天|\d{1,2}[:：])/.test(s)){
    const d=new Date(base+'T12:00')
    d.setDate(d.getDate()+(/^明/.test(s)?1:/^后/.test(s)?2:0))
    return dateKey(d)
  }
  return ''
}
// A delivery date mentioned in a question is not a deadline for replying.
// Only take a date tied to the act of authorising or deciding.
export function decisionTime(body){
  const text=String(body||'')
  for(const part of text.split(/[，,。；;！？\n]/)){
    const verb=part.search(/决定|批复|审批|批示|批准|签批|拍板|定夺|授权|审定|选定|选[择取]|定一下|定下|是否同意|是否允许|指示|approve/i)
    if(verb<0)continue
    const before=part.slice(0,verb).split(/交付|进测|发版|验收|上线|测试|提交|到场|发布|部署/).at(-1)
    const at=[...before.matchAll(new RegExp(timing.source,'ig'))].at(-1)?.[0]
    if(at)return at
  }
  const label=text.match(/(?:最迟决策日|决策截止(?:时间)?|批复截止(?:时间)?|审批截止(?:时间)?)[：:\s为]*([^，,。；;\n]{1,22})/)
  return label?timePhrase(label[1]):''
}
export function dateFields(body,base){
  const request=body.match(/(?:要求|约定|承诺|最晚|客户希望|客户提出)[^。；\n]{0,25}?(?:交付|上线|验收|提供服务)/)?.[0]||''
  const plan=body.match(/(?:计划|预计|将于|拟于|安排在|定于)[^。；\n]{0,28}?(?:进[入行]?测试|交付|上线|提交|发布|发版|部署)/)?.[0]||''
  const decision=decisionTime(body)
  const fields={}
  for(const [k,v] of Object.entries({request,plan,decision})){
    fields[k+'Raw']=timePhrase(v)
    fields[k]=resolveDay(fields[k+'Raw'],base)
  }
  return fields
}
export function segments(text){
  const rows=[]
  for(const m of text.matchAll(/^[ \t　]*(?!>)([^\r\n]+)/gm)){
    const line=m[1].trim()
    if(!line||/^[>＞|]/.test(line)||boilerplate(line))continue
    const index=m.index+m[0].indexOf(line)
    const numbered=/^(?:[（(]?\d{1,2}[、.．)）]|[一二三四五六七八九十]、)\s*/.test(line)
    for(const part of line.matchAll(numbered?/.+/g:/[^。！？；;!?]+[。！？；;!?]?/g)){
      const t=part[0].trim()
      if(t.length>1&&!boilerplate(t))rows.push({quote:t.slice(0,640),start:index+part.index+part[0].indexOf(t),numbered})
      if(rows.length>=600)return rows
    }
  }
  return rows
}
export function kindOf(t){
  if(/首期|一期|首批|第一阶段|分期|验收范围/.test(t)&&/是否|必[须需]|条件|含|确认|范围|要求|分期/.test(t))return 'scope'
  if(/专题会|会议纪要|逐项(?:评估)?答复|议题纪要/.test(t))return 'meeting'
  if(/复现|偶发故障|故障复测/.test(t))return 'repro'
  if(/调优|性能对比|调优前后/.test(t))return 'tuning'
  if(/(?:网络|PaaS|负载均衡|兼容性).{0,100}(?:排期|可行|支持|优化|兼容)|(?:排期|优化|可行性).{0,30}(?:网络|兼容性|PaaS)/i.test(t))return 'network'
  if(/需验证对接|对接.{0,12}验证|平台适配/.test(t))return 'product'
  return 'other'
}
const teamName=/(?:[项目产品研发测试技术实施交付运维销售商务市场财务采购法务业务售前后平台方案管理支持服务客户]{2,6}(?:负责人|同事|团队|中心|部门|人员|小组|组|部)|项目组|工作组|供应商|项目经理|各部门|各位同事|全体同事|相关人员|大家|各位)/
const personalAsk=/(?:烦请|麻烦|敬请|(?<!申)请(?!勿|假|教|参阅|查阅附件)|需要您|希望您|劳烦).{0,55}(?:确认|批示|核对|决定|定夺|拍板|批准|审批|同意|授权|审定|签字|签批|批准|选定|选择|定一下|定下|指示|批复|提供|回复|答复|反馈|协调|处理|安排|参加|参会|出席|发送|填写|补充|提交|给出|评估|审阅|review|approve)|please (?:approve|confirm|reply|provide|send|review)|can you (?:approve|confirm|provide|send)/i
const choice=/批示|批复|签批|批准|审批|审定|授权|决定|定夺|拍板|请示|定下一步|请(?:您)?定(?:一下|下|个)|选定|请.{0,12}选择|是否同意|是否允许|指示|是否批准|approve|approval required/i
const exclude=/不用|无需|无须|不必|不需要|请勿|不用回复|不再需要|免回复|仅供|不需您|未请示|已(?:经)?(?:批复|审批通过)|no (?:action|response|reply) (?:is )?(?:required|needed)/i
const personalPromise=/(?:我(?:本人)?(?:保证|承诺|负责|将会?|会|来|可以|争取|计划|预计|于|在|今|明|本周|下周|周|月底|给|发|提供|提交|回复|跟进|确认|整理|补充|安排)|(?:由我|我这边)(?!们)|I(?: will|'ll| shall))/i
const promiseVerb=/给|答复|回复|确认|提供|补充|发送|发[你您给出]|提交|反馈|完成|跟进|交付|安排|协调|落实|提交|整理|签署|处理|deliver|reply|share|send|confirm/i
export const explicitlyAsks=t=>!exclude.test(t)&&(personalAsk.test(t)||/请示|请批示|请指示|请定下一步|请决定|请审批|请批准|请拍板|请定夺|请授权|请批复|请签批|approval required/i.test(t))
export function roleFor(m,t,aliases=''){
  if(isOwn(m)){
    if(personalPromise.test(t)&&promiseVerb.test(t)&&!/(?:已经|我已|我不|暂不|无法|不能|我能否|我是否|如果|若|假如|争取|预计|计划|我问|我说|我希望)/.test(t))return 'mine'
    if(explicitlyAsks(t))return 'wait'
    return ''
  }
  if(m.folder==='sent'||m.folder==='drafts'||!explicitlyAsks(t))return ''
  const own=String(m.mailbox||'').toLowerCase(),to=addresses(m.to)
  const names=String(aliases).split(/[，,；;、\s]+/).filter(n=>n.length>=2&&n.length<=40&&!/^(领导|各位|同事|经理|负责人|团队|部门|大家)$/.test(n))
  const mention=[own,...names].filter(n=>n.length>1).some(n=>{
    const i=t.toLowerCase().indexOf(n.toLowerCase())
    return i>=0&&/(?:^|[，、:：,。 \t]|请|由|@|麻烦)$/.test(t.slice(0,i))&&/^[\s，,：:、]*(?:请|烦请|麻烦|需要|于|下周|本周|周|今天|明天|审批|批示|批复|确认|回复|给|决定|定夺|提供|处理|补充|安排|批准|负责|反馈)/.test(t.slice(i+n.length))
  })
  const target=t.match(/(?:请|由|麻烦|交给|安排)\s*([^，。；：、]{1,14})/)?.[1]||''
  if(/请(?:各位)?领导|请(?:各|相关)?负责人|请老总|请上级|重名|同名/.test(t)&&!mention)return 'unknown'
  if(!mention&&(teamName.test(target.split(/确认|是否|批准|提供|回复|安排|协调/)[0])||/请(?:研发|测试|销售|财务|技术|实施|产品|交付)(?=确认|评估|提供|回复|安排|给出|协调|负责)/.test(t)))return 'wait'
  if(!mention&&/请\s*@?(?!您|你|于|在|尽|再|审批|批准|本周|下周|今天|明天|确认|决定|给予|给|回复|反馈|提供|安排|定下|帮忙|协助|按|先|尽快|审阅|批复|各位|周[一二三四五六日天]|是否)[\u4e00-\u9fa5]{1,4}(?:总|经理|老师|主任|同事|负责|确认|回复|批准|提供|安排)/.test(t))return 'unknown'
  const alone=to.length===1&&to[0]===own
  if(!mention&&!alone){
    if(to.length>1||addresses(m.cc).includes(own)||isWeekly(m.title))return 'info'
    return 'unknown'
  }
  return choice.test(t)?'decision':'reply'
}
function actor(t,context,role){
  if(['mine','decision','reply'].includes(role))return '我'
  return t.match(teamName)?.[0]||t.match(/(?:由|请|安排)([\u4e00-\u9fff]{2,4})(?=将|会|负责|牵头|确认|提供)/)?.[1]||context
}
const groupPlan=/(?:将落实|执行|推进|开展|安排|负责|采取|落实).{0,12}(?:行动|计划|工作|任务|事项|安排)[：:]?$/
const actionVerb=/牵头|组织|安排|完成|验证|调优|时间表|排期|提交|负责|确认|提供|准备|支持能力|答复|反馈|给出|处理|评估|优化|协调/
const statusWord=/已处理(?:完毕)?|已.{0,20}定稿|已完成|已交付|已通过|已解决|已修复|已上线|进入测试|测试中|需要验证|需验证|待定|变更|推迟|延期|风险|撤销|撤回|冲突|受阻|故障|超预算|暂缓|超出|未通过|取消|新增|预计|尚未|还未|未确认|尚不支持|不支持|改为|待验证|完成.{0,12}调试|发布了.{0,10}安装包/
function positiveStatus(t){
  const stripped=t.replace(/(?:没有|未发生|不存在|不再|未|不会|无须|无需|无)(?:延期|撤回|变更|风险|冲突|取消|推迟|故障)/g,'')
  return stripped!==t&&/^(?:本周|项目|目前|原定|计划|进度|[、，,。\s])*$/u.test(stripped)?'':stripped
}
export function milestone(t){
  t=positiveStatus(t)
  if(/待定|尚未确定|待明确/.test(t))return '待定'
  if(/尚未|未完成|未通过|待测|还需以.{0,15}(?:测试|验证)|暂不支持|不包含|未发布|未上线|无法正常/.test(t))return '待验证'
  if(/已.{0,20}定稿/.test(t))return '已定稿'
  if(/已处理(?:完毕)?|处理完成/.test(t))return '已处理'
  if(/需验证|待验证|仍需.{0,8}验证/.test(t))return '待验证'
  if(/计划(?:于|在)|最快|预计|将于|拟于|将在|入场后|测试通过后/.test(t))return '计划'
  if(/客户.{0,30}要求|要求.{0,18}交付/.test(t))return '交付要求'
  if(/(?:某客户|客户环境|实测|客户现场).{0,120}(?:性能|\d+k|写入|随机写|IOPS)/i.test(t))return '环境记录'
  if(/已通过|验证通过/.test(t))return '已通过'
  const stage=stageOf(t)
  if(['已发布','测试中','计划中','开发完成','开发中'].includes(stage))return stage
  if(/测试中|进入测试/.test(t))return '测试中'
  if(/延期|暂缓|受阻|未通过|尚未|尚不支持/.test(t))return '风险'
  if(/变更|取消|撤销|撤回|改为/.test(t))return '变更'
  if(/已完成|已交付|已解决|已上线|已启动|正式启动|完成打包|完成.{0,10}(?:部署|调试)/.test(t))return '报告完成'
  if(/某客户|客户环境|实测|客户现场/.test(t))return '环境记录'
  return '进展'
}
const reasonFor={decision:'原文明确请本人作选择或授权',reply:'原文要求本人回复或提供信息',wait:'团队负责落实，等具体结果',mine:'已发送正文中有本人承诺',info:'未见明确给本人的请求',change:'有进展或限制，未见明确请示',unknown:'缺少唯一收件人或明确点名'}
function topicHint(rows,index){
  const context=rows.slice(Math.max(index-5,0),index+1).reverse()
  for(const {quote} of context){
    const name=quote.match(/^[\s\d.、（）]*(?:关于|跟进|针对|客户|本周)?([\u4e00-\u9fa5A-Za-z0-9]{2,12}?(?:证券|银行|集团|医院|航空|大学|学校|公司))(?=要|已|将|在|本|项|客|拟|[，。：\s])/)?.[1]
      ||quote.match(/^[\s\d.、（）]*[「【]([^」】]{2,20})[」】]/)?.[1]
    if(name)return name
  }
  return ''
}
function suggest(quote,kind){
  if(kind==='scope'){
    const object=quote.match(/(?:IPv[46]\s*)?(?:负载均衡|LB|双活|容灾|高可用|备份|数据迁移)/i)?.[0]
    return object?'请确认客户是否把'+object+'列为首期验收条件，并附确认记录':expected.scope
  }
  return expected[kind]||trimText(quote.replace(/^(?:\d+[.、）)]\s*|请您?|烦请|麻烦)/,'').replace(/[。！？；]$/,''),160)
}
export function proposals(m,{aliases=''}={}){
  if(['drafts','trash'].includes(m.folder))return []
  const text=freshBody(m),subject=plainTitle(m.title),scene=sceneOf(subject,text)
  if(m.folder==='sent'&&!isOwn(m))return []
  const rows=segments(text),found=[],history=[]
  const restricted=sensitive(subject+'\n'+text)
  function record(r,role,owner='',kind=kindOf(r.quote),context=''){
    const {quote,start}=r
    const due=role==='decision'?decisionTime(quote)||decisionTime(subject):timePhrase(quote)
    const dates=dateFields(context||quote,m.date)
    if(role==='decision'){
      dates.decisionRaw=due;dates.decision=resolveDay(due,m.date)
    }
    const label=titles[kind]||trimText(quote.replace(/^\d+[、.)）]\s*/,''),48)
    const hint=kind==='scope'&&isWeekly(subject)?topicHint(rows,rows.indexOf(r)):''
    const data={...dates,kind,topic:hint||subject||'未命名议题',label,role,owner,expected:suggest(quote,kind),due,
      dueDay:resolveDay(due,m.date),quote,start,reason:reasonFor[role],milestones:[],scene,sensitive:restricted,
      promised:role==='mine'||role==='wait'&&!explicitlyAsks(quote)&&!isOwn(m)}
    if(!found.some(i=>i.start===start&&i.quote===quote))found.push(data)
  }
  if(!text.trim()){
    if(m.folder==='sent')return []
    record({quote:subject||'（仅标题）',start:-1},'unknown','','other')
    found[0].reason='只读到标题，需查看正文'
    return found
  }
  const system=['开源发布','酒店','火车票','航班','发票','域名变更'].includes(scene)||/\b(?:Pre-)?[Rr]elease\s+v?\d+\.\d+\./i.test(subject)&&/Repository:|This release has/.test(text)
  if(!system){
    let planTeam='',plan=false
    for(const [i,r] of rows.entries()){
      const t=r.quote
      if(groupPlan.test(t)){planTeam=t.match(teamName)?.[0]||'';plan=true;continue}
      if(/^(?:以上|谢谢|祝好|感谢)/.test(t)){plan=false;planTeam='';continue}
      const previous=rows[i-1]?.quote
      const greeting=previous&&/^@?[\u4e00-\u9fa5a-zA-Z]{2,10}[，,:：]$/.test(previous)?previous:''
      const role=roleFor(m,greeting+t,aliases)
      const scheduled=plan&&r.numbered&&actionVerb.test(t)
      const assigned=(/(?:牵头|负责|下周.{0,18}(?:调优|测试|提交|提供)|将.{0,8}(?:完成|提交|给出|反馈))/.test(t)&&teamName.test(t.split(/[，,]/)[0])&&actionVerb.test(t))
      const links=kindOf(t)
      const status=positiveStatus(t)
      if(statusWord.test(status)||stageOf(status)||/已(?:经)?进入.{0,15}测试|正式启动|待测|不包含|完成打包|还需以测试|将.{0,18}(?:入场|部署|测试)|要求.{0,20}交付|最快|某客户|客户环境|首期|常驻\s*ssd\s*缓存|支持单独更换缓存盘/i.test(t)){
        if(history.length<60)history.push({...r,stage:milestone(t)})
      }
      if(m.folder==='sent'&&!role)continue
      if(role&&role!=='info'||(scheduled||assigned)&&!exclude.test(t)){
        const lane=role&&role!=='info'?role:'wait'
        const surrounding=links==='scope'?rows.slice(Math.max(0,i-5),i+1).map(x=>x.quote).join('\n'):t
        record(r,lane,actor(t,planTeam,lane),links,surrounding)
      }
      if(found.length>=24)break
    }
    for(const r of tableRows(text).slice(0,24)){
      if(m.folder!=='sent'&&r.owner&&r.detail&&found.length<24)record({start:r.start,quote:r.source.slice(0,640)},'wait',r.owner,kindOf(r.task))
    }
  }
  if(m.folder==='sent')return found
  if(isWeekly(subject)&&history.length){
    // Weekly reports often mix unrelated projects. Give each independent
    // change its own excerpt, but keep the scope prerequisites with the ask.
    const scope=found.find(f=>f.kind==='scope')
    const group=history.filter(h=>!found.some(t=>t.start===h.start)&&(!scope||h.start>scope.start||scope.start-h.start>900))
    if(group.length&&found.length<24){
      const main=group.find(h=>['待定','风险','待验证','变更'].includes(h.stage))||group[0]
      record(main,'change','','other')
      const item=found.find(t=>t.start===main.start)
      item.label=trimText(main.quote,70)
      item.reason=[...new Set(group.map(r=>r.stage))].join(' · ')
      item.milestones=group.filter(h=>h!==main).slice(0,10)
    }
  }
  if(!found.length){
    const important=scene==='产品发布'||scene==='域名变更'||history.length>0
    const row=history.find(h=>['待定','风险','待验证','变更'].includes(h.stage))||history[0]||rows[0]||{quote:subject,start:-1}
    const kind=scene==='产品发布'&&/对接|适配|验证/.test(text)?'product':'other'
    record(row,important?'change':'info','',kind)
    found[0].label=kind==='product'?titles.product:important&&history.length?trimText(row.quote,60):subject
    if(scene==='开源发布'||system&&/release/i.test(subject)){
      found[0].reason=/pre-release|\b(?:rc|beta|alpha)[-.]/i.test(subject)?'预发布，未确认正式可用':'版本通知，未见个人请求'
      found[0].label=subject
    }
  }
  for(const part of found){
    const near=part.milestones.length?part.milestones:history.filter(h=>h.start!==part.start&&(part.kind!=='scope'||h.start<part.start&&part.start-h.start<900))
    part.milestones=near.slice(0,10).map(({start,quote,stage})=>({start,quote:quote.slice(0,400),stage}))
  }
  return found
}
