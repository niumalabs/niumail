import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync,readdirSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {EventEmitter,once} from 'node:events'
import {PassThrough} from 'node:stream'
import {openStore} from './store.js'
import {bridgeQuery,installBridge} from './bridge.js'
import {parseFile} from './document-pool.js'
import {operate} from './accounts.js'
import {beginOAuth,cloudChanges} from './cloud.js'
import {waitForInbox,stopLive} from './live.js'
import {manageMessage} from './manage.js'
import {reportPatch} from '../core/records.ts'
import {digest} from '../core/digest.ts'

function temp(t){
  const root=mkdtempSync(join(tmpdir(),'niumail-test-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  return join(root,'test.sqlite')
}
function memory(t){
  const db=openStore(':memory:')
  t.after(()=>db.close())
  return db
}
const report=(id,body)=>({id,body,mailbox:'a@test.invalid',user:true,date:'2026-12-10',product:'产品A',title:'周报',items:[]})
const search=async(db,term,filter={})=>(await db.sync.library.execute({op:'search',term,...filter})).hits

test('增量保存保留未改动周报，冲突与无效更新回滚，全文索引同步',async t=>{
  const db=memory(t)
  const a=report('a','麒麟 V10 SP2'),b=report('b','银河测试'),c=report('c','报价调整')
  db.write(reportPatch([], [a,b,c],0,[]))
  const next=report('b','试用授权 "企业"')
  const patch=reportPatch([a,b,c],[a,next],1,[])
  assert.deepEqual(patch.upserts,[next])
  assert.deepEqual(patch.removals,['c'])
  db.write(patch)
  assert.throws(()=>db.write(patch),{status:409})
  assert.throws(()=>db.write({...patch,revision:2,upserts:[{...next,body:''}],removals:['a']}))
  assert.deepEqual(db.read().imports,[a,next])
  assert.equal((await search(db,'麟 v10')).length,1)
  assert.equal((await search(db,'企业 "')).length,1)
  assert.equal((await search(db,'银河')).length,0)
  assert.equal((await search(db,'报价')).length,0)
  assert.equal((await search(db,'麒麟',{kind:'事项'})).length,0)
  assert.equal((await search(db,'麒麟',{mailbox:'b@test.invalid'})).length,0)
})
test('工作台跨窗口游标只返回最终改动，移除任务同时清除索引',async t=>{
  const db=memory(t),work=db.sync.work
  const first=work.delta('')
  assert.deepEqual(first.snapshot.contacts,[])
  const id='1'.repeat(64)
  work.change({op:'task',id,item:{box:'x',title:'技术复核',mailbox:'a',body:'离线交付'}})
  const added=work.change({op:'task',id,patch:{star:true}},first.cursor)
  assert.equal(added.changes.length,1)
  assert.ok(added.changes[0].value.star)
  assert.equal((await search(db,'离线 技术')).length,1)
  const removed=work.change({op:'remove',id},added.cursor)
  assert.equal(removed.changes[0].value,null)
  assert.deepEqual(work.delta(removed.cursor).changes,[])
  assert.ok(work.delta('other.7').snapshot)
  assert.equal((await search(db,'离线')).length,0)
})
test('缓存跨账号、复用行号、正文刷新与清理，旧的搜索结果不能打开另一封邮件',async t=>{
  const db=memory(t),{cache,library}=db.sync
  const add=(box,body)=>{
    cache.toggle(box,true)
    library.save(box,{user:box})
    cache.save(box,'inbox',{validity:'1',messages:[{id:'1',title:'客户',date:'2026-12-12'}]})
    cache.saveBody(box,'inbox','1','1',{parts:[{body}]})
  }
  add('first','私有云')
  const [hit]=await search(db,'云')
  assert.equal((await library.execute({...hit,op:'body'})).parts[0].body,'私有云')
  cache.toggle('first',false)
  add('second','桌面云')
  assert.equal((await search(db,'云',{mailbox:'first'})).length,0)
  await assert.rejects(library.execute({...hit,op:'body'}))
  await library.execute({op:'clear',confirm:true})
  assert.deepEqual(await search(db,'云'),[])
})
test('分页加密工作区单独存储，错误密码不回退，重开后保留增量更新和全文检索',async t=>{
  const path=temp(t),password='temporary-password'
  const open=()=>openStore(path,password,'paged')
  assert.throws(()=>openStore(path,undefined,'paged'))
  let db=open()
  db.write(reportPatch([],[report('item','私有数据标记 confidential-test-line')],0,[]))
  db.sync.work.save({name:'a.txt'},Buffer.from('独立工作区附件'))
  db.close()
  assert.equal(existsSync(path),false)
  const bytes=readFileSync(path+'.paged')
  assert.ok(!bytes.includes('SQLite format')&&!bytes.includes('confidential-test-line'))
  assert.throws(()=>openStore(path,password+'wrong','paged'))
  db=open()
  assert.equal((await search(db,'私有')).length,1)
  assert.equal((await db.sync.library.execute({op:'index'})).ok,1)
  assert.equal((await search(db,'附件')).length,1)
  db.close()
})
test('本次服务自动备份需确认，可停止，联系人和签名可合并恢复且地址去重',async t=>{
  const path=temp(t)
  const db=openStore(path),target=memory(t)
  t.after(()=>db.close())
  const {work,library}=db.sync,password='test-backup-password'
  const email='person@test.invalid'
  work.change({op:'contact',item:{name:'客户',email}})
  assert.throws(()=>work.change({op:'contact',item:{name:'客户',email:email.toUpperCase()}}))
  assert.throws(()=>work.change({op:'contact',item:{name:'客户',email:email+'\r\nBcc:x@test.invalid'}}))
  work.change({op:'signature',item:{mailbox:email,body:'谢谢'}})
  const input={op:'startBackup',password}
  await assert.rejects(library.execute(input))
  const result=await library.execute({...input,confirm:true})
  assert.ok(result.active&&result.last)
  const [name]=readdirSync(result.directory)
  assert.match(name,/\.nmbackup$/)
  const data=readFileSync(join(result.directory,name),'utf8')
  assert.ok(!data.includes(email))
  assert.ok(!(await library.execute({op:'stopBackup'})).active)
  const restore=op=>target.sync.library.execute({op,password,data})
  assert.equal((await restore('preview')).records,2)
  assert.deepEqual(target.sync.work.read().contacts,[])
  assert.equal((await restore('restore')).records,2)
  assert.equal((await restore('restore')).skipped,2)
  assert.equal(target.sync.work.read().signatures[0].body,'谢谢')
  assert.equal(target.sync.work.read().contacts[0].email,email)
})
test('多封速览隔离各来源并控制模型输入，附件并发错误互不影响',async()=>{
  const original=Buffer.from('麒麟适配测试中')
  const results=await Promise.allSettled([parseFile('test.txt',original),parseFile('broken.docx',Buffer.from('abc')),parseFile('ok.txt',original)])
  assert.deepEqual(results.map(r=>r.status),['fulfilled','rejected','fulfilled'])
  assert.equal(original.toString(),'麒麟适配测试中')
  const result=digest([{sourceName:'第一封',body:'产品发布延期。\n'+'A'.repeat(25000)},...results[2].value.parts])
  assert.match(result.prompt,/\[2\] ok.txt/)
  assert.ok(result.prompt.length<=24000)
  assert.equal(result.material.length,2)
  assert.ok(result.material[0].short)
})
test('桌面管道仅返回允许的本机只读数据，支持 UTF-8 和分块消息',async t=>{
  const db=memory(t),input=new PassThrough(),output=new PassThrough()
  const lines=installBridge(()=>db,input,output)
  t.after(()=>lines.close())
  await assert.rejects(bridgeQuery(db.sync,{op:'clear',confirm:true}))
  const id='c'.repeat(36)
  db.write(reportPatch([],[report('item','客户验收')],0,[]))
  const pending=once(output,'data')
  input.write(id+' ')
  input.end(Buffer.from(JSON.stringify({op:'search',term:'验收'})).toString('base64')+'\n')
  const [line]=await pending
  const reply=JSON.parse(Buffer.from(line.toString().split(' ')[2],'base64'))
  assert.equal(reply.hits[0].body,'客户验收')
})
test('IMAP 管理操作严格校验授权、归属、确认和 UIDVALIDITY，归档只使用原生 MOVE',async t=>{
  const db=memory(t)
  const a={user:'a@example.invalid',host:'imap.example.invalid',provider:'custom',expires:Date.now()+60000}
  const session={accounts:new Map([['a',a]]),store:db.sync}
  const writes=[]
  let validity=11,canMove=false
  const create=()=>({
    on(){},connect(){},close(){},search(){return [3]},
    capabilities:new Set(canMove?['MOVE']:[]),
    mailboxOpen(folder,opts){return {...opts,uidValidity:validity}},
    list(){return [{path:'Archived',specialUse:'\\Archive'}]},
    fetchAll(){return [{uid:3,flags:new Set(),internalDate:new Date(),envelope:{subject:'邮件'}}]},
    messageMove(...args){writes.push(args);return true},
    messageFlagsAdd(...args){writes.push(args);return true}
  })
  const call=(op,params={})=>operate(session,op,{id:'a',...params},'',{},create)
  await call('cache',{enabled:true})
  const online=await call('list')
  const input={mailbox:a.user,key:online.key,ids:['3'],origin:online.messages[0].origin.id,confirm:true,command:'read'}
  await assert.rejects(call('manage',input))
  a.manageEnabled=true
  for(const bad of [{origin:'stale'},{confirm:false},{ids:['1']},{mailbox:'x'},{command:'delete'}])
    await assert.rejects(call('manage',{...input,...bad}))
  validity++
  await assert.rejects(call('manage',input),/变化/)
  validity--
  assert.deepEqual(writes,[])
  await call('manage',input)
  const cached=await call('list',{offline:true})
  assert.equal(cached.messages[0].unread,false)
  await assert.rejects(call('manage',{...input,key:cached.key}))
  input.command='archive'
  await assert.rejects(call('manage',input),/MOVE/)
  canMove=true
  await call('manage',input)
  assert.deepEqual(writes,[['3',['\\Seen'],{uid:true}],['3','Archived',{uid:true}]])
  assert.equal((await call('list',{offline:true})).messages.length,0)
  await assert.rejects(call('manage',input))
})
test('IMAP IDLE 共用只读连接，断开后清理订阅，十个账号仅变更源触发',async t=>{
  const accounts=new Map(),clients=new Map()
  for(let i=0;i<10;i++){
    const user='test'+i+'@example.invalid'
    accounts.set(String(i),{user,expires:Date.now()+60000})
  }
  t.after(()=>{for(const a of accounts.values())stopLive(a)})
  const session={accounts}
  const create=options=>{
    const client=new EventEmitter()
    clients.set(options.auth.user,client)
    let release
    return Object.assign(client,{
      capabilities:new Set(['IDLE']),connect(){},usable:true,
      mailboxOpen(name,opt){assert.equal(name,'INBOX');assert.equal(opt.readOnly,true);return opt},
      idle(){return new Promise(resolve=>{release=resolve})},
      close(){this.usable=false;release?.(false)}
    })
  }
  const listen=(cursors,signal)=>waitForInbox(session,[...accounts.keys()],cursors,{},create,signal,500)
  await listen({})
  await new Promise(resolve=>setImmediate(resolve))
  const state=await listen({})
  assert.equal(clients.size,10)
  assert.deepEqual(state.modes,['IMAP IDLE'])
  const other=new AbortController()
  const firstWait=listen(state.cursors,other.signal)
  const waiting=listen(state.cursors)
  other.abort()
  assert.equal((await firstWait).changed,false)
  assert.equal(accounts.get('4').live.listeners.size,1)
  clients.get('test4@example.invalid').emit('exists')
  const next=await waiting
  assert.equal(next.changed,true)
  assert.equal(next.cursors[4],state.cursors[4]+1)
  assert.equal(next.cursors[5],state.cursors[5])
  const controller=new AbortController()
  const last=listen(next.cursors,controller.signal)
  controller.abort()
  assert.equal((await last).changed,false)
  assert.equal(accounts.get('4').live,undefined)
  assert.equal(clients.get('test4@example.invalid').usable,false)
})
test('Gmail History 与 Graph Delta 分页、空变化、权限分离及云端标记',async t=>{
  const env={NIUMAIL_GOOGLE_CLIENT_ID:'demo',NIUMAIL_MICROSOFT_CLIENT_ID:'demo'}
  const requests=[],responses=[{historyId:'45'},{historyId:'46',history:[]},
    {value:[{id:'a'}],'@odata.nextLink':'https://graph.microsoft.com/v1.0/test?p=2'},
    {value:[],'@odata.deltaLink':'https://graph.microsoft.com/v1.0/test?p=3'},{},{}]
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    requests.push({url:String(url),opts})
    return Response.json(responses.shift())
  })
  for(const provider of ['google','microsoft']){
    const scopes=enabled=>new URL(beginOAuth({provider,manageEnabled:enabled},'http://localhost',env).url).searchParams.get('scope')
    assert.doesNotMatch(scopes(false),/modify|ReadWrite/)
    assert.match(scopes(true),/modify|ReadWrite/)
  }
  const google={provider:'google',token:'fake',manageEnabled:true},ms={...google,provider:'microsoft'}
  const initial=await cloudChanges(google)
  assert.deepEqual(await cloudChanges(google,initial.cursor),{cursor:'46',changed:false})
  assert.match(requests[1].url,/startHistoryId=45/)
  assert.deepEqual(await cloudChanges(ms),{changed:true,cursor:'https://graph.microsoft.com/v1.0/test?p=3'})
  await assert.rejects(cloudChanges(ms,'https://example.invalid/v1.0/?q=1'))
  await manageMessage(google,'inbox','','1','star')
  await manageMessage(ms,'inbox','','2','archive')
  assert.deepEqual(JSON.parse(requests[4].opts.body),{addLabelIds:['STARRED']})
  assert.deepEqual(JSON.parse(requests[5].opts.body),{destinationId:'archive'})
  assert.match(requests[5].url,/messages\/2\/move$/)
})
