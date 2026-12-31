import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {extractNotes,category,fact} from './overview.js'
import {reportParts,stageOf} from './insights.js'
import {answers,invoiceSummary,topicsOf} from './reading.js'
import {defaultCenter,validateCenter,matchesEntryFilter} from './intelligence.js'
import {prepareBatch} from './timeline.js'
import {extractReport} from './report.js'
import {conversations} from './conversations.js'
const mail=(title,body,date='2026-04-15')=>({title,body,date,notes:extractNotes({title,body})})
test('按正文证据区分新周报、纠正回复和被复用的会话',()=>{
  const list=[
    {title:'【平台】本周工作进展（第一期）',messageId:'a',date:'2026-04-01'},
    {title:'【平台】本周工作进展（第二期）',messageId:'b',replyTo:'a',date:'2026-04-08'},
    {title:'Re: 【平台】本周工作进展（第二期）',messageId:'c',replyTo:'b',date:'2026-04-09'}]
  for(const thread of ['', 'shared'])assert.deepEqual(conversations(list.map(m=>({...m,thread}))).map(g=>g.items.length),[1,2])
  const m=mail(list[2].title,'更正，尚未发布。\n-----原始邮件-----\n正式发布。请立即回复。')
  assert(!category(m,'需回应'))
  assert(!m.notes.fresh.includes('正式发布'))
  assert(!answers([m],'立即回复',m.date).length)
})
test('计划表中姓名时间对应同一行，团队动作不会变成个人限时待办',()=>{
  const m=mail('项目进度汇报','月底前完成验证。请项目组向客户确认是否启用双机。\n|\n1\n|\n确认双机排期\n|\n甲组\n|\n下周三\n|')
  assert(!category(m,'需回应'))
  assert.equal(fact(m,'时限'),undefined)
  assert.equal(fact(m,'团队动作').actor,'项目组')
  const f=answers([m],'双机谁负责',m.date)[0].facts[0]
  assert.equal(f.actor,'甲组')
  assert.equal(m.body.slice(f.start,f.start+f.source.length),f.source)
  const rows=extractReport(m.body).items
  assert.equal(rows.filter(r=>r.text.includes('甲组')).length,1)
  assert.equal(rows.at(-1).stage,'计划中')
  assert(!fact(mail('核对','月底前部署。请回复。'),'时限'))
})
test('跨产品拆分和查询保留对应阶段，队列不会重复拆分',()=>{
  const m=mail('【研发】本周研发信息同步','一、平台 & 存储：\nNodeX v2.0 已完成开发，转入测试阶段。\n二、平台 & 网络：\nEdgeY v1.3计划于月底发布。\n-----原始邮件-----\n已发布。')
  const parts=prepareBatch([m],[],extractReport)
  assert.deepEqual(parts.map(p=>p.product),['存储','网络'])
  assert.equal(reportParts({...m,queueId:'saved'}).length,1)
  assert.equal(answers([m],'NodeX v2.0进展如何',m.date)[0].facts[0].stage,'测试中')
  assert.equal(answers([m],'EdgeY什么时候发布',m.date)[0].facts[0].stage,'计划中')
  assert.ok(topicsOf([m]).find(t=>t.name==='NodeX'))
  assert.notEqual(stageOf('是否已发布'),'已发布')
  assert.notEqual(stageOf('很容易据此认为系统已交付。'),'已发布')
})
test('开源预发布、LTS 升级条件与无更新明细的通知',()=>{
  const rc=mail('[cluster/core] Pre-release v2.0.0-rc.1 - v2.0.0-rc.1','See the CHANGELOG.')
  assert.equal(fact(rc,'预发布').text,'v2.0.0-rc.1')
  assert.match(rc.notes.suggestion,/没有列出/)
  const lts=mail('[ops/tool] Release v4.1 - v4.1-lts','Add support for reauthentication.\nFix masking of values.\nClient login security policies require client v4.0')
  assert.equal(fact(lts,'长期支持版').text,'v4.1-lts')
  assert.match(fact(lts,'升级条件').text,/v4.0/)
  assert.match(lts.notes.suggestion,/重新认证/)
  const release=mail('[ops/app] Release v3.0 - v3.0','This release has 5 assets:\napp-linux-amd64.tar.gz')
  assert.match(release.notes.suggestion,/没有列出/)
  assert(!category(release,'需回应'))
})
test('交通、住宿按语义提取日期，装修有效期不能作为入住日',()=>{
  const rail=mail('网上购票系统-用户支付通知','2026年02月01日09:25开，甲站站-乙镇站，G888次列车，1车11A号，二等座，票价18.0元。静音车厢')
  assert.equal(fact(rail,'区间').text,'甲站站-乙镇站')
  assert.equal(fact(rail,'车次').text,'G888次列车')
  const hotel=mail('酒店预订确认单(样例大酒店)','预订成功。房费预付到平台，酒店不提供水单。\n装修有效期：2026年01月22日至2026年03月15日')
  assert(!fact(hotel,'入住'))
  assert.match(fact(hotel,'付款').text,/水单/)
})
test('发票跨来源按票号去重，核对抬头与冲突金额',()=>{
  const bill=(num,buyer,price)=>mail('电子发票','购买方名称：'+buyer+'\n发票号码：'+num+'\n价税合计：￥'+price+'\n下载PDF文件')
  const first=bill('12345678901234567890','甲公司','178.00'),second=bill('12345678901234567891','甲市公司','200.00')
  const r=invoiceSummary([first,second,second])
  assert.equal(r.total,'378.00')
  assert.equal(r.duplicates,1)
  assert.equal(r.headers.length,2)
  assert.equal(invoiceSummary([first,bill('12345678901234567890','甲公司','1.00')]).conflict,1)
})
test('DNS 变更对照、产品适配与任命通知不虚构结论',()=>{
  const m=mail('云解析解析记录修改通知','2026-02-02 01:10:00(UTC+8)对域名example.invalid进行了修改\n修改前 | AAAA | app | 默认 | 2001:db8::1 | 10 | 600\n修改后 | AAAA | app | 默认 | 2001:db8::2 | 10 | 600')
  assert.match(fact(m,'原记录').text,/db8::1/)
  assert.match(fact(m,'新记录').text,/db8::2/)
  const v=mail('存储版本发布说明','存储版本：v2.0.3.1\n云平台版本：需验证对接。')
  assert.equal(fact(v,'版本').text,'v2.0.3.1')
  assert.match(v.notes.suggestion,/适配/)
  const memo=mail('团队人员任命通知','正式组建应用团队。任命见附件。')
  assert.match(memo.notes.suggestion,/附件/)
})
test('主题自定义字段、正文排除词与引用隔离',()=>{
  const center=defaultCenter()
  center.entries.push({id:'topic-'+randomUUID(),layout:'邮件列表',name:'本周跟进',fields:['风险','动作','xx'],terms:'平台',exclude:'旧版'})
  const e=validateCenter(center).entries.at(-1)
  assert.deepEqual(e.fields,['动作','风险'])
  assert(!matchesEntryFilter(e,mail('平台','旧版')))
  assert(matchesEntryFilter(e,mail('平台','新方案\n-----原始邮件-----\n旧版')))
})

