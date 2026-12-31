// Keep offsets in the decoded original, including across multiline HTML tables.
export function currentText(body=''){
  const boundary=/^[ \t　]*(?:-{2,}\s*(?:original message|原始邮件|原文|转发邮件|forwarded message)|On .{1,240}wrote:|在.{1,200}写道[：:]|(?:发件人|From)[:：].+@|--[ \t]*$|View it on GitHub|You are receiving this because|此邮件及其附件仅)/im.exec(body)
  return body.slice(0,boundary?.index).trimEnd()
}
export const weeklyTerms=['周报','本周研发信息同步','本周工作进展','本周开发进度','本周工作总结','本周工作汇报','下周工作安排','本周产品进展']
export function isWeekly(title=''){
  return weeklyTerms.some(k=>title.includes(k))||/本周.{0,14}(?:进展|总结|进度|动态)/.test(title)
}
export const isReply=title=>/^(?:re|回复|答复|转发|fw|fwd)\s*[:：]/i.test(title)
export function family(title=''){
  const plain=title.replace(/^(?:(?:re|回复|答复|转发|fw|fwd)\s*[:：]\s*)+/i,'')
  return plain.match(/^【([^】]{2,30})】/)?.[1]||plain.split(/本周|[（(]|20\d\d[年.-]/)[0].replace(/(?:产品)?周报[丨｜:：·-]?/,'').trim()||'周报'
}
export function reportParts(p){
  if(p.queueId||p.attachment||!isWeekly(p.title))return [p]
  const body=currentText(p.body)
  const sections=[...body.matchAll(/^[ \t　]*[一二三四五六七八九十]+、([^\r\n&]{1,18})\s*[&＆][ \t]*([^：:\r\n]{2,28})[：:]\s*$/gm)]
  if(sections.length<2)return [{...p,body,product:family(p.title)}]
  const cut=body.slice(sections.at(-1).index).search(/^\s*时间\s*\||^一、本周工作总结/m)
  const end=cut<0?body.length:sections.at(-1).index+cut
  const parts=sections.map((s,i)=>({...p,product:s[2].trim().replace(/\s/g,''),body:body.slice(s.index,sections[i+1]?.index??end).trim()}))
  // Keep supplementary tables and any material preceding the individual sections.
  const extra=[body.slice(0,sections[0].index),body.slice(end)].filter(t=>t.trim().length>100).join('\n')
  if(extra)parts.push({...p,body:extra,product:family(p.title)})
  return parts
}
export function boilerplate(t){
  return /^(?:[|\s#✅🔄\d]+|(?:hi[，, ]*)?(?:大家好|你好|您好|各位(?:同事|领导)?好|各位同事大家好|谢谢|辛苦了|hi|hello)[！!，,:：。]?|同步本周产品和项目进展.*|开发和测试进度请参见.*|.{0,38}《本周工作总结和下周工作计划》.*|详细内容如下[：:]?|(?:[一二三四五六七八九十]+、)?(?:下周规划|重点同步|本周工作总结|本周进展信息|下周工作计划|产品任务|负责人|事项内容|计划时间|序号|状态)[：:]?.{0,3}|[✅🔄]?\s*(?:完成|进行中)|Repository:.*|This release has .*|Visit the release page.*|Source code.*|https?:\/\/\S+)$/i.test(t)
}
export function tableRows(body){
  const rows=[]
  for(const m of body.matchAll(/(?:^|\n)[ \t]*\|\s*(\d{1,3})\s*\|\s*([^|]{2,320}?)\s*\|\s*([^|]{1,64}?)\s*\|\s*([^|]{1,1100}?)\s*\|/g)){
    const [,no,task,owner,detail]=m
    const status=/完成|进行中|测试中|✅|🔄|计划中|延期|暂缓/.test(owner)
    rows.push({no,task,owner:status?'':owner,status:status?owner:'',detail,
      source:m[0],start:m.index,text:[task,owner,detail].join(' · ').replace(/\s+/g,' ')})
  }
  return rows
}
// A deployment target, an existing capability and a process document are not a new general release.
export function releaseContext(s){
  if(/(?:发布|上线|部署)(?:到|至|在|于)?\s*(?:内部|联调|验证|集成|测试|预发|演示|沙箱|灰度|UAT|staging)(?:环境|服|区|集群)|(?:测试|预发|灰度|联调|UAT)环境.{0,10}(?:已发布|上线)/i.test(s))return '测试中'
  if(/(?:已上线|已发布)的|(?:页面|图标|流程|按钮)已上线|上线业务系统|(?:与|和|相比|对比|基于|参照|沿用|已有).{0,8}已(?:经)?上线|(?:流程|通知|制度|规范|文档|公告|培训材料|操作手册|说明书|指南)[^。；]{0,25}》.{0,18}发布|(?:进行中|开发中).{0,220}已上线/.test(s))return '待核实'
  return ''
}
export function stageOf(s){
  if(/已发布|上线|正式发布|已于.{1,18}发布/.test(s)){
    if(/回滚|撤销|未正式|尚未|未能|并未|不是|可能|是否|[?？]/.test(s))return '待核实'
    if(/计划|下周|将于|预计|准备|有望/.test(s))return '计划中'
    const context=releaseContext(s)
    if(context)return context
    if(/灰度|测试版|预发布|内测|试点|仅限|beta|预发环境/i.test(s))return '待核实'
  }
  if(/未通过|未完成|未解决|无延期|不延期|不会延期|无风险|风险已解除/.test(s))return ''
  if(/延期|受阻|推迟|时间待定|发版待定|暂缓|晚于.{0,6}计划/.test(s)&&!/未延期|无延期/.test(s))return '待核实'
  if(/未发布|未发版|未上线|待验证|需验证|还需.{0,10}验证/.test(s))return '待验证'
  if(/计划|预计|将于|将在|入场后|待.{1,12}后|下周|最快到|尚需|尚待|测试通过后|拟于|准备发布|待发布/.test(s))return '计划中'
  if(/转入测试|进入测试|正在测试|测试中|测试阶段|验证中|联调中|正在.{0,25}测试|\bRC\d*\b/i.test(s))return '测试中'
  if(/[?？]|是否|可能|尚未|准备|暂不|取消|不再|并未|未曾|没有|未能|并不|预计|将要|拟发布|争取|有望|待正式|尚待|尚无|无法|未完成|不代表|未正式|很容易|据此认为|认为|没有|并非|如果|曾提到|又提到|不等于/.test(s))return ''
  if(/已(?:经|于.{0,20})?(?:发布|发版|上线)|正式(?:发布|上线|推出)|发布完成/.test(s))return '已发布'
  if(/开发完成|开发工作已经完成|完成开发/.test(s))return '开发完成'
  if(/开发中|推进.{0,18}开发/.test(s))return '开发中'
  if(/验证通过|已完成|已解决|已处理完毕|已定稿|已确认并定稿|已修复|已交付|完成了|完成.{1,10}部署/.test(s))return '有进展'
  return ''
}
export function sceneOf(title='',body=''){
  if(/^\[[\w./-]+\]\s*(?:pre-)?release\b/i.test(title))return '开源发布'
  if(/发票|数电票/.test(title)&&/发票号码|发票号|开票金额|价税合计/.test(title+body))return '发票'
  if(/航班|机票|flight (?:booking|confirmation|change)/i.test(title))return '航班'
  if(/购票|车票|火车票/.test(title))return '火车票'
  if(/酒店.*(?:预订|预定|确认|取消)|(?:预订|预定).*酒店/.test(title))return '酒店'
  if(/解析记录|DNS.*变更/i.test(title))return '域名变更'
  if(/版本发布|正式推出|发版说明|发布说明/.test(title))return '产品发布'
  if(isWeekly(title))return '产品周报'
  if(/项目|进度汇报|POC/i.test(title))return '项目跟进'
  if(/任命|通知|公告/.test(title))return '企业通知'
  return '一般邮件'
}
export function structured(scene,title,body){
  const facts=[]
  let suggestion=''
  function take(kind,re,subject=false){
    const src=subject?title:body
    const match=re.exec(src)
    if(!match)return ''
    const text=match[1]||match[0]
    facts.push({kind,text,subject,start:match.index+match[0].indexOf(text)})
    return text
  }
  if(scene==='发票'){
    take('抬头',/(?:发票抬头|购买方名称|购方名称)\s*[:：| ]+\s*([^|\n\r]{2,70}?)(?=\s*发票号|[|\n\r]|$)/)
    take('金额',/(?:价税合计|开票金额|发票金额)\s*[:：| ]+\s*[￥¥]?\s*(-?[\d,]+(?:\.\d{1,2})?)/)
    const num=/发票号(?:码)?[\s：:|]*(\d{8,24})/
    take('票号',num)||take('票号',num,true)
    take('开票日',/开票日期[\s:：|]*(20\d\d[-年/.]\d{1,2}[-月/.]\d{1,2}日?)/)
    take('开票方',/(?:来自|【)([^【】\n]{2,52}?)(?:】\s*开具|的电子发票)/,true)
    take('取票',/下载(?:PDF|OFD|XML)文件/i)
  }else if(scene==='航班'){
    take('航班',/(?:航班(?:号)?[：:\s]*)?\b([A-Z][A-Z0-9]\s?\d{3,4})\b/)||take('航班',/\b([A-Z][A-Z0-9]\s?\d{3,4})\b/,true)
    take('起飞',/(?:出发|起飞|航班日期|乘机)(?:时间|日期)?[：:\s|]*(20\d\d[-年/.]\d{1,2}[-月/.]\d{1,2}日?\s*\d{1,2}:\d{2})/)
    take('航线',/([\u4e00-\u9fff]{2,12}(?:机场)?\s*(?:→|至|—|-)\s*[\u4e00-\u9fff]{2,12}(?:机场)?)/)
    take('航站楼',/\bT\d[A-Z]?\b/)
    take('状态',/航班已取消|已改签|已退票|出票成功|延误|已取消/)
  }else if(scene==='火车票'){
    take('状态',/已改签|已退票|已取消|退票成功|改签成功/)
    take('发车',/(?:20\d\d年)?\d{1,2}月\d{1,2}日\s*\d{1,2}:\d\d开/)
    take('区间',/[\u4e00-\u9fff]{2,10}站\s*[-—至]\s*[\u4e00-\u9fff]{2,10}站/)
    take('车次',/\b[A-Z]?\d{1,5}次列车/)
    take('座位',/\d{1,2}车\d{1,3}[A-Z]?号(?:，[^，。]{1,6}座)?/)
    take('票价',/票价[：: ]?([\d.]+元)/)
    take('提示',/静音车厢/)
  }else if(scene==='酒店'){
    take('酒店',/[（(]([^()（）]+酒店)[）)]/,true)
    take('预订',/已取消|预订成功|预订失败/)
    take('入住',/入住(?:时间|日期)?[：:\s|]+(20\d\d[-年/.]\d{1,2}[-月/.]\d{1,2}日?)/)
    take('离店',/离店(?:时间|日期)?[：:\s|]+(20\d\d[-年/.]\d{1,2}[-月/.]\d{1,2}日?)/)
    take('付款',/房费[^。\n]{1,60}/)
  }else if(scene==='域名变更'){
    take('域名',/域名\s*([\w.-]+\.[a-z]{2,})/i)
    take('时间',/20\d\d-\d\d-\d\d \d\d:\d\d:\d\d(?:\(UTC[+-]\d+\))?/)
    take('原记录',/修改前[\s\S]{1,240}?(?=修改后)/)
    take('新记录',/修改后(?:[|\s]+[^|\s]+){4,6}/)
    suggestion='请核对变更时间和前后记录是否符合预期。'
  }else if(scene==='开源发布'){
    const type=/pre-release|-(?:alpha|beta|rc)/i.test(title)?'预发布':/-lts/i.test(title)?'长期支持版':'发布版本'
    take(type,/v?\d+\.\d+[\w.-]*(?=\s*$)/i,true)||take(type,/v?\d+\.\d+[\w.-]*/i,true)
    take('升级条件',/[^\r\n]{0,75}(?:require(?:s)? client|requires? [^\n]{0,30}version|breaking change)[^\r\n]{0,95}/i)
    take('改进',/(?:^|\n)\s*[-*•]?\s*((?:Add support|Improve|Reduce|Enhance|Update) [^\n]{5,180})/im)
    take('修复',/(?:^|\n)\s*[-*•]?\s*(Fix [^\n]{5,180})/im)
    const labels=[[/reauthenticat/i,'重新认证'],[/memory usage/i,'内存占用'],[/audit record/i,'审计记录'],[/masking/i,'敏感信息掩码'],[/compatibility/i,'兼容性'],[/login security polic/i,'登录安全策略']].filter(([re])=>re.test(body)).map(([,v])=>v)
    suggestion=(type==='预发布'?'候选或预发布版本。':'')+(labels.length?'涉及'+labels.join('、')+'。':facts.length===1?'正文没有列出具体改动，请查看发布说明。':'请核对升级条件与适用环境。')
  }else if(scene==='产品发布'){
    take('版本',/版本[：: ]+\s*(v?\d+(?:\.\d+){1,4})/i)||take('版本',/v\d+(?:\.\d+){1,4}/i,true)
    take('适配',/[^。；\n]{0,30}(?:需验证对接|还需.{0,28}验证测试|需与云平台对接)[^。；\n]{0,50}/)
    take('性能',/[^。；\n]{0,90}提升至[^。；\n]{1,40}/)
    if(facts.some(f=>f.kind==='适配'))suggestion='核对平台适配结果和实测环境，再对外引用性能数据。'
  }else if(scene==='企业通知'){
    take('通知',/[^。\n]{0,20}(?:正式组建|决定成立|决定任命|正式成立)[^。\n]{2,65}/)
    if(/任命/.test(title)&&/附件/.test(body))suggestion='人员与职责请以任命附件为准。'
  }
  return {facts,suggestion}
}
