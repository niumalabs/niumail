import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {openStore} from './store.js'
import {operate,pollAccounts} from './accounts.js'
import {resumeAlerts} from './background.js'

const user='self@example.invalid'
function setup(t,path=':memory:'){
  let db=openStore(path)
  const close=()=>{db?.close();db=null}
  t.after(close)
  const a={user,provider:'exmail',host:'imap.example.invalid',expires:Date.now()+3600000,sendEnabled:true}
  const counts=[],sent=[],rows=[],opened=[]
  const session={store:db.sync,accounts:new Map([['a',a]]),notify:n=>counts.push(n)}
  const create=()=>({
    on(){},connect(){},close(){},list(){return [{path:'Sent',specialUse:'\\Sent'}]},
    mailboxOpen(path,options){opened.push([path,options.readOnly]);return {uidValidity:3,readOnly:true}},
    search(){return rows.map(m=>m.uid)},
    fetchAll(ids){return rows.filter(m=>ids.split(',').includes(String(m.uid)))}
  })
  function add(subject,from=user,seen=false,time=Date.now()+1000){
    rows.push({uid:rows.length+1,flags:new Set(seen?['\\Seen']:[]),internalDate:new Date(time),envelope:{subject,from:[{address:from}]}})
  }
  const run=(op,input={},send=m=>({accepted:[user]}))=>operate(session,op,{...input,id:'a'},'',{},create,()=>({
    close(){},verify(){return true},sendMail(m){sent.push(m);return send(m)}
  }))
  const poll=now=>pollAccounts(session,{},create,now)
  const work=db.sync.work
  const draft=()=>work.read().drafts[0]
  const save=item=>work.change({op:'draft',item:{mailbox:user,title:'title',body:'message',to:user,...item}})
  const send=(d,fn)=>run('send',{...d,pending:[],draftId:d.id,from:user,confirm:true},fn)
  return {close,session,a,counts,sent,rows,opened,run,add,poll,work,draft,save,send}
}

test('收发自检只读，真实投递需明确同意，探针地址固定且核对来源',async t=>{
  const {a,opened,run,sent,add}=setup(t)
  const result=await run('diagnose')
  assert.deepEqual(result.folders.map(f=>f.ok),[true,true])
  assert.deepEqual(opened,[['INBOX',true],['INBOX',true],['Sent',true]])
  assert.equal(sent.length,0)
  const input={confirm:true,mailbox:user,to:'wrong@example.invalid',body:'invalid'}
  for(const patch of [{confirm:false},{mailbox:'wrong'}])await assert.rejects(run('probeSend',{...input,...patch}))
  a.sendEnabled=false
  await assert.rejects(run('probeSend',input))
  a.sendEnabled=true
  const p=await run('probeSend',input)
  assert.equal(p.state,'accepted')
  assert.equal([sent[0].to].flat().join(','),user)
  assert.notEqual(sent[0].text,input.body)
  await assert.rejects(run('probeSend',input),/十分钟/)
  assert.equal(sent.length,1)
  add(p.title,'wrong@example.invalid')
  assert.equal((await run('probeCheck')).state,'accepted')
  add(p.title)
  assert.equal((await run('probeCheck')).state,'received')
})

test('跨页后台提醒只报新未读，遵守静音，恢复时校验身份，不重复提示',async t=>{
  const {session,a,run,add,poll,counts,work}=setup(t)
  work.change({op:'rule',item:{sender:'mute@example.invalid',action:'静音'}})
  a.savedId='owner'
  await run('background',{enabled:true})
  const start=Date.now()
  add('old',user,false,start-60000)
  add('read',user,true)
  add('mute','mute@example.invalid')
  for(let i=0;i<24;i++)add('new '+i)
  await poll(start)
  assert.deepEqual(counts,[24],a.scanError)
  delete a.alerts
  const other={...a,savedId:'other'}
  resumeAlerts(session,other)
  assert.ok(!other.alerts)
  resumeAlerts(session,a)
  assert.equal(a.alerts.owner,'owner')
  await poll(start+60000)
  assert.deepEqual(counts,[24])
  add('late')
  await poll(start+120000)
  assert.deepEqual(counts,[24,1])
  session.vault={forget(){}}
  await run('disconnect')
  resumeAlerts(session,a)
  assert.ok(!a.alerts)
})

