import test from 'node:test'
import assert from 'node:assert/strict'
import {extractReport,presales,highlights} from './report.js'

const parse=body=>extractReport(body).items
test('分段、列表、中文标点和原文定位',()=>{
  const body='各位好：\r\n一、本周进展\r\n1. V3.5 已正式发布，支持达梦8；麒麟适配测试中。\n二、下周计划\n- 新增接口\n- 新增接口'
  const {items,duplicates}=extractReport(body)
  assert.deepEqual(items.map(i=>i.stage),['待核实','测试中','计划中'])
  assert.equal(items[0].releaseHint,true)
  assert.deepEqual(items[0].versions,['V3.5'])
  assert.equal(duplicates,1)
  for(const i of items)assert.equal(body.slice(i.start,i.start+i.source.length),i.source)
})
test('计划、否定、问句、灰度和冲突不会提示正式交付',()=>{
  for(const text of ['尚未正式发布','未发布','没有正式发布','已发布？','预计下周正式发布','已正式发布但已回滚','已上线测试版','灰度已上线','下周计划：正式发布V3.0','开发中，已发布']){
    const [i]=parse(text)
    assert.notEqual(i.stage,'已发布',text)
    assert.ok(!i.releaseHint,text)
  }
})
test('混合段落识别阶段，计划不跨行污染',()=>{
  const items=parse('下周计划：导出功能；新增索引。\n云盘已取消；网关延期至月底。服务正在开发。\n【测试中】\n批量升级')
  assert.deepEqual(items.map(i=>i.stage),['计划中','计划中','已取消','延期','开发中','测试中'])
})
test('部署和授权可同时命中，否定延期不置顶',()=>{
  const c=presales({text:'集群按节点计费，没有延期'})
  assert.deepEqual(c.tags,['授权与报价','部署要求'])
  assert.ok(!c.risk)
  assert.ok(presales({text:'试点',stage:'延期'}).risk)
})
test('保留约束，未知内容保留待核实',()=>{
  const [one,two]=parse('截至目前，V3.0 支持离线部署，仅限企业版。另见附件。')
  assert.equal(one.text,'V3.0 支持离线部署，仅限企业版')
  assert.equal(two.stage,'待核实')
})

test('速览优先引用本地来源，每项只出现一次',()=>{
  const rows=['报价延期','授权变化','单机部署','报价调整'].map((text,i)=>({
    text,mail:{user:i!==1,date:'2026-12-22'},...presales({text})
  }))
  const digest=highlights(rows)
  assert.deepEqual(digest.map(d=>d.text),['报价延期','报价调整','单机部署'])
})

test('延期日期不是新的计划阶段',()=>{
  assert.equal(parse('原定本周上线，延期至下周')[0].stage,'延期')
})

test('区分明确测试与否定发布，不放宽发布判定',()=>{
  const [item]=parse('第2行 · 版本：V3.6，能力：达梦适配，进度：测试中，限制与说明：尚未正式发布')
  assert.equal(item.stage,'测试中')
  assert.equal(item.releaseHint,undefined)
  assert.equal(parse('不在测试中，尚未正式发布')[0].stage,'待核实')
})
