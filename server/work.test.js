import test from 'node:test'
import assert from 'node:assert/strict'
import {openStore} from './store.js'
import {source} from './work.js'
import {classify} from '../organize.js'
import {pollAccounts} from './accounts.js'
import {selectedReports} from './reader.js'
import {assistant} from './assistant.js'

const account={user:'sales@example.invalid',provider:'exmail',category:'工作邮箱'}
const original={id:'11',title:'报价',from:account.user,date:'2026-12-21',messageId:'<out>'}
const item=source(account,'sent','4',original)
const reply={id:'12',title:'新报价',from:'pm@example.invalid',date:'2026-12-22',replyTo:'<out>',stamp:Date.now()+60000}
function fixture(t){
  const db=openStore(':memory:')
  t.after(()=>db.close())
  return db.sync
}
test('回复追踪区分邮箱、时间、自己发送的邮件与独立主题，后续原样保留手工状态',t=>{
  const {work}=fixture(t)
  work.change({op:'task',id:item.id,item,patch:{state:'等回复',due:'2026-12-23'}})
  work.observe({...account,user:'b@example.invalid'},{messages:[reply]})
  work.observe(account,{messages:[{...reply,stamp:1},{...reply,from:'me <'+account.user+'>'},{...reply,replyTo:''}]})
  assert.equal(work.read().tasks[0].state,'等回复')
  work.observe(account,{messages:[reply]})
  const [record]=work.read().tasks
  assert.equal(record.state,'待处理')
  assert.equal(record.reply.title,reply.title)
  assert.equal(record.due,'2026-12-23')
  work.change({op:'task',id:item.id,patch:{state:'已完成'}})
  work.observe(account,{messages:[reply]})
  assert.equal(work.read().tasks[0].state,'已完成')
  assert.notEqual(item.id,source(account,'sent','5',original).id)
  assert.notEqual(item.id,source(account,'inbox','4',original).id)
})
test('云邮箱同一会话中的新来信转待处理',t=>{
  const {work}=fixture(t)
  const cloud={...account,provider:'google'}
  const m=source(cloud,'sent','',{...original,thread:'one',messageId:null})
  work.change({op:'task',id:m.id,item:m,patch:{state:'等回复'}})
  work.observe(cloud,{messages:[{...reply,thread:'two'}]})
  assert.equal(work.read().tasks[0].state,'等回复')
  work.observe(cloud,{messages:[{...reply,thread:'one'}]})
  assert.equal(work.read().tasks[0].state,'待处理')
})
test('规则精确匹配、叠加标签、静音优先与移除去重',t=>{
  const {work}=fixture(t)
  const rule={mailbox:account.user,sender:reply.from,subject:'报价',exact:true,tag:'项目',action:'待处理'}
  work.change({op:'rule',item:rule})
  work.change({op:'rule',item:{...rule,action:'关注'}})
  const {rules}=work.change({op:'rule',item:{...rule,action:'静音',tag:'低频'}})
  const m={...reply,mailbox:account.user}
  assert.deepEqual(classify(rules,m),{tags:['低频','项目'],priority:'静音',todo:true})
  assert.equal(classify(rules,{...m,from:'x'+reply.from}).priority,'')
  work.observe(account,{messages:[reply]})
  assert.equal(work.read().tasks.length,0)
  work.change({op:'deleteRule',id:rules[0].id})
  work.observe(account,{messages:[reply,reply]})
  const {tasks}=work.read()
  assert.equal(tasks.length,1)
  assert.equal(tasks[0].state,'待处理')
  work.change({op:'remove',id:tasks[0].id})
  work.observe(account,{messages:[reply]})
  assert.equal(work.read().tasks.length,0)
})
test('后台只读检查翻页查找回复，读取标题时不下载正文',async t=>{
  const store=fixture(t)
  store.work.change({op:'task',id:item.id,item,patch:{state:'等回复'}})
  const session={accounts:new Map([['id',{...account,savedId:'saved'}]]),store}
  let count=0
  const create=()=>({
    on(){},close(){},connect(){count++},
    mailboxOpen(path,options){assert.equal(path,'INBOX');return {...options,uidValidity:4}},
    search:()=>Array.from({length:21},(_,i)=>i+1),
    fetchAll:ids=>ids.split(',').map(uid=>({uid,internalDate:new Date(reply.stamp),
      envelope:{subject:'主题',from:[{address:reply.from}],inReplyTo:uid==='1'?original.messageId:''}}))
  })
  await pollAccounts(session,{},create)
  assert.equal(count,2)
  assert.equal(store.work.read().tasks[0].state,'待处理')
  await pollAccounts(session,{},create,Date.now()+600000)
  assert.equal(count,2)
})
test('仅预览显式返回二进制附件，归档去重，下载逐字节相同',async t=>{
  const {work}=fixture(t)
  const data=Buffer.from([0,255,15])
  const fetch=async()=>Buffer.from(['Subject: Test','MIME-Version: 1.0','Content-Type: multipart/mixed; boundary=B','','--B','Content-Type: application/octet-stream','Content-Disposition: attachment; filename="demo.bin"','Content-Transfer-Encoding: base64','',data.toString('base64'),'--B--',''].join('\r\n'))
  assert.equal((await selectedReports(account,[reply],fetch)).files,undefined)
  const {files}=await selectedReports(account,[reply],fetch,true)
  assert.equal(files[0].data,data.toString('base64'))
  const meta={name:files[0].name,mailbox:account.user}
  work.save(meta,data)
  const saved=work.save(meta,data)
  assert.equal(saved.files.length,1)
  const id=saved.files[0].id
  assert.equal(work.file(id).data,files[0].data)
  work.change({op:'deleteFile',id})
  assert.throws(()=>work.file(id))
})
test('模型调用要求确认，拒绝明文远程服务和重定向，错误不回传密钥',async()=>{
  const input={model:'test',mode:'售前摘要',text:'本周进度',base:'https://ai.example.invalid/v1/',key:'test-value'}
  const never=()=>assert.fail('不应发出请求')
  await assert.rejects(assistant(input,never),/核对/)
  input.confirmed=true
  await assert.rejects(assistant({...input,base:'http://ai.example.invalid'},never),/HTTPS/)
  const result=await assistant(input,async(url,options)=>{
    assert.equal(url.pathname,'/v1/chat/completions')
    assert.equal(options.redirect,'error')
    assert.equal(options.headers.Authorization,'Bearer test-value')
    assert.equal(JSON.parse(options.body).messages[1].content,input.text)
    return Response.json({choices:[{message:{content:'结果'}}]})
  })
  assert.equal(result.output,'结果')
  await assert.rejects(assistant(input,async()=>{throw Error(input.key)}),/模型请求失败/)
})