test('跨周查项目时优先命中该项目的处理结果，历史转述不会污染下一句',()=>{
  const old=mail('产品周报','1. 北区项目进展\n北区现场的三个问题已处理完毕。数据库选型与实施时间待定。')
  const newer=mail('产品周报','上期邮件又提到“北区需求已交付”。很容易据此认为其他功能也可以交付了。','2026-04-22')
  const result=answers([old,newer],'北区项目有什么进展','2026-04-22')
  assert.equal(result.length,1)
  assert.match(result[0].facts[0].text,/已处理完毕/)
})

test('同周多封修订不挤掉上一周，跨年对照保留各期原始出处',async()=>{
  const {weeklyGroups,compareWeeks}=await import('./reading.js')
  const row=(date,...texts)=>({m:{date},facts:texts.map(text=>({text}))})
  const groups=weeklyGroups([row('2026-01-09','回归验证','方案已确认'),row('2026-01-05','回归验证'),row('2026-01-01','方案已确认'),row('2025-12-12','尚未确认'),row('','无日期')])
  assert.equal(groups.length,3)
  const {latest,previous,columns}=compareWeeks(groups)
  assert.equal(latest.messages,2)
  assert.equal(latest.entries.length,2)
  assert.equal(previous.start,'2025-12-29')
  assert.equal(columns[0].entries[1].repeated,true)
  assert.equal(columns[0].entries[0].m.date,'2026-01-09')
  assert.equal(compareWeeks(groups,latest.start,'2025-12-08').previous.messages,1)
  assert.equal(compareWeeks(groups.slice(0,1)).columns.length,0)
})
test('附件检索与邮件分离，匹配指向真实分段和原字串',async()=>{
  const {fileMatches}=await import('./reading.js')
  const m={session:true,review:{parts:[{sourceName:'第一页',body:'甲'},{sourceName:'图表',body:'网络\nIPv6 支持'}]}}
  const [hit]=fileMatches(m,'ipv6')
  assert.equal(hit.index,1)
  assert.equal(hit.text,'IPv6')
  assert.equal(m.review.parts[hit.index].body.slice(hit.start,hit.start+hit.text.length),hit.text)
  assert.deepEqual(fileMatches({...m,session:false},'ipv6'),[])
  assert.deepEqual(fileMatches(m,' '),[])
})
test('同封邮件匹配超过四份附件时，靠后的图纸仍可查到',async()=>{
  const {fileMatches}=await import('./reading.js')
  const parts=Array.from({length:9},(_,i)=>({sourceName:'doc'+i,body:'IP address'}))
  const rows=fileMatches({session:true,review:{parts}},'ip')
  assert.equal(rows.length,9)
  assert.equal(rows.at(-1).index,8)
})
