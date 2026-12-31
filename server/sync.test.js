import test from 'node:test'
import assert from 'node:assert/strict'
import {openStore} from './store.js'
import {operate,pollAccounts} from './accounts.js'
import {vault,ensureLogin} from './vault.js'
import {beginOAuth} from './cloud.js'

const config={user:'work@example.invalid',password:'only-synthetic',provider:'exmail',category:'工作邮箱',remember:true}
function fixture(t){
  const db=openStore(':memory:')
  t.after(()=>db.close())
  const secrets=new Map()
  const entry=id=>({
    setPassword(value){secrets.set(id,value)},
    getPassword(){return secrets.get(id)},
    deleteCredential(){secrets.delete(id)}
  })
  const restore=async(owner='browser')=>{
    const session={accounts:new Map(),store:db.sync,vault:vault(db.sync,owner,entry)}
    await session.vault.restore(session)
    return session
  }
  const remote={ids:[1],validity:1n,reads:[],fail:false}
  const client=()=>({
    on(){},connect(){},close(){},
    mailboxOpen(name,opt){assert.ok(opt.readOnly);return {...opt,uidValidity:remote.validity}},
    search(q){assert.equal(q.subject,'周报');return remote.ids},
    fetchAll(ids){return ids.split(',').map(uid=>({uid,envelope:{subject:'平台周报'},size:120}))},
    fetchOne(id){
      remote.reads.push(id)
      if(remote.fail)throw new Error('network')
      return {source:Buffer.from('Subject: Platform weekly\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n平台适配测试中 '+id)}
    }
  })
  const call=(session,action,input)=>operate(session,action,input,'',{},client)
  return {db,call,remote,restore,secrets,client}
}

test('模拟钥匙串隔离、恢复及断开后遗忘授权',async t=>{
  const {call,restore,secrets,db}=fixture(t)
  const s=await restore()
  await call(s,'connect',config)
  assert.equal(secrets.size,1)
  assert.equal((await restore('different')).accounts.size,0)
  const next=await restore()
  const info=await call(next,'status',{})
  assert.equal(info.accounts[0].remember,true)
  assert.ok(!JSON.stringify([info,db.read()]).includes(config.password))
  await call(next,'disconnect',{id:info.accounts[0].id})
  assert.equal(secrets.size,0)
  assert.equal((await restore()).accounts.size,0)
})

test('增量归集补齐第二批，忽略和入库后不重新下载，UID 有效期变化时重读',async t=>{
  const {db,call,restore,remote}=fixture(t)
  const s=await restore()
  const {id}=await call(s,'connect',config)
  remote.ids=Array.from({length:22},(_,i)=>i+1)
  const first=await call(s,'rule',{id,enabled:true,subject:'周报'})
  assert.equal(first.count,20)
  assert.equal(first.pending[0].count,1)
  assert.equal((await call(s,'sync',{id})).count,22)
  const [dismissed,saved]=first.pending
  await call(s,'dismiss',{id,queueId:dismissed.queueId})
  const report={...saved,account:'工作邮箱',id:'one',user:true,items:[]}
  assert.throws(()=>db.write({revision:0,imports:[report,{}]}))
  assert.equal((await call(s,'queue',{id})).count,21)
  db.write({revision:0,imports:[report]})
  assert.equal((await call(s,'sync',{id})).count,20)
  assert.equal(remote.reads.length,22)
  remote.validity++
  remote.ids=[1]
  assert.equal((await call(s,'sync',{id})).count,21)
  assert.equal(remote.reads.length,23)
})

test('读取失败不消耗进度，下次重试；空关键词不允许全量自动归集',async t=>{
  const {call,restore,remote}=fixture(t)
  const s=await restore()
  const {id}=await call(s,'connect',config)
  await assert.rejects(call(s,'rule',{id,subject:' ',enabled:true}))
  remote.fail=true
  const result=await call(s,'sync',{id})
  assert.equal(result.count,0)
  assert.equal(result.rule.warnings.length,1)
  remote.fail=false
  assert.equal((await call(s,'sync',{id})).count,1)
})

test('仅记住登录申请离线权限，刷新令牌轮替只保存一次',async t=>{
  const env={NIUMAIL_GOOGLE_CLIENT_ID:'demo',NIUMAIL_MICROSOFT_CLIENT_ID:'demo'}
  for(const provider of ['google','microsoft']){
    const params=remember=>new URL(beginOAuth({provider,remember},'http://localhost/callback',env).url).searchParams
    const offline=p=>p.get('access_type')==='offline'||p.get('scope').includes('offline_access')
    assert.ok(offline(params(true)))
    assert.ok(!offline(params(false)))
  }
  let calls=0,saves=0
  t.mock.method(globalThis,'fetch',async()=>{calls++;return Response.json({access_token:'mock',refresh_token:'second'})})
  const a={provider:'google',refresh:'first',expires:0}
  const s={vault:{save(){saves++}}}
  await Promise.all([ensureLogin(a,s,env),ensureLogin(a,s,env)])
  assert.equal(calls,1)
  assert.equal(saves,1)
  assert.equal(a.refresh,'second')
})

test('定时归集在到期前不读取，到期后仅拉取新增邮件，暂停后不再运行',async t=>{
  const {call,restore,remote,client}=fixture(t)
  const session=await restore()
  const {id}=await call(session,'connect',config)
  const {rule}=await call(session,'rule',{id,subject:'周报',enabled:true})
  remote.ids.push(2)
  const due=rule.last+15*60000
  await pollAccounts(session,{},client,due-1)
  assert.deepEqual(remote.reads,['1'])
  await Promise.all([pollAccounts(session,{},client,due),pollAccounts(session,{},client,due)])
  assert.deepEqual(remote.reads,['1','2'])
  await call(session,'rule',{id,subject:'周报',enabled:false})
  remote.ids.push(3)
  await pollAccounts(session,{},client,due+15*60000)
  assert.deepEqual(remote.reads,['1','2'])
})
