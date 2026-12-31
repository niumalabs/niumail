import {releaseContext,currentText,boilerplate,tableRows} from './insights.js'
// Only explicit, reviewed releases can enter the published count.
const signals = [
  ['已取消', /已取消|取消发布|终止开发|停止研发|需求取消/],
  ['延期', /延期|延后|推迟|推后|暂缓|搁置/],
  ['测试中', /测试中|转入测试|验证中|正在验证|进入测试|进入联调|已提测|正在测试|灰度中|内测中|联调中/],
  ['开发中', /开发中|研发中|适配中|正在开发|正在适配|正在研发|正在实现|进入开发/],
  ['计划中', /计划|预计|拟于|拟在|准备|将于|下周|下月|下季度|排期|规划中/],
  ['已发布', /已于.{1,14}发布|已正式发布|正式发布|正式推出|已发布|已正式上线|正式上线|已上线|已全量推送/],
]
const topics = [
  ['交付风险', /延期|延后|推迟|取消|下线|停止维护|停服|不再支持|暂缓|回滚|阻塞|不可承诺/],
  ['授权与报价', /授权|许可|报价|计费|收费|价格|订阅|成本|license/i],
  ['部署要求', /部署|节点|内存|硬件|显存|磁盘|核数|服务器|CPU|GPU|集群|离线安装/i],
  ['兼容适配', /兼容|适配|国产|麒麟|统信|达梦|信创|数据库|操作系统|鲲鹏|海光|Windows|Linux/i],
  ['性能容量', /并发|性能|吞吐|响应时间|容量|时延/],
  ['功能变化', /新增|增加|支持|对接|接口|功能|优化/],
  ['问题修复', /修复|缺陷|故障|bug/i],
]
export function attributes(text) {
  const tags = topics.filter(([tag,re])=>re.test(tag==='交付风险'
    ?text.replace(/(?:未|不会|没有|并未|无需|不再)(?:延期|延后|推迟|取消|下线|停止维护|停服|回滚)/g,''):text)).map(([name])=>name)
  const versions = [...new Set(text.match(/(?:v\s*\d+(?:\.\d+)*|\d+(?:\.\d+)+\s*版)(?:[-+][a-z0-9.]+)?/gi) || [])]
  return {tags,versions}
}

function classify(text, section) {
  const unknown = reason => ({stage:'待核实', reason})
  // A negative release clause can qualify a positive test/development status.
  const progress=text.replace(/[，,]\s*(?:限制与说明[：:])?(?:尚未|还未|暂未|未)(?:正式)?(?:发布|上线)$/,'')
  if(progress!==text && /(?:测试中|开发中|正在测试|正在开发|正在验证)/.test(progress)){
    const result=classify(progress,section)
    if(['测试中','开发中'].includes(result.stage))return {...result,reason:result.reason+'，原文明确尚未发布'}
  }
  if (/是否|能否|[?？]|待确认|待定|待核实|尚未|没有|并非|并未|未曾|未能|尚不|未正式|未(?:处于|在|发布|上线|延期|取消|进入|完成|开始)|不(?:在|会|再|是|确定|代表|意味着|延期|发布|上线|取消)|无法|撤回|回滚/.test(text))
    return unknown('存在否定、疑问或不确定表述')
  if(/延期|推迟|延后/.test(text)&&!/(是否|可能|考虑|预计|计划延期|未延期|取消|已上线|已发布)/.test(text))
    return {stage:'延期',reason:'原句明确说明延期或推迟'}
  const matches = signals.filter(([,re])=>re.test(text))
  if (matches.length>1) {
    if (matches.length===2 && matches[0][0]==='计划中' && matches[1][0]==='已发布')
      return {stage:'计划中',reason:'原句包含发布计划，尚需确认实际交付'}
    return unknown('同一句包含多个阶段')
  }
  const hit=matches[0]
  if (section && hit && hit[0]!==section)
    return unknown('与段落阶段不一致')
  const stage=hit?.[0] || section
  if (!stage) return unknown('没有明确阶段')
  const reason=hit?'原句含「'+text.match(hit[1])[0]+'」':'来自段落「'+section+'」'
  if(stage==='已发布'){
    const context=releaseContext(text)
    if(context)return {stage:context,reason:context==='测试中'?'仅提到非生产环境':'既有功能、文档或局部变化，需核实发布范围'}
    if (/将|拟|预|待|未|暂|可能|如果|若|争取|有望|前|后|灰度|内测|测试版|公测|试点|部分|beta|rc\d/i.test(text))
      return unknown('发布范围或时间需要核实')
    return {...unknown(reason+'，请核对发布范围'),releaseHint:true}
  }
  return {stage,reason}
}

