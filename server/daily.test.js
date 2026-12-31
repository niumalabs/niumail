import assert from 'node:assert/strict'
import test from 'node:test'
import {openStore} from './store.js'
import {source} from './work.js'
import {eventOf,projectFeed} from '../projects.js'
import {deliver} from './send.js'
import {beginOAuth} from './cloud.js'
import {mailboxKey} from './sync.js'
import {operate,pollAccounts} from './accounts.js'
import {assistant} from './assistant.js'

const a={provider:'exmail',category:'工作邮箱',user:'a@example.invalid',host:'imap.example.invalid',expires:Date.now()+3600000}
const h={from:'Example <notifications@github.com>',title:'[vuejs/core] PR #88',date:'2026-01-01',stamp:Date.now(),id:'1'}
const open=t=>{
  const db=openStore(':memory:')
  t.after(()=>db.close())
  return db
}
test('独立授权发信，模拟 SMTP 验证收件人、回复引用和身份限制',async()=>{
  const data={confirm:true,from:a.user,to:'b@example.invalid',title:'测试',body:'正文',reply:'<x@test>'}
  let sent=0
  const smtp={factory(options){
    assert.equal(options.host,'smtp.exmail.qq.com')
    assert.ok(options.secure)
    return {close(){},sendMail(message){sent++;assert.equal(message.inReplyTo,data.reply);return {accepted:message.to}}}
  }}
  await assert.rejects(deliver(a,data,smtp))
  const account={...a,sendEnabled:true}
  for(const wrong of [{title:'hi\nbcc:test'},{from:'x@example.invalid'},{confirm:false},{to:'x@y.com\r\ncc:y@z.com'}])await assert.rejects(deliver(account,{...data,...wrong},smtp))
  assert.equal(sent,0)
  assert.deepEqual((await deliver(account,data,smtp)).accepted,[data.to])
  assert.equal(sent,1)
})
test('OAuth 默认只读，发信须单独授权，模拟服务商 MIME 请求',async()=>{
  for(const provider of ['google','microsoft']){
    const env={NIUMAIL_GOOGLE_CLIENT_ID:'demo',NIUMAIL_MICROSOFT_CLIENT_ID:'demo'}
    const scope=sendEnabled=>new URL(beginOAuth({provider,sendEnabled},'http://localhost',env).url).searchParams.get('scope')
    assert.doesNotMatch(scope(false),/send/i)
    assert.match(scope(true),/send/i)
    const remembered=new URL(beginOAuth({provider,sendEnabled:true,remember:true},'http://localhost',env).url).searchParams.get('scope')
    assert.match(remembered,/send/i)
    if(provider==='microsoft')assert.match(remembered,/offline_access/)
    const msg={from:a.user,to:'b@example.invalid',title:'Test',body:'test',confirm:true}
    await deliver({...a,provider,sendEnabled:true,token:'demo'},msg,{request:async(url,opt)=>{
      assert.match(url,/send/i)
      const body=provider==='google'?JSON.parse(opt.body).raw:opt.body
      assert.match(Buffer.from(body,'base64url').toString(),/Subject: Test/)
      return new Response(null,{status:202})
    }})
  }
})
test('归档附件全文与缓存搜索隔离，清理保留原文件',async t=>{
  const {library,cache,work}=open(t).sync
  const box=mailboxKey(a)
  library.save(box,{user:a.user})
  cache.toggle(box,true)
  cache.save(box,'inbox',{validity:'1',messages:[h]})
  cache.saveBody(box,'inbox','1',h.id,{parts:[{body:'文本关键字'}]})
  work.save({name:'demo.txt',mailbox:'other@example.invalid'},Buffer.from('文本关键字'))
  const call=mailbox=>library.execute({op:'search',term:'关键字 文本',mailbox})
  assert.equal((await call()).hits.length,1)
  assert.equal((await library.execute({op:'index'})).ok,1)
  assert.equal((await call('other@example.invalid')).hits[0].kind,'附件')
  assert.equal((await call(a.user)).hits[0].kind,'缓存')
  assert.equal((await call()).hits.length,2)
  await library.execute({op:'clear',confirm:true})
  assert.equal((await call()).hits.length,0)
  assert.equal(work.read().files.length,1)
})
test('加密备份隔离授权，预览回滚、损坏拒绝、重复恢复不覆盖',async t=>{
  const original=open(t),target=open(t)
  original.write({revision:0,imports:[{user:true,id:'r',account:'工作邮箱',date:'2025-10-01',product:'产品',items:[],body:'材料内容'}],subscriptions:['p']})
  original.sync.work.save({name:'demo.txt'},Buffer.from('secret text'))
  original.sync.register('opaque','profile')
  original.sync.work.change({op:'draft',item:{title:'未发邮件'}})
  const password='备份测试口令'.repeat(3)
  const {data}=await original.sync.library.execute({op:'backup',password})
  const restore=(op,patch={})=>target.sync.library.execute({op,data,password,...patch})
  assert.equal((await restore('preview')).files,1)
  assert.equal(target.read().revision,0)
  assert.equal(target.sync.work.read().files.length,0)
  await assert.rejects(restore('restore',{password:'x'.repeat(16)}))
  await assert.rejects(restore('restore',{data:data.slice(0,-8)}))
  assert.equal((await restore('restore')).records,1)
  assert.equal((await restore('restore')).skipped,3)
  assert.equal(target.read().imports[0].body,'材料内容')
  assert.deepEqual(target.sync.profiles('opaque'),[])
  assert.equal(target.sync.work.read().drafts[0].title,'未发邮件')
})
test('订阅项目按来源和编号合并，排除伪后缀和静音',t=>{
  const {work}=open(t).sync
  assert.equal(eventOf({...h,from:'notifications@github.com.other'}),undefined)
  work.change({op:'project',item:{name:'github.com/vuejs/core',events:['PR']}})
  work.observe(a,{messages:[h,{...h,id:'3',title:'[vuejs/core] Release v2'}]})
  work.observe({...a,user:'b@example.invalid'},{messages:[h]})
  const {projects,tasks}=work.read()
  assert.equal(tasks.length,2)
  assert.equal(projectFeed([...tasks,...tasks],projects).length,2)
  assert.equal(projectFeed(tasks,[{...projects[0],mute:true}]).length,0)
})
test('后台增量缓存、资料排序与等待回信提前恢复',async t=>{
  const store=open(t).sync
  const account={...a}
  const s={store,accounts:new Map([['id',account]])}
  await operate(s,'preferences',{id:'id',alias:'售前',rank:3,color:'#fafafa'})
  await operate(s,'cache',{id:'id',enabled:true})
  const item=source(a,'sent','4',{...h,messageId:'<sent>'})
  store.work.change({op:'task',id:item.id,item,patch:{state:'等回复',later:Date.now()+360000}})
  const now=Date.now()+6000
  let count=0
  const create=()=>({on(){},connect(){},close(){},mailboxOpen:()=>({readOnly:true,uidValidity:4n}),search(){count++;return [4]},
    fetchAll:()=>[{uid:4,internalDate:new Date(now),envelope:{subject:'测试',from:[{address:'pm@example.invalid'}],inReplyTo:'<sent>'}}]})
  await pollAccounts(s,{},create,now)
  await pollAccounts(s,{},create,now+1000)
  assert.equal(count,1)
  assert.equal(store.work.read().tasks[0].later,0)
  assert.equal(store.library.prefs(mailboxKey(a)).cursor,now)
  const status=await operate(s,'status',{},'',{})
  assert.equal(status.accounts[0].alias,'售前')
  assert.equal((await store.library.execute({op:'stats'})).cached,1)
})
test('本机模型策略阻断远程提交',async()=>{
  await assert.rejects(assistant({localOnly:true,base:'https://example.invalid'},()=>assert.fail()),/仅本机/)
})

