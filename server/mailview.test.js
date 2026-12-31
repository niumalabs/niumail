import test from 'node:test'
import assert from 'node:assert/strict'
import {openStore} from './store.js'
import {operate} from './accounts.js'
import {conversations} from '../conversations.js'
import {cloudList} from './cloud.js'

function fixture(t){
  const db=openStore(':memory:')
  t.after(()=>db.close())
  const a={provider:'exmail',host:'imap.example.invalid',user:'a@example.invalid',expires:Date.now()+600000}
  const session={store:db.sync,accounts:new Map([['a',a],['b',{...a,user:'b@example.invalid'}]])}
  const remote={offline:false,folder:'',validity:1,ids:[1,2],downloads:0}
  const create=()=>({
    async connect(){if(remote.offline)throw new Error('offline')},
    on(){},close(){},
    list(){return [{path:'已发送邮件',specialUse:'\\Sent'}]},
    mailboxOpen(folder,options){
      remote.folder=folder
      assert.equal(options.readOnly,true)
      return {...options,uidValidity:remote.validity}
    },
    search(){return remote.ids},
    fetchAll(ids){
      return ids.split(',').map(id=>({
        uid:id,internalDate:new Date(),flags:new Set(id==='1'?[]:['\\Seen']),
        envelope:{subject:remote.folder+' '+id,messageId:id,inReplyTo:id==='2'?'1':undefined}
      }))
    },
    fetchOne(id){
      remote.downloads++
      return {source:Buffer.from('Subject: demo\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n'+remote.folder+' 正文 '+id)}
    }
  })
  return {remote,call:(action,params={})=>operate(session,action,{id:'a',...params},'',{},create)}
}

test('同主题不合并，回复链可跨层，同名会话跨账号隔离',()=>{
  const rows=[
    {accountId:'a',messageId:'3',replyTo:'2'},
    {accountId:'a',messageId:'1'},
    {accountId:'a',messageId:'2',replyTo:'1'},
    {accountId:'b',messageId:'1'},
    {accountId:'b',thread:'X'},{accountId:'a',thread:'X'},{accountId:'a',thread:'X'},
    {accountId:'a'},{accountId:'a'}
  ].map((r,key)=>({...r,key,title:'周报'}))
  assert.deepEqual(conversations(rows).map(g=>g.items.length),[3,1,1,2,1,1])
})
test('按只读文件夹加载和读取正文，拒绝已失效的 UID',async t=>{
  const {call,remote}=fixture(t)
  const inbox=await call('list')
  assert.deepEqual(inbox.messages.map(m=>m.unread),[false,true])
  const sent=await call('list',{folder:'sent'})
  assert.match(sent.messages[0].title,/已发送邮件/)
  const read=key=>call('read',{key,ids:['2']})
  assert.match((await read(sent.key)).parts[0].body,/已发送邮件/)
  assert.match((await read(inbox.key)).parts[0].body,/INBOX/)
  await assert.rejects(call('list',{folder:'drafts'}),/系统文件夹/)
  remote.validity++
  await assert.rejects(read(inbox.key),/变化/)
})
test('翻页补齐历史，刷新失败不删除缓存，缓存隔离并可清空',async t=>{
  const {call,remote}=fixture(t)
  remote.ids=Array.from({length:27},(_,i)=>i+1)
  await call('cache',{enabled:true})
  const first=await call('list')
  assert.ok(first.more)
  const next=await call('more',{key:first.key})
  assert.equal(new Set(next.messages.map(m=>m.id)).size,27)
  assert.equal(next.more,false)
  await call('read',{key:next.key,ids:['1']})
  remote.offline=true
  const fallback=await call('list')
  assert.equal(fallback.messages.length,27)
  assert.ok(fallback.warning&&fallback.offline)
  assert.match((await call('read',{key:fallback.key,ids:['1']})).parts[0].body,/正文/)
  await assert.rejects(call('read',{key:fallback.key,ids:['2']}),/只有邮件标题/)
  assert.equal(remote.downloads,1)
  await assert.rejects(call('list',{id:'b'}))
  await call('cache',{enabled:false})
  await assert.rejects(call('list',{offline:true}))
  await call('cache',{enabled:true})
  assert.equal((await call('list',{offline:true})).messages.length,0)
})
test('云邮箱按文件夹和服务商会话标识取未读状态',async t=>{
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.includes('format=metadata'))return Response.json({labelIds:['UNREAD'],threadId:'t1',internalDate:Date.now(),payload:{headers:[]}})
    if(url.includes('googleapis')){
      assert.match(url,/labelIds=SENT/)
      return Response.json({messages:[{id:'1'}]})
    }
    assert.match(url,/mailFolders\/sentitems/)
    return Response.json({value:[{id:'1',receivedDateTime:new Date(),isRead:false,conversationId:'t1'}]})
  })
  for(const provider of ['google','microsoft']){
    const {messages}=await cloudList({provider,token:'test'},{since:new Date(),folder:'sent'})
    assert.equal(messages[0].thread,'t1')
    assert.ok(messages[0].unread)
  }
})
test('云端草稿、回收站和回复时使用的原始邮件标识',async t=>{
  const queries=[]
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.includes('format=metadata'))return Response.json({internalDate:Date.now(),payload:{headers:[{name:'Message-ID',value:'<m@sample.invalid>'}]}})
    if(url.includes('googleapis')){
      queries.push(new URL(url).searchParams)
      return Response.json({messages:[{id:'id'}]})
    }
    return Response.json({value:[{id:'id',receivedDateTime:new Date(),internetMessageId:'<m@sample.invalid>'}]})
  })
  for(const provider of ['google','microsoft']){
    for(const folder of ['drafts','trash']){
      const {messages}=await cloudList({provider,token:'fake'},{since:new Date(),folder})
      assert.equal(messages[0].messageId,'<m@sample.invalid>')
    }
  }
  assert.equal(queries[0].get('labelIds'),'DRAFT')
  assert.equal(queries[1].get('includeSpamTrash'),'true')
})

test('速览按来源匹配正文，即使开启缓存也不将自动摘录写入正文缓存',async t=>{
  const {call}=fixture(t)
  await call('cache',{enabled:true})
  const list=await call('list')
  const {parts}=await call('read',{key:list.key,ids:['1','2'],overview:true})
  for(const p of parts)assert.ok(p.body.endsWith(p.messageId))
  assert.equal(parts.length,2)
  const cache=await call('list',{offline:true})
  assert.ok(cache.messages.every(m=>!m.readable))
})