test('再次归档旧版附件时复用同一来源，其他邮箱单独保存',async t=>{
  const {DatabaseSync}=await import('node:sqlite')
  const {workStore}=await import('./work.js')
  const {digest}=await import('./sync.js')
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const work=workStore(db)
  const name='test.txt',mailbox='test@example.invalid',title='测试',source='mail-id'
  const content=Buffer.from('text')
  const id=digest(JSON.stringify([name,mailbox,title,'个人邮箱',source,digest(content)]))
  db.prepare('INSERT INTO files VALUES(?,?,?,?,?,?,?)').run(id,name,mailbox,'个人邮箱',title,'2026-01-01',content)
  const saved=work.save({name,mailbox,title,source},content)
  assert.deepEqual(saved.files.map(f=>f.id),[id])
  assert.equal(work.save({name,mailbox:'another@example.invalid',title,source},content).files.length,2)
})

test('速览跳过大邮件、不解析附件、单封最多取 32000 字',async()=>{
  const raw=Buffer.from('Subject: hello\r\nContent-Type: multipart/mixed; boundary=abc\r\n\r\n--abc\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n'+'a'.repeat(34000)+'\r\n--abc\r\nContent-Disposition: attachment; filename=secret.txt\r\nContent-Type: text/plain\r\n\r\nsecret\r\n--abc--\r\n')
  const downloaded=[]
  const result=await selectedReports(account,[{...reply,size:2000000},{...reply,id:'8'}],async id=>{downloaded.push(id);return raw},'overview')
  assert.deepEqual(downloaded,['8'])
  assert.equal(result.parts.length,1)
  assert.equal(result.parts[0].body.length,32000)
  assert.equal(result.parts[0].clipped,true)
  assert.equal(result.parts[0].attachmentCount,1)
  assert.equal(result.files,undefined)
  assert.ok(!JSON.stringify(result).includes('secret'))
})
