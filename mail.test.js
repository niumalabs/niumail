import test from 'node:test'
import assert from 'node:assert/strict'
import {examples} from './demo/fixtures.js'
import {weekStart,changes} from './mail.js'

test('跨年周从周一开始，排除未来和上周数据',()=>{
 const day='2027-01-03'
 assert.equal(weekStart(day),'2026-12-28')
 const mails=['2026-12-27','2026-12-28',day,'2027-01-04'].map(date=>({date,items:[{text:date}]}))
 assert.deepEqual(changes(mails,weekStart(day),day).map(i=>i.text),['2026-12-28',day])
})
test('所有示例变化均可回查到原文',()=>{
 const day='2026-12-22'
 const items=changes(examples(day),weekStart(day),day)
 assert.equal(items.length,8)
 assert.equal(items.filter(i=>i.stage==='已发布').length,4)
 assert.ok(items.every(i=>i.mail.body.includes(i.text)))
})
