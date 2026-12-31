import assert from 'node:assert/strict'
import test from 'node:test'
import {randomUUID} from 'node:crypto'
import {simpleParser} from 'mailparser'
import Excel from 'exceljs'
import {openStore} from './store.js'
import {deliver} from './send.js'
import {operate,pollAccounts} from './accounts.js'
import {assistant} from './assistant.js'
import {mailHtml} from './html.js'
import {parseFile} from './documents.js'
import {extractReport} from '../report.js'
import {stageOf} from '../insights.js'
import {extractNotes,category} from '../overview.js'
import {answers,fileMatches,compareWeeks,weeklyGroups} from '../reading.js'
import {aliasGroups,digestRows,stateOf,transitions} from '../signals.js'
import {invoicesFor,ledgerCsv,tripsFor} from '../ledger.js'
import {mailboxKey} from './sync.js'

const user='me@example.invalid'
const input={confirm:true,from:user,to:'one@example.invalid',cc:'copy@example.invalid',bcc:'hidden@example.invalid',
  title:'讨论',body:'见附件',attachments:[{name:'资料.txt',data:'YWJj'}]}
test('两种云邮箱的 MIME 包含所有信封收件人和真实附件字节，禁止重复收件人与伪造文件路径',async()=>{
  for(const provider of ['microsoft','google']){
    const account={provider,token:'mock',user,sendEnabled:true}
    const result=await deliver(account,input,{request:async(url,opt)=>{
      const raw=provider==='google'?Buffer.from(JSON.parse(opt.body).raw,'base64url'):Buffer.from(opt.body,'base64')
      const mail=await simpleParser(raw)
      assert.equal(mail.cc.text,input.cc)
      assert.equal(mail.bcc.text,input.bcc)
      assert.equal(mail.attachments[0].content.toString(),'abc')
      return new Response('')
    }})
    assert.deepEqual(result.accepted,[input.to,input.cc,input.bcc])
    for(const patch of [{cc:input.bcc},{attachments:[{path:'/tmp/path'}]},{attachments:[{name:'a',data:'%%'}]},{bcc:'a\r\nbcc:x@example.invalid'}]){
      await assert.rejects(deliver(account,{...input,...patch},{request:assert.fail}),/附件|核对/)
    }
  }
})
test('只保留允许的表格与内嵌图片，排除脚本、样式、表单、远程追踪，全部回复不带密送',async()=>{
  const html=mailHtml('<head><style>bad</style></head><script>bad</script><form>bad</form><svg onload="bad"></svg><table><tr><td colspan="2" style="bad">ok</td></tr></table><a href="https://bad/">go</a><img src="cid:x" onerror="bad"><img src="https://bad">',[{cid:'x',related:true,contentType:'image/png',content:Buffer.from('abc')}])
  assert.doesNotMatch(html,/href|bad|http|onerror|script|form|style/)
  assert.match(html,/colspan="2">ok/)
  assert.match(html,/data:image\/png;base64,YWJj/)
  const raw=Buffer.from('From: a@example.invalid\r\nTo: '+user+'\r\nCc: '+input.cc+'\r\nBcc: '+input.bcc+'\r\nContent-Type: text/html\r\n\r\n<b>ok</b>')
  const {parts:[m]}=await parseFile('test.eml',raw,true)
  assert.deepEqual(m.recipients,[user,input.cc])
  assert.equal(m.html,'<b>ok</b>')
  assert.equal((await parseFile('test.eml',raw,'overview')).parts[0].html,undefined)
})
function setup(t){
  const db=openStore(':memory:')
  t.after(()=>db.close())
  const a={user,provider:'custom',host:'imap.example.invalid',expires:Date.now()+3600000}
  const session={accounts:new Map([['a',a]]),store:db.sync}
  const moves=[],created=[],opened=[]
  const create=()=>({
    on(){},connect(){},close(){},capabilities:new Set(['MOVE']),search(){return [1,2]},
    list(){return [{path:'Bin',specialUse:'\\Trash'},{path:'Projects'}]},
    mailboxCreate(name){created.push(name)},
    mailboxOpen(name,opts){opened.push(name);return {...opts,uidValidity:3}},
    fetchAll(){return [1,2].map(uid=>({uid,internalDate:new Date(),flags:new Set(),envelope:{subject:'mail'+uid}}))},
    fetchOne(id){return {source:Buffer.from('Subject: test\r\n\r\ntext'+id)}},
    messageMove(id,path){moves.push([id,path]);return true}
  })
  const call=(op,data={})=>operate(session,op,{id:'a',...data},'',{},create)
  return {db,a,session,call,moves,created,opened}
}
test('同一草稿自动保存只产生一条，保留抄送密送和需重选的附件名，不保留附件数据',t=>{
  const {db}=setup(t),work=db.sync.work,key=randomUUID()
  const item={...input,key,pending:['资料.txt']}
  work.change({op:'draft',item})
  work.change({op:'draft',id:key,item:{...item,body:'第二版'}})
  const rows=work.read().drafts
  assert.equal(rows.length,1)
  assert.equal(rows[0].body,'第二版')
  assert.equal(rows[0].cc,input.cc)
  assert.equal(rows[0].bcc,input.bcc)
  assert.deepEqual(rows[0].pending,item.pending)
  assert.equal(rows[0].attachments,undefined)
  assert.throws(()=>work.change({op:'draft',item}))
})
test('文件夹创建和移动需要专门权限，只使用服务端列出的目标，支持已删除移回',async t=>{
  const {call,a,created,moves,opened}=setup(t)
  const add={confirm:true,name:'Projects',mailbox:user}
  await assert.rejects(call('folders',add))
  a.manageEnabled=true
  await assert.rejects(call('folders',{...add,name:'../bad'}))
  const {folders:[{key}]}=await call('folders',add)
  assert.deepEqual(created,['Projects'])
  await assert.rejects(call('list',{folder:'custom-bad'}))
  for(const [folder,command] of [['inbox',key],[key,'inbox'],['inbox','trash'],['trash','inbox']]){
    const l=await call('list',{folder})
    const m=l.messages[0]
    await call('manage',{key:l.key,ids:[m.id],origin:m.origin.id,command,mailbox:user,confirm:true})
    assert.equal(l.messages.length,1)
  }
  assert.ok(opened.includes('Projects'))
  assert.deepEqual(moves.map(v=>v[1]),['Projects','INBOX','Bin','INBOX'])
})
test('按需保存选中正文可离线重读，重复保存不覆盖，关闭缓存立刻清除',async t=>{
  const {call}=setup(t)
  await call('cache',{enabled:true})
  const {key}=await call('list',{days:365})
  const args={key,ids:['1','2'],overview:true,keepText:true}
  assert.equal((await call('read',args)).saved,2)
  assert.equal((await call('read',args)).saved,0)
  const l=await call('list',{offline:true})
  assert.equal(l.messages.filter(m=>m.readable).length,2)
  assert.equal((await call('read',{key:l.key,ids:['1']})).parts[0].body,'text1')
  await call('cache',{enabled:false})
  await assert.rejects(call('list',{offline:true}))
})
test('后台失败后按时间退避，恢复后清除错误',async t=>{
  const {session,a,db}=setup(t)
  db.sync.cache.toggle(mailboxKey(a),true)
  const now=Date.now()
  let count=0
  const create=()=>({on(){},close(){},connect(){if(++count===1)throw Error()},mailboxOpen(){return {readOnly:true,uidValidity:1}},search(){return []}})
  for(const n of [0,5000,59000])await pollAccounts(session,{},create,now+n)
  assert.equal(count,1)
  await pollAccounts(session,{},create,now+60000)
  assert.equal(count,2)
  assert.equal(a.scanFailures,0)
})
const mail=(title,body,date='2026-03-01',extra={})=>({title,body,date,...extra,notes:extractNotes({title,body,...extra})})
test('抄送与本人请求分离，跨周项目别名和冲突保留来源，日报不混入旧周',()=>{
  const cc=mail('项目','请确认交付时间。',undefined,{mailbox:user,cc:user,to:input.to})
  assert.ok(category(cc,'团队动作'))
  assert.ok(!category(cc,'需回应'))
  const aliases=aliasGroups('远山航空=远航')
  assert.throws(()=>aliasGroups('远山航空=远航\n远航=另一项目'))
  const list=[mail('进展','远山航空：已完成测试。'),mail('最新','远航：未完成测试。','2026-03-09')]
  const rows=answers(list,'远山航空','2026-03-09','',aliases)
  assert.equal(rows.length,2)
  const diff=transitions(compareWeeks(weeklyGroups(rows)),aliases)
  assert.match(diff[0].status,/冲突/)
  assert.equal(digestRows(rows,'2026-03-09',false).length,1)
  const files=fileMatches({...list[1],session:true,review:{parts:[{body:'远航存在延期风险。'}]}},'远山航空有什么风险',aliases)
  assert.equal(files[0].text,'远航')
})
test('计划、问句与取消不能判断为已发布，开发完成与转入测试分开',()=>{
  for(const s of ['已发布吗？','计划正式发布','尚未正式发布','已取消正式发布','未发布','拟发布','预计明天上线'])assert.notEqual(stageOf(s),'已发布')
  assert.equal(stateOf('服务 v2.0：已取消。'),'取消')
  assert.equal(stateOf('服务 v2.0：开发完成，转入测试阶段。'),'测试中')
  assert.equal(stateOf('更正：尚未发布。'),'更正')
})
test('票据明细按票号去重，保护长票号和公式，航班与酒店按时间排序',()=>{
  const m=mail('电子发票 发票号码 12345678901234567890','发票抬头：=危险\n开票金额：18.00')
  const rows=invoicesFor([m,m])
  assert.equal(rows.length,1)
  assert.equal(rows[0].sources.length,2)
  assert.match(ledgerCsv(rows),/'=危险/)
  const trips=tripsFor([mail('酒店确认','入住日期：2026年3月1日'),mail('航班确认','航班号：CA1234 起飞时间：2026-02-28 17:30')])
  assert.equal(trips[0].m.notes.scene,'航班')
  assert.equal(trips[0].when,'2026-02-28 17:30')
})
test('表格兼容合并单元格与值为零的计算结果，不运行未计算公式',async()=>{
  const book=new Excel.Workbook(),sheet=book.addWorksheet('进度')
  sheet.addRow(['项目','数量','进度'])
  sheet.addRow(['示例',{formula:'1-1',result:0},'验证'])
  sheet.addRow(['',{formula:'1+1'},'交付'])
  sheet.mergeCells('A2:A3')
  const {parts:[p]}=await parseFile('工作.xlsx',Buffer.from(await book.xlsx.writeBuffer()))
  assert.match(p.body,/项目：示例，数量：0/)
  assert.match(p.body,/第3行 · 项目：示例，数量：\[公式未计算\]/)
})
test('模型返回真实用量和截断提示，限制输出长度',async()=>{
  const data={base:'http://localhost:11434/v1',model:'local',mode:'翻译中文',confirmed:true,text:'abc',maxTokens:512}
  const r=await assistant(data,async(_,opts)=>{
    assert.equal(JSON.parse(opts.body).max_tokens,512)
    return Response.json({choices:[{message:{content:'译文'},finish_reason:'length'}],usage:{total_tokens:600}})
  })
  assert.equal(r.used,600)
  assert.equal(r.truncated,true)
  await assert.rejects(assistant({...data,maxTokens:70000}))
})

test('测试环境部署、旧功能对照、流程文档和进行中的局部页面不触发正式发布候选',()=>{
  for(const text of ['新版本已发布至测试环境','对照已上线的菜单','《项目评审流程》已于周二发布','模块开发进行中，部分页面已上线']){
    assert.notEqual(stageOf(text),'已发布')
    assert.ok(!extractReport(text).items[0]?.releaseHint)
  }
  assert.equal(stageOf('应用已发布至测试环境'),'测试中')
  assert.equal(extractReport('应用已发布至测试环境').items[0].stage,'测试中')
})

test('更正关联到被修订的同版原句，其他版本和其他邮箱保持独立',()=>{
  const rows=[
    mail('记录','Atlas v2.0：已完成验收。','2026-03-01',{box:'a'}),
    mail('日期','25号正式入场，计划完成部署。','2026-03-09',{box:'a'}),
    mail('跟进','更正：Atlas v2.0：尚未完成验收。','2026-03-09',{box:'a'}),
    mail('进展','Atlas v2.1：计划上线。','2026-03-09',{box:'a'}),
    mail('回信','Atlas v2.0：正在测试。','2026-03-09',{box:'b'})
  ].map(m=>({m,facts:[{text:m.body,start:0}]}))
  const changes=transitions(compareWeeks(weeklyGroups(rows)))
  assert.equal(changes.length,3)
  assert.equal(changes.filter(c=>c.before).length,1)
  assert.equal(changes.find(c=>c.before).status,'有更正')
  assert.equal(stateOf('是否已取消？'),'')
})
