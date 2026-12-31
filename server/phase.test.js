import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Document,Packer,Paragraph} from 'docx'
import {PDFDocument} from 'pdf-lib'
import Excel from 'exceljs'
import {parseFile} from './documents.js'
import {openStore} from './store.js'
import {fetchReports} from './inbox.js'
import {extractReport} from '../report.js'
import {prepareBatch,linesOf,historyOf} from '../timeline.js'

test('生成的两周 DOCX 与 XLSX 按产品分组、保留行号、支持跨周回看',async()=>{
  const doc=new Document({sections:[{children:[new Paragraph('达梦单机适配开发中。')]}]})
  const first=await parseFile('云枢-周报-2026-12-10.docx',await Packer.toBuffer(doc))
  const book=new Excel.Workbook()
  const sheet=book.addWorksheet('本周变化')
  sheet.addRows([['产品名称','能力','进度'],['云枢','达梦单机适配','测试中'],['知川','部署','预计下周正式发布']])
  const next=await parseFile('产品周报-20261217.xlsx',Buffer.from(await book.xlsx.writeBuffer()))
  assert.equal(next.parts.length,2)
  assert.match(next.parts[0].body,/第2行/)
  const reports=prepareBatch([...first.parts,...next.parts,...first.parts],[],extractReport)
  assert.equal(reports[3].include,false)
  const records=reports.slice(0,3).map(m=>({...m,user:true}))
  const lines=linesOf(records,[])
  const history=historyOf(records,lines.find(l=>l.product==='云枢').id,'达梦')
  assert.deepEqual(history.map(r=>r.date),['2026-12-17','2026-12-10'])
  assert.deepEqual(history.map(r=>r.items[0].stage),['测试中','开发中'])
  assert.notEqual(records[2].items[0].stage,'已发布')
  assert.equal(prepareBatch(first.parts,records,extractReport)[0].include,false)
  assert.equal(prepareBatch(first.parts.map(p=>({...p,mailbox:'other@example.invalid'})),records,extractReport)[0].include,true)
})

test('PDF 文本与无文字页面分别处理',async()=>{
  const doc=await PDFDocument.create()
  doc.addPage().drawText('Release V3.5')
  doc.addPage()
  const {parts,warnings}=await parseFile('Cloud.pdf',Buffer.from(await doc.save()))
  assert.match(parts[0].body,/V3.5/)
  assert.equal(warnings.length,1)
  await assert.rejects(parseFile('损坏.docx',Buffer.from('X')),/解析失败/)
})

const eml=Buffer.from([
  'From: Product <product@example.invalid>','Subject: Cloud weekly','Date: Tue, 15 Dec 2026 12:00:00 +0800',
  'MIME-Version: 1.0','Content-Type: multipart/mixed; boundary=example','','--example',
  'Content-Type: text/html; charset=utf-8','','<p>麒麟适配测试中</p><script>ignored()</script>',
  '--example','Content-Type: text/plain; charset=utf-8','Content-Disposition: attachment; filename="cloud.txt"','','新增部署接口',
  '--example','Content-Type: application/octet-stream','Content-Disposition: attachment; filename="data.bin"','','xxx','--example--',''
].join('\r\n'))
test('模拟邮箱仅以只读方式获取匹配的正文和附件，提示未覆盖格式',async()=>{
  let closed=false
  const env={NIUMAIL_USER:'demo',NIUMAIL_PASSWORD:'mock',NIUMAIL_HOST:'example.invalid'}
  const result=await fetchReports(env,options=>({
    on(){},async connect(){assert.ok(options.secure)},
    async mailboxOpen(box,params){assert.equal(box,'INBOX');assert.ok(params.readOnly);return params},
    async search(q){assert.equal(q.subject,'周报');return [1]},
    async fetchOne(uid,params){return params.size?{size:eml.length}:{source:eml}},
    close(){closed=true}
  }))
  assert.ok(closed)
  assert.equal(result.parts.length,2)
  assert.equal(result.parts[0].body,'麒麟适配测试中')
  assert.equal(result.parts[1].body,'新增部署接口')
  assert.match(result.warnings[0],/data.bin/)
})

test('SQLite 重启恢复、过期写入阻止与事务回滚',()=>{
  const file=join(mkdtempSync(join(tmpdir(),'niumail-')),'data.sqlite')
  let store=openStore(file)
  const state={revision:0,imports:[{id:'1',account:'工作邮箱',user:true,product:'A',date:'2026-12-17',body:'示例',items:[]}],subscriptions:['a']}
  store.write(state)
  store.close()
  store=openStore(file)
  assert.deepEqual(store.read(),{...state,revision:1})
  assert.throws(()=>store.write(state),/刷新/)
  assert.throws(()=>store.write({...state,revision:1,imports:[{}]}))
  assert.deepEqual(store.read(),{...state,revision:1})
  store.close()
})