test('投递确认丢失后重启仍阻止重发，人工解锁后旧窗口不能覆盖或重复发送',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'niu-dispatch-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const path=join(dir,'test.sqlite')
  const first=setup(t,path)
  first.save({box:'unrelated'})
  await assert.rejects(first.send(first.draft()),/草稿/)
  first.work.change({op:'draft',id:first.draft().id,patch:{remove:true}})
  first.save()
  const d=first.draft()
  await assert.rejects(first.send({...d,title:'changed'}),/草稿/)
  assert.equal(first.sent.length,0)
  await assert.rejects(first.send(d,()=>{throw Error('lost')}),/未确认/)
  first.close()
  const {work,send,sent,draft}=setup(t,path)
  assert.equal(draft().delivery.state,'unknown')
  await assert.rejects(send(d),/草稿/)
  const change=patch=>work.change({op:'draft',id:d.id,item:{...d,expected:d.revision},patch})
  assert.throws(()=>change({release:'wrong'}))
  change({release:draft().delivery.id})
  assert.throws(()=>change({}),/草稿/)
  await assert.rejects(send(d),/草稿/)
  const current=draft()
  assert.ok((await send(current)).settled)
  assert.equal(draft(),undefined)
  await assert.rejects(send(current),/草稿/)
  assert.equal(sent.length,1)
})

test('发送中禁止删除，部分成功仅保留被拒地址，附件缺失禁止投递',async t=>{
  const {work,save,send,sent,draft}=setup(t)
  const cc='cc@example.invalid'
  save({pending:['doc.txt'],cc})
  const d=draft()
  await assert.rejects(send(d),/草稿/)
  assert.equal(sent.length,0)
  let blocked=false
  await send({...d,attachments:[{name:'doc.txt',data:'YWJj'}]},()=>{
    assert.throws(()=>work.change({op:'draft',id:d.id,patch:{remove:true}}),/正在发送/)
    blocked=true
    return {accepted:[user],rejected:[cc]}
  })
  assert.ok(blocked)
  assert.equal(draft().delivery.state,'partial')
  assert.equal(draft().to,'')
  assert.equal(draft().cc,cc)
  assert.deepEqual(draft().pending,['doc.txt'])
})

test('Word 文字复核识别重复文本框，两种显示方式不同或正文漏字均不通过',async()=>{
  const {default:JSZip}=await import('jszip')
  const {wordBodyMatches}=await import('./word-check.js')
  async function word(other='乙'){
    const z=new JSZip()
    z.file('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><w:body><w:t>甲</w:t><mc:AlternateContent><mc:Choice><w:t>乙</w:t></mc:Choice><mc:Fallback><w:t>'+other+'</w:t></mc:Fallback></mc:AlternateContent></w:body></w:document>')
    return z.generateAsync({type:'nodebuffer'})
  }
  assert.equal(await wordBodyMatches(await word(),'甲\n乙'),true)
  assert.equal(await wordBodyMatches(await word(),'甲'),false)
  assert.equal(await wordBodyMatches(await word('丙'),'甲乙'),false)
  assert.equal(await wordBodyMatches(Buffer.from('broken'),'甲乙'),false)
})

test('后台连接故障保留上次进度，恢复后补报一次，断开后不再提醒',async t=>{
  const {session,a,run,add,poll,counts}=setup(t)
  await run('background',{enabled:true})
  const start=Date.now()
  add('new')
  const before=a.alerts
  await pollAccounts(session,{},()=>{throw Error('offline')},start)
  assert.ok(a.scanError)
  assert.equal(a.alerts,before)
  await poll(start+1000)
  assert.equal(counts.length,0)
  await poll(start+60000)
  assert.deepEqual(counts,[1])
  assert.equal(a.scanError,'')
  await poll(start+120000)
  assert.deepEqual(counts,[1])
  await run('disconnect')
  add('later')
  await poll(start+180000)
  assert.deepEqual(counts,[1])
})