import {office} from './export.js'
import {parseFile} from './documents.js'
import {matrix,transitions} from '../capability.js'
test('Word 和 Excel 导出可再次读取，Excel 文本不作为公式执行',async()=>{
  const word=await office({format:'docx',text:'摘录\n原文来源'})
  assert.match((await parseFile('test.docx',Buffer.from(word.data,'base64'))).parts[0].body,/原文来源/)
  const sheet=await office({format:'xlsx',rows:[['产品','版本','日期','阶段','进展','原句','来源'],['甲','V1','2026','测试中','=123','说明','原文']]})
  assert.match((await parseFile('test.xlsx',Buffer.from(sheet.data,'base64'))).parts[0].body,/=123/)
})
test('能力变更按版本和来源隔离，同日冲突不推断',()=>{
  const item=(date,stage,version='V1')=>({mail:{date,product:'云',user:true},text:'麒麟集群适配'+stage,versions:[version],stage})
  const rows=[item('2026-01-01','测试中'),item('2026-01-03','已发布'),item('2026-02-01','测试中','V2')]
  const result=transitions(rows)
  assert.equal(result.size,1)
  assert.equal(result.get(rows[1]).previous,rows[0])
  assert.equal(matrix(rows).rows.length,2)
  assert.match(transitions([...rows,item('2026-01-03','开发中')]).get(rows[1]).kind,/冲突/)
})

