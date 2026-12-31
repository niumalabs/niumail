import test from 'node:test'
import assert from 'node:assert/strict'
import {operate} from './accounts.js'
import {beginOAuth,finishOAuth,cloudList,cloudRead} from './cloud.js'
import {linesOf} from '../timeline.js'

const redirect='http://127.0.0.1:5173/api/mail/callback'
const env={NIUMAIL_GOOGLE_CLIENT_ID:'test-id',NIUMAIL_MICROSOFT_CLIENT_ID:'test-id'}
const session=()=>({accounts:new Map()})
const data={provider:'exmail',user:'office@example.invalid',password:'demo-only'}
const raw=Buffer.from('Subject: Weekly\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n适配测试中')
test('连接测试不读取正文，选择后才下载，账号隔离、断开和过期',async()=>{
  const s=session()
  let reads=0
  const create=config=>({
    on(){},async connect(){assert.ok(config.secure);assert.equal(config.host,'imap.exmail.qq.com')},
    async mailboxOpen(name,options){assert.ok(options.readOnly);return {readOnly:true,uidValidity:11n}},
    async search(query){assert.equal(query.subject,'周报');return [4]},
    async fetchAll(){return [{uid:4,size:raw.length,envelope:{subject:'产品周报'}}]},
    async fetchOne(uid){reads++;assert.equal(uid,'4');return {source:raw}},
    close(){}
  })
  const call=(action,input={})=>operate(s,action,input,redirect,env,create)
  const {id}=await call('connect',data)
  const second=await call('connect',{...data,user:'other@example.invalid'})
  const accounts=(await call('status')).accounts
  assert.equal(accounts.length,2)
  assert.ok(accounts.every(a=>!Object.hasOwn(a,'category')))
  assert.ok(!JSON.stringify(accounts).includes(data.password))
  const result=await call('list',{id,subject:'周报'})
  assert.equal(reads,0)
  const payload={id,key:result.key,ids:['4']}
  await assert.rejects(call('read',{...payload,id:second.id}))
  const {parts}=await call('read',payload)
  assert.equal(reads,1)
  assert.equal(parts[0].mailbox,data.user)
  assert.equal(linesOf(accounts.map(a=>({mailbox:a.user,date:'2026-01-01',product:'测试产品',account:'工作邮箱',user:true,items:[]})),[]).length,2)
  await call('disconnect',{id})
  await assert.rejects(call('read',payload))
  s.accounts.get(second.id).expires=0
  assert.equal((await call('status')).accounts.length,0)
})
test('服务器未确认只读时停止连接',async()=>{
  await assert.rejects(operate(session(),'connect',data,redirect,env,()=>({
    on(){},async connect(){},async mailboxOpen(){return {readOnly:false}},close(){}
  })),/只读/)
})
test('模拟 Microsoft 和 Google 授权、收件箱与 EML 读取',async t=>{
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    if(url.includes('/token'))return Response.json({access_token:'mock',expires_in:3600})
    assert.equal(options.headers.Authorization,'Bearer mock')
    if(url.includes('profile')||url.includes('?$select=mail'))return Response.json({emailAddress:data.user})
    if(url.includes('/inbox/messages?'))return Response.json({value:[{id:'m',subject:'Weekly',receivedDateTime:new Date()}]})
    if(url.includes('/$value'))return new Response(raw)
    if(url.includes('format=raw'))return Response.json({raw:raw.toString('base64url')})
    if(url.includes('format=metadata'))return Response.json({internalDate:Date.now(),payload:{headers:[{name:'Subject',value:'Weekly'}]}})
    return Response.json({messages:[{id:'g'}]})
  })
  for(const provider of ['microsoft','google']){
    const flow=beginOAuth({provider},redirect,env)
    assert.ok(flow.url.includes('code_challenge_method=S256'))
    const account=await finishOAuth(flow,new URLSearchParams({code:'test',state:flow.state}),env)
    assert.equal(Object.hasOwn(account,'category'),false)
    const {messages}=await cloudList(account,{since:new Date()})
    assert.equal(messages[0].title,'Weekly')
    const {parts}=await cloudRead(account,messages)
    assert.equal(parts[0].body,'适配测试中')
  }
})

import {openStore} from './store.js'
import {productKey,reportKey} from '../timeline.js'
test('旧分类不拆分同一地址的产品线，旧订阅和客户跟踪继续有效',t=>{
  const db=openStore(':memory:')
  t.after(()=>db.close())
  const first={id:'r1',date:'2026-01-01',product:'网关',mailbox:'one@example.invalid',account:'工作邮箱',user:true,body:'适配',items:[]}
  const second={...first,id:'r2',account:'个人邮箱',date:'2026-01-02'}
  const other={...first,id:'r3',mailbox:'two@example.invalid'}
  const legacy=m=>JSON.stringify([m.account,m.user,m.product,m.mailbox])
  db.write({revision:0,imports:[first,second,other],subscriptions:[legacy(first),legacy(second)]})
  db.sync.work.change({op:'watch',item:{name:'关注',terms:'适配',line:legacy(second)}})
  const {imports,subscriptions}=db.read()
  assert.equal(imports.length,3)
  assert.deepEqual(subscriptions,[productKey(first)])
  assert.equal(db.sync.work.read().watches[0].line,productKey(first))
  assert.deepEqual(linesOf(imports,subscriptions).map(l=>[l.follow,l.count]),[[true,2],[false,1]])
  assert.equal(reportKey({...first,account:'海外邮箱'}),reportKey(first))
  assert.notEqual(reportKey(other),reportKey(first))
  assert.notEqual(reportKey({...first,mailbox:''}),reportKey(first))
})

import {serviceFor,defaultBox} from '../providers.js'
test('仅根据已知域名推荐服务商，不推测企业域名或邮箱用途',()=>{
  assert.equal(serviceFor('a@QQ.com'),'qq')
  assert.equal(serviceFor('a@126.com'),'netease126')
  assert.equal(serviceFor('a@gmail.com'),'gmailImap')
  assert.equal(serviceFor('a@gmail.com',true),'google')
  assert.equal(serviceFor('a@OUTLOOK.COM'),'microsoft')
  assert.equal(serviceFor('a@company.example'),'')
  assert.equal(serviceFor('a@qq.com.other'),'')
  assert.equal(defaultBox([]),'add')
  assert.equal(defaultBox([{id:'one'}]),'one')
  assert.equal(defaultBox([{id:'one'},{id:'two'}]),'all')
})

test('同一服务商可登录多个地址，重新登录只替换对应的连接',async()=>{
  const s=session()
  const client=()=>({on(){},connect(){},close(){},mailboxOpen(){return {readOnly:true}}})
  const login=input=>operate(s,'connect',input,redirect,env,client)
  const first=await login(data)
  const second=await login({...data,user:'second@example.invalid'})
  const replacement=await login({...data,category:'旧字段'})
  assert.equal(s.accounts.size,2)
  assert.ok(!s.accounts.has(first.id))
  assert.ok(s.accounts.has(second.id))
  assert.equal(s.accounts.get(replacement.id).user,data.user)
  assert.equal(s.accounts.get(replacement.id).category,undefined)
})