const headings = new Map([
  ['下周计划','计划中'],['后续计划','计划中'],['研发计划','计划中'],['开发中','开发中'],
  ['测试中','测试中'],['已发布','已发布'],['延期','延期'],['已取消','已取消'],
  ['本周进展',''],['本周工作',''],['本周完成',''],['风险与问题',''],['产品周报','']
])
const listPrefix=/^(?:#{1,6}\s*|[-*•·▪]+\s*|[（(]?\d+[）)、]|\d+\.(?!\d)|[一二三四五六七八九十]+[、.])\s*/
export function extractReport(body) {
  body=currentText(body)
  const items=[], seen=new Set()
  let section='',context='',duplicates=0
  const end=body.trimEnd().length
  const rows=tableRows(body)
  let next=0
  for(const line of body.matchAll(/[^\r\n]+/g)){
    const row=rows[next]
    if(row&&line.index>=row.start&&line.index<row.start+row.source.length){
      if(!seen.has(row.text)){
        seen.add(row.text)
        const state=row.owner?{stage:'计划中',reason:'计划表列出了责任人和时间'}:classify([row.status,row.detail].join(' '),'')
        items.push({text:row.text,source:row.source,start:row.start,context:row.owner?'工作计划':'任务进展',...attributes(row.text),...state})
      }
      if(line.index+line[0].length>=row.start+row.source.length)next++
      continue
    }
    const value=line[0].trim().replace(listPrefix,'').trim()
    if(!value||boilerplate(value)||/^>/.test(value)) continue
    const title=value.replace(/[：:]$/,'').replace(/^【|】$/g,'')
    if(headings.has(title) && (title!==value || line.index+line[0].length<end)){
      section=headings.get(title)
      context=section?value:''
      continue
    }
    if(/^(各位(同事|领导)?好|大家好|各位同事大家好|以下为本周产品进展|请查收|谢谢大家|谢谢|此致|敬礼)[，,。！!：:]*$/.test(value)) continue
    let inlineSection=section, inlineContext=context
    const offset=line.index+line[0].indexOf(value)
    for(const part of value.matchAll(/[^。；;！？!?]+[。；;！？!?]*/g)){
      const source=part[0].trim()
      if(!source)continue
      const start=offset+part.index+part[0].indexOf(source)
      const sentence=source.replace(listPrefix,'').replace(/[；;。]+$/,'').trim()
      const heading=sentence.match(/^([^：:]{2,8})[：:]\s*(.+)/)
      if(heading && headings.has(heading[1])){
        inlineSection=headings.get(heading[1])
        inlineContext=heading[1]
      }
      const detail=heading && headings.has(heading[1])?heading[2]:sentence
      // Preserve qualifications and restrictions while dropping routine prose.
      const text=detail.replace(/^(?:(?:各位同事好|大家好|本周主要工作如下|本周工作内容如下|经过团队的努力|截至目前|以下是本周工作进展|现将本周进展汇报如下)[，,：:]\s*)+/,'').replace(/^(?:本周(?:我们)?(?:主要)?(?:工作内容如下|工作进展如下|完成了以下工作)|产品动态)[，,：:]\s*/,'')
      if(!text)continue
      const key=JSON.stringify([inlineContext,text])
      if(seen.has(key)){duplicates++;continue}
      seen.add(key)
      items.push({text,source,start,context:inlineContext,...attributes(text),...classify(text,inlineSection)})
    }
  }
  return {items,duplicates}
}

// Advice is a review prompt, separate from facts quoted from the report.
export function presales(item){
  const {tags,versions}=attributes(item.text)
  if(['延期','已取消'].includes(item.stage)&&!tags.includes('交付风险')) tags.unshift('交付风险')
  const prompts={
    '交付风险':'核对受影响的客户和交付日期',
    '授权与报价':'核对授权范围和报价清单',
    '部署要求':'核对设备选型和部署条件',
    '兼容适配':'核对客户环境与适配版本',
    '性能容量':'核对测试条件和容量指标'
  }
  const focus=tags.find(tag=>prompts[tag])
  return {tags,versions,advice:prompts[focus]||'',risk:tags.includes('交付风险')}
}

// Select a representative item per concern, with no duplicated evidence.
export function highlights(changes){
  const groups=[
    ['交付风险', c=>c.risk],
    ['报价关注', c=>c.tags.includes('授权与报价')],
    ['已发布', c=>c.stage==='已发布'],
    ['方案关注', c=>c.tags.some(t=>['兼容适配','部署要求','性能容量'].includes(t))]
  ]
  const candidates=[...changes].sort((a,b)=>Number(a.mail.user!==true)-Number(b.mail.user!==true)||b.mail.date.localeCompare(a.mail.date))
  const rows=[]
  for(const [label,match] of groups){
    const index=candidates.findIndex(match)
    if(index!==-1)rows.push({...candidates.splice(index,1)[0],label})
  }
  return rows
}
