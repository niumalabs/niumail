import test from 'node:test'
import assert from 'node:assert/strict'
import {imapPreview,googlePreview,graphPreview} from './preview.js'
import {selectedReports} from './reader.js'
import {openStore} from './store.js'
import {collect,mailboxKey,updateRule} from './sync.js'
import {parseFile} from './documents.js'
import Excel from 'exceljs'
import JSZip from 'jszip'
const account={provider:'exmail',host:'imap.example.invalid',user:'reader@example.invalid'}
const m={id:'4',title:'业务通知',date:'2026-04-14',size:21*1024*1024}
async function preview(fetch){
  const result=await selectedReports(account,[m],()=>assert.fail('unexpected raw fetch'),'overview',fetch)
  assert.deepEqual(result.warnings,[])
  assert.equal(result.parts.length,1)
  assert.equal(result.parts[0].title,m.title)
  return result.parts[0]
}
test('只取大邮件的正文分段，保留编码和附件元数据，不下载附件',async()=>{
  const client={fetchOne(id,fields){
    assert.equal(id,m.id)
    if(fields.bodyStructure)return {bodyStructure:{type:'multipart/mixed',childNodes:[
      {part:'1.1',type:'text/plain',parameters:{charset:'utf-8'},encoding:'base64'},
      {part:'2',type:'text/plain',disposition:'attachment',dispositionParameters:{filename:'doc.txt'}}]}}
    assert.deepEqual(fields.bodyParts,['1.1'])
    return {bodyParts:new Map([['1.1',Buffer.from(Buffer.from('本周进度').toString('base64'))]])}
  }}
  const p=await preview(m=>imapPreview(client,m))
  assert.equal(p.body,'本周进度')
  assert.deepEqual(p.attachmentNames,['doc.txt'])
  assert.equal(p.attachmentCount,1)
})
test('云邮箱只取正文，Graph 的附件存在标记不代表实际数量',async()=>{
  const html='<p>版本测试</p><img src="https://invalid.invalid/track">'
  const p=await preview(()=>googlePreview({mimeType:'multipart/mixed',parts:[
    {mimeType:'text/html',body:{data:Buffer.from(html).toString('base64url')}},
    {mimeType:'application/pdf',filename:'file.pdf',body:{attachmentId:'opaque'}}]}))
  assert.equal(p.body,'版本测试')
  assert.equal(p.attachmentCount,1)
  const g=await preview(()=>graphPreview({body:{contentType:'html',content:html},hasAttachments:true}))
  assert.equal(g.body,p.body)
  assert.equal(g.unknown,true)
})
test('常用周报标题只在选择时启用，拆分来源保留独立待审编号',async t=>{
  const db=openStore(':memory:')
  t.after(()=>db.close())
  const store=db.sync,box=mailboxKey(account),title='【平台】本周研发信息同步'
  updateRule(store,box,{smart:true,subject:'周报'})
  const create=()=>({
    connect(){},close(){},on(){},mailboxOpen(){return {readOnly:true,uidValidity:1}},
    search(q){assert(q.or.some(r=>r.subject==='本周研发信息同步'));return [1,2]},
    fetchAll(){return [{uid:1,envelope:{subject:title}},{uid:2,envelope:{subject:'普通通知'}}]},
    fetchOne(id){
      assert.equal(id,'1')
      return {source:Buffer.from('Subject: '+title+'\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n一、部门 & 平台甲：\n已转入测试。\n二、部门 & 平台乙：\n计划上线。\n-----原始邮件-----\n无关正文。')}
    }
  })
  await collect(store,account,create)
  const rows=store.pending(box)
  assert.equal(rows.length,2)
  assert.equal(new Set(rows.map(r=>r.queueId)).size,2)
  assert(!rows.some(r=>r.body.includes('无关正文')))
})
test('PPTX 按幻灯片顺序提取，跳过备注。Excel 允许空的合并单元格',async()=>{
  const zip=new JSZip()
  for(const i of [10,2])zip.file('ppt/slides/slide'+i+'.xml','<a:p xmlns:a="urn:test"><a:t>标题'+i+'</a:t></a:p>')
  zip.file('ppt/notesSlides/notesSlide1.xml','不应出现')
  const r=await parseFile('file.pptx',await zip.generateAsync({type:'nodebuffer'}))
  assert.match(r.parts[0].body,/标题2[\s\S]*标题10/)
  assert(!r.parts[0].body.includes('不应出现'))
  const book=new Excel.Workbook(),sheet=book.addWorksheet('样例')
  sheet.mergeCells('B2:D2')
  sheet.getCell('A2').value='相关记录'
  const x=await parseFile('file.xlsx',await book.xlsx.writeBuffer())
  assert.match(x.parts[0].body,/相关记录/)
})
test('手动查阅 ZIP 仅读允许的文档和图中文字，跳过元数据、跨目录及多层归档',async()=>{
  const zip=new JSZip()
  zip.file('图纸/架构.drawio','<mxGraphModel><root><mxCell value="&lt;b&gt;双机&lt;/b&gt;"/><mxCell value="网络"/></root></mxGraphModel>')
  zip.file('正文.txt','交付计划')
  zip.file('__MACOSX/._正文.txt','隐藏元数据')
  zip.file('内层.zip','未读取')
  zip.file('../越界.txt','未读取')
  const buf=await zip.generateAsync({type:'nodebuffer'})
  await assert.rejects(parseFile('报告.zip',buf))
  const result=await parseFile('报告.zip',buf,'review')
  assert.deepEqual(result.parts.map(p=>p.body),['双机\n网络','交付计划'])
  assert.equal(result.warnings.length,2)
  assert.equal(result.parts[0].method,'图中文字')
  assert(!result.files)
})
test('EML 的自动速览、正常导入、手动识别互不混用',async()=>{
  const zip=new JSZip()
  zip.file('inside.txt','attachment only')
  const body=await zip.generateAsync({type:'base64'})
  const eml=Buffer.from('Content-Type: multipart/mixed; boundary=abc\r\n\r\n--abc\r\nContent-Type: text/plain\r\n\r\nmail only\r\n--abc\r\nContent-Disposition: attachment; filename="data.zip"\r\nContent-Type: application/zip\r\nContent-Transfer-Encoding: base64\r\n\r\n'+body+'\r\n--abc--\r\n')
  for(const mode of ['overview','archive',false,true]){
    const r=await parseFile('m.eml',eml,mode)
    assert.equal(r.parts.length,1)
    assert.equal(r.parts[0].body,'mail only')
  }
  const r=await parseFile('m.eml',eml,'review')
  assert.equal(r.parts.length,2)
  assert.equal(r.parts[1].attachment,true)
  assert.equal(r.parts[1].body,'attachment only')
  assert.equal(r.files,undefined)
})
test('拒绝超出数量上限的压缩包及带文档类型声明的架构图',async()=>{
  const zip=new JSZip()
  for(let i=0;i<41;i++)zip.file(i+'.txt','文字')
  const bytes=await zip.generateAsync({type:'nodebuffer'})
  await assert.rejects(parseFile('too-many.zip',bytes,'review'),/40/)
  await assert.rejects(parseFile('unsafe.drawio',Buffer.from('<!DOCTYPE diagram><diagram/>'),'review'),/声明/)
})
