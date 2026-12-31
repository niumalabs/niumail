import test from 'node:test'
import assert from 'node:assert/strict'
import {mayFold,extractNotes,category,queryFor,rank,fact} from './overview.js'
const row=(body,title='',extra={})=>({body,title,date:'2026-12-23',notes:extractNotes({body,title}),...extra})

test('速览区分主题时限、正文请求和本机建议，所有事实都来自原句',()=>{
  const m=row('销售申请折扣 8%，超过常规上限 5%。请确认是否同意。','紧急请示｜14:00 前确认华北项目报价')
  assert.equal(fact(m,'时限').text,'14:00 前')
  assert.equal(fact(m,'时限').subject,true)
  assert.equal(fact(m,'动作').text,'请确认是否同意。')
  assert.match(fact(m,'风险').text,/8%/)
  assert.match(m.notes.suggestion,/价格上限/)
  for(const f of m.notes.facts)assert.ok((f.subject?m.title:m.body).includes(f.text))
  assert.ok(category(m,'需回应')&&category(m,'风险'))
  assert.ok(!category({...m,state:'已完成'},'需回应'))
  assert.ok(!category({...m,state:'等回复'},'需回应'))
})
test('不把历史引文、否定或回复主题当成最新请示和风险',()=>{
  for(const m of [
    row('无需回复。\n> 请周五前回复。'),
    row('风险已解除。\n-----Original Message-----\n请重新确认。','回复：紧急请示｜延期'),
    row('已确认。\nOn Fri, Ben wrote:\nPlease approve by Friday.','Re: approval required'),
    row('无延期，未超过上限。请勿回复。','延期风险'),
    row('本次申请已提交。无需回复。')
  ]){
    assert.equal(fact(m,'动作'),undefined)
    assert.equal(fact(m,'风险'),undefined)
  }
})
test('进度、变化、风险可以分别过滤，测试中的功能不推断为已交付',()=>{
  const m=row('客户新增容灾需求。兼容性测试中，尚未发布。')
  assert.match(fact(m,'变化').text,/容灾/)
  assert.match(fact(m,'进度').text,/尚未发布/)
  assert.match(m.notes.suggestion,/核实/)
  assert.ok(category(m,'进度变化'))
  assert.ok(category(row('新办公区开放。'),'知悉'))
})
test('限时、来信回复、风险排在普通消息前，逾期提醒优先',()=>{
  const rows=[row('例行通知'),row('双机交付延期。'),row('请于周五下午 5 点前提交报告。'),row('请核对。','',{due:'2026-12-22'})]
  const scores=rows.map(m=>rank(m,'2026-12-23'))
  assert.ok(scores[3]<scores[2]&&scores[2]<scores[1]&&scores[1]<scores[0])
  assert.equal(fact(row('请在周五下午 5点前提交报告。'),'时限').text,'周五下午 5点前')
  assert.equal(fact(row('Please reply by Friday.'),'时限').text,'by Friday')
})
test('快捷搜索按自然周、关键词与动作共同筛选',()=>{
  const today='2026-12-23'
  const m=row('华北项目延期。请在周五前回复。','',{unread:true})
  const match=t=>queryFor(t,today).match(m)
  assert.ok(match('本周需要我回复的邮件'))
  assert.ok(match('今天华北 有风险的邮件'))
  assert.ok(match('最近7天未读邮件'))
  assert.ok(!match('上周有风险的邮件'))
  assert.ok(!match('本周华东 需回应'))
  assert.ok(queryFor('上周','2027-01-04').match({...m,date:'2026-12-31'}))
})

test('仅标题、节选、未展开的附件不会判定为仅需知悉',()=>{
  for(const m of [row('','通知'),row('各位同事好','通知',{clipped:true}),row('请查收附件','通知',{attachmentCount:1})]){
    assert.equal(category(m,'知悉'),false)
  }
  assert.ok(category(row('','请确认验收日期'),'需回应'))
})

test('收起知悉仅限完整的普通来信，任务、风险、附件、星标和业务票据继续显示',()=>{
  const m={...row('办公区开放。无需回复。','例行通知'),id:'a'.repeat(64),remote:{}}
  assert.ok(mayFold(m))
  for(const patch of [{remote:{offline:true}},{todo:true},{priority:'关注'},{star:true},{starred:true},{state:'等回复'},{clipped:true},{attachmentCount:1},{unknown:true},
    row('有交付风险。'),row('已完成交付。'),row('请确认是否参加。'),row('车票购买成功。','车票通知')]){
    assert.equal(mayFold({...m,...patch}),false)
  }
})