import {mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
const snapshots=!!(DatabaseSync.prototype.serialize&&DatabaseSync.prototype.deserialize)
test(snapshots?'独立加密工作区重启可读，密码不匹配或并发旧快照不能覆盖':'不支持旧快照时明确拒绝打开且不会回退为明文',t=>{
  const dir=mkdtempSync(join(tmpdir(),'nm-test-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const path=join(dir,'data.sqlite')
  const pw='not-a-real-password'
  if(!snapshots){
    assert.throws(()=>openStore(path,pw),/SQLite 序列化/)
    assert.deepEqual(readdirSync(dir),[])
    return
  }
  const db=openStore(path,pw)
  db.sync.work.change({op:'draft',item:{title:'private-sample'}})
  db.write({revision:0,imports:[],subscriptions:['id']})
  db.close()
  assert.ok(!readFileSync(path+'.encrypted').includes(Buffer.from('private-sample')))
  assert.throws(()=>openStore(path,pw+'!'),/密码错误/)
  const restored=openStore(path,pw)
  assert.equal(restored.sync.work.read().drafts[0].title,'private-sample')
  assert.deepEqual(restored.read().subscriptions,['id'])
  const fresh=openStore(path,pw)
  fresh.sync.work.change({op:'draft',item:{title:'new'}})
  assert.throws(()=>restored.sync.work.change({op:'draft',item:{title:'stale'}}))
  restored.close()
  fresh.close()
})
test('文件夹有效标识变更后不能把旧正文关联至新邮件',t=>{
  const {cache}=open(t).sync
  cache.toggle('box',true)
  cache.save('box','inbox',{validity:'1',messages:[h]})
  cache.saveBody('box','inbox','1',h.id,{parts:[]})
  cache.save('box','inbox',{validity:'2',messages:[h]})
  assert.equal(cache.read('box','inbox',{...h,validity:'1'}),null)
  assert.equal(cache.read('box','inbox',{...h,validity:'2'}),null)
})
test('恢复不会自动启用项目订阅或分类规则，草稿超限不截断',async t=>{
  const {work,library}=open(t).sync
  assert.throws(()=>work.change({op:'draft',item:{body:'a'.repeat(60001)}}))
  work.change({op:'rule',item:{subject:'日报',action:'关注'}})
  work.change({op:'project',item:{name:'github.com/vuejs/core'}})
  const password='only-for-testing'
  const {data}=await library.execute({op:'backup',password})
  const target=open(t).sync
  await target.library.execute({op:'restore',password,data})
  assert.equal(target.work.read().rules[0].enabled,false)
  assert.equal(target.work.read().projects[0].mute,true)
  assert.ok(!target.work.needed(a))
})
