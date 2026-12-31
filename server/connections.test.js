import test from 'node:test'
import assert from 'node:assert/strict'
import {operate} from './accounts.js'
import {openStore} from './store.js'
import {vault} from './vault.js'
import {deliver} from './send.js'

const login={provider:'custom',user:'a@example.invalid',password:'temporary-credential',host:'imap.example.invalid',
  port:143,smtpHost:'smtp.example.invalid',smtpPort:587,sendEnabled:true,remember:true}
function fixture(t){
  const db=openStore(':memory:')
  t.after(()=>db.close())
  const saved=new Map()
  const store=db.sync
  const keychain=vault(store,'fixture',id=>({
    setPassword(s){saved.set(id,s)},getPassword(){return saved.get(id)},deleteCredential(){saved.delete(id)}
  }))
  const session={accounts:new Map(),store,vault:keychain}
  const history={imap:[],smtp:[],writes:[],fail:false,closed:0}
  const imap=options=>{
    history.imap.push(options)
    return {
      on(){},close(){history.closed++},
      connect(){if(options.auth.pass==='wrong')throw Object.assign(Error('sensitive details'),{authenticationFailed:true})},
      mailboxOpen(path,opts){assert.equal(path,'INBOX');assert.deepEqual(opts,{readOnly:true});return opts}
    }
  }
  const smtp=options=>{
    history.smtp.push(options)
    return {
      verify(){if(history.fail)throw Error('private diagnostics');return true},
      sendMail(message){history.writes.push(message);return {accepted:message.to,rejected:[]}},
      close(){history.closed++}
    }
  }
  const call=(action,input={})=>operate(session,action,input,'',{},imap,smtp)
  return {db,store,saved,session,history,call,smtp}
}

test('试连不下载邮件、不投递、不保存账号或授权，固定服务商不得覆盖主机',async t=>{
  const {call,history,saved}=fixture(t)
  const result=await call('test',{...login,provider:'exmail'})
  assert.ok(result.ok)
  assert.equal(history.imap[0].host,'imap.exmail.qq.com')
  assert.equal(history.imap[0].port,993)
  assert.equal(history.smtp[0].host,'smtp.exmail.qq.com')
  assert.equal(history.smtp[0].port,465)
  assert.equal(history.closed,2)
  assert.deepEqual(history.writes,[])
  assert.equal(saved.size,0)
  assert.deepEqual((await call('status')).accounts,[])
  await call('test',{...login,sendEnabled:false})
  assert.equal(history.smtp.length,1)
  for(const patch of [{port:110},{smtpPort:25},{host:'https://host.invalid'},{smtpHost:'smtp.example.invalid:587'}])
    await assert.rejects(call('test',{...login,...patch}))
  assert.equal(history.imap.length,2)
})

test('自定义收发服务器强制加密，恢复后沿用配置，状态接口不泄露密钥',async t=>{
  const {call,history,saved,session,smtp}=fixture(t)
  await call('connect',login)
  session.accounts.clear()
  await session.vault.restore(session)
  const [a]=(await call('status')).accounts
  assert.equal(saved.size,1)
  assert.equal(a.remember,true)
  assert.deepEqual(a.imap,{host:login.host,port:143})
  assert.deepEqual(a.smtp,{host:login.smtpHost,port:587})
  assert.equal(JSON.stringify(a).includes(login.password),false)
  await call('test',{id:a.id,smtpHost:'ignore.invalid',host:'ignore.invalid'})
  assert.ok(history.imap.every(o=>o.host===login.host&&o.port===143&&!o.secure&&o.doSTARTTLS))
  assert.equal(history.writes.length,0)
  await deliver(session.accounts.get(a.id),{from:a.user,to:'recipient@example.invalid',title:'test',body:'test',confirm:true},{factory:smtp})
  assert.equal(history.writes.length,1)
  assert.equal(history.smtp.length,3)
  assert.ok(history.smtp.every(o=>o.host===login.smtpHost&&o.port===587&&!o.secure&&o.requireTLS))
  history.fail=true
  await assert.rejects(call('test',{id:a.id}),/SMTP/)
  const [status]=(await call('status')).accounts
  assert.equal(status.connection.ok,false)
  assert.doesNotMatch(JSON.stringify(status),/private diagnostics|temporary-credential/)
})

test('重连失败保留原登录，更新只影响目标邮箱且保留偏好缓存，断开保留本地周报',async t=>{
  const {call,session,store,saved,db,history}=fixture(t)
  const {id}=await call('connect',login)
  const {id:other}=await call('connect',{...login,user:'b@example.invalid'})
  const before=session.accounts.get(id)
  const oldSecret=saved.get(before.savedId)
  const [a]=(await call('status')).accounts
  await call('preferences',{id,alias:'技术组',rank:3,color:'#2059ce'})
  await call('cache',{id,enabled:true})
  db.write({revision:0,imports:[{id:'saved',user:true,product:'资料',date:'2026-12-01',mailbox:a.user,body:'保留',items:[]}],subscriptions:[]})
  const update={...login,reconnectId:id,password:'updated'}
  await assert.rejects(call('connect',{...update,password:'wrong'}),/授权码/)
  await assert.rejects(call('connect',{...update,host:'another.invalid'}),/原连接/)
  await assert.rejects(call('connect',{...update,user:'b@example.invalid'}),/原连接/)
  history.fail=true
  await assert.rejects(call('connect',update),/SMTP/)
  history.fail=false
  assert.equal(saved.get(before.savedId),oldSecret)
  assert.equal(session.accounts.get(id),before)
  const next=await call('connect',{...update,manageEnabled:true})
  assert.ok(!session.accounts.has(id)&&session.accounts.has(other))
  assert.equal(saved.size,2)
  assert.equal(JSON.parse(saved.get(before.savedId)).password,'updated')
  const account=(await call('status')).accounts.find(row=>row.id===next.id)
  assert.ok(account.manageEnabled&&account.cache)
  assert.equal(account.box,a.box)
  assert.equal(account.alias,'技术组')
  const temporary=await call('connect',{...update,reconnectId:next.id,remember:false})
  assert.equal(saved.size,1)
  assert.ok(store.cache.enabled(a.box))
  await call('disconnect',temporary)
  assert.ok(!store.cache.enabled(a.box))
  assert.equal(db.read().imports[0].body,'保留')
  assert.deepEqual([...session.accounts.keys()],[other])
})

test('OAuth 测试仅访问收件箱信息，不读邮件、不发信',async t=>{
  const {call,session,history}=fixture(t)
  const requested=[]
  t.mock.method(globalThis,'fetch',async url=>{
    requested.push(url)
    return Response.json({id:'INBOX'})
  })
  for(const id of ['microsoft','google']){
    session.accounts.set(id,{provider:id,user:'a@example.invalid',token:'secret',sendEnabled:true,expires:Date.now()+3600000})
    assert.equal((await call('test',{id})).ok,true)
  }
  assert.match(requested[0],/mailFolders\/inbox\?\$select=id$/)
  assert.match(requested[1],/labels\/INBOX$/)
  assert.equal(requested.length,2)
  assert.equal(history.smtp.length,0)
  assert.doesNotMatch(JSON.stringify(await call('status')),/secret/)
})
