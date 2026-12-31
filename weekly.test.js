import test from 'node:test'
import assert from 'node:assert/strict'
import {weekOptions,ranges,entries,compareWeeks,excerpt,sourceLine,questionFor} from './weekly.js'
import {extractReport} from './report.js'

const today='2026-01-01'
const [range,previous]=ranges('本周',today)
function record(id,date,mailbox,body='V3.5 麒麟集群测试中'){
  return {id,user:true,account:'工作邮箱',product:'云平台',mailbox,body,date,title:'产品周报',items:extractReport(body).items}
}
test('跨年自然周按本地日历计算，只列出有记录的历史周',()=>{
  assert.deepEqual(range,{start:'2025-12-29',end:today,label:'2025-12-29 至 2026-01-01'})
  assert.equal(previous.end,'2025-12-28')
  assert.deepEqual(ranges('上周',today)[0],previous)
  assert.equal(ranges('2024-02-26',today)[0].end,'2024-03-03')
  const records=[record(1,'2025-12-17'),record(2,'2025-12-16'),record(3,'2025-12-22'),record(4,'2025-12-21')]
  assert.deepEqual(weekOptions(records,today).map(o=>o.value),['本周','上周','2025-12-15','全部日期'])
  assert.equal(entries(records,ranges('全部日期',today)[0]).length,4)
})
test('周对比保留只在一周出现的产品，隔离账号、示例、不同版本的原始阶段',()=>{
  const records=[
    record(1,'2025-12-28','a'),record(2,'2025-12-29','a','V3.6 延期'),
    record(3,'2025-12-28','b'),{...record(4,today,'a'),user:false},
    record(5,today,'c'),record(6,'2026-01-02','a')]
  const groups=compareWeeks(entries(records,range),entries(records,previous))
  assert.equal(groups.length,4)
  assert.deepEqual(groups[0].items.map(c=>c.stage),['延期'])
  assert.deepEqual(groups[0].before.map(c=>c.stage),['测试中'])
  assert.equal(groups.find(g=>g.mailbox==='b').items.length,0)
  assert.equal(groups.find(g=>g.example).before.length,0)
})
test('内部摘录只输出选定的真实材料，保留编辑前的原句、行号与引用编号',()=>{
  const m=record('one',today,'private@example.invalid','各位同事好：\r\n麒麟集群测试中。双活部署延期至月底。\n不应导出此行')
  m.sourceName='周报.xlsx / 产品一组'
  m.items[0].text='修改后的摘要'
  const data=entries([m,{...record(2,today,'demo','内置数据'),user:false}],range)
  const output=excerpt([data[0],data[1],data[3]],{today,range})
  assert.match(output,/修改后的摘要/)
  assert.match(output,/提取文本第 2 行）　麒麟集群测试中。/)
  assert.match(output,/待确认/)
  assert.match(output,/\[1\] 2026-01-01　周报.xlsx/)
  assert.doesNotMatch(output,/private|不应导出|内置数据|\[2\]/)
  assert.equal(excerpt([data[3]],{today,range}),'')
  const brief=excerpt([data[0]],{today,range,questions:false,includeMailbox:true})
  assert.match(brief,/private@example.invalid/)
  assert.doesNotMatch(brief,/待确认/)
})
test('出处失效不以编辑后的文字替代原句',()=>{
  const [c]=entries([record(1,today,'a')],range)
  c.start=100
  assert.equal(sourceLine(c),null)
  assert.match(excerpt([c],{today,range}),/原句未定位/)
  assert.match(questionFor(c),/验证/)
})
