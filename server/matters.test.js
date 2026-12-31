import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {openStore} from './store.js'
import {mailboxKey} from './sync.js'
import {source} from './work.js'
import {refOf,viewOf,activeEvents} from '../briefing.js'
import {proposals} from '../executive.js'
const a={provider:'custom',host:'a.example.invalid',user:'user@example.invalid'}
const other={...a,host:'b.example.invalid'}
const box=mailboxKey(a)
const mail={id:'old',title:'版本评估',from:'sender@example.invalid',to:a.user,date:'2026-03-01',stamp:12345,thread:'group',messageId:'<1@internal.invalid>'}
const root={...source(a,'inbox','1',mail),body:'研发团队下周将落实以下行动：\n1. 下周初组织专题会议，由研发团队牵头。\n2. 安排测试团队对偶发故障进行复现。'}
const response={...mail,id:'later',stamp:23456,date:'2026-03-02',title:'Re: '+mail.title,messageId:'<2@internal.invalid>',replyTo:mail.messageId}
function setup(t){
  const db=openStore(':memory:')
  t.after(()=>db.close())
  const w=db.sync.work
  const run=item=>w.change({op:'matter',item})
  const create=(m=root)=>run(proposals(m).map(p=>({...p,origin:refOf(m,p),action:'create'}))).matters
  const rows=()=>w.read().matters
  const live=t=>rows().find(v=>v.id===t.id)
  const act=(t,action,changes={})=>run({action,id:t.id,box:t.box,revision:live(t).revision,...changes})
  const inspect=(body,msg=response)=>w.matters.inspect(box,[{...source(a,'inbox','1',msg),body}])
  return {db,w,create,run,rows,live,act,inspect}
}
test('同信拆项和增量同步均独立，整批重复或过期时不写入半份记录',t=>{
  const {w,rows,create,act,run}=setup(t)
  const before=w.delta('')
  const [a,b]=create()
  assert.equal(w.delta(before.cursor).changes.length,2)
  assert.equal(rows().length,2)
  assert.throws(()=>create(),/已经跟进/)
  act(a,'edit',{owner:'负责人甲',review:'2026-03-08'})
  assert.throws(()=>run([{action:'remove',id:b.id,box,revision:1},{action:'edit',id:a.id,box,revision:1,owner:'旧窗口'}]),/刷新/)
  assert.equal(rows().length,2)
  assert.throws(()=>act(a,'edit',{review:'2026-02-30'}),/日期/)
  assert.equal(rows().find(x=>x.id===a.id).owner,'负责人甲')
  assert.equal(rows().find(x=>x.id===b.id).owner,b.owner)
})
test('先收标题再读正文，更新同一来源，不跨站点、不重复计数、不把回信当完成',t=>{
  const {w,create,inspect,rows}=setup(t)
  create()
  w.observe(other,{validity:'1',messages:[response]})
  assert.ok(rows().every(i=>!i.events.length))
  w.observe(a,{validity:'1',messages:[response]})
  assert.ok(rows().every(i=>viewOf(i).missing&&i.events[0]?.type==='header'))
  inspect('专题会已召开，纪要已提交。虚机复现记录稍后补。')
  const saved=rows()
  assert.ok(saved.every(i=>i.events.length===1))
  assert.equal(viewOf(saved.find(i=>i.kind==='meeting')).state,'review')
  assert.ok(viewOf(saved.find(i=>i.kind==='repro')).missing)
  w.observe(a,{validity:'1',messages:[response]})
  inspect('专题会已召开，纪要已提交。虚机复现记录稍后补。')
  assert.deepEqual(rows(),saved)
})
test('角色切换保留业务状态，补录线下依据、记录两次意见并撤回最新决定',t=>{
  const {create,live,act}=setup(t)
  const [i]=create()
  act(i,'edit',{role:'info'})
  assert.equal(viewOf(live(i)).state,'promised')
  act(i,'note',{who:'技术团队',when:'2026-03-08',note:'会议已给出复现步骤'})
  assert.equal(viewOf(live(i)).state,'review')
  act(i,'verify',{note:'线下测试复核通过'})
  assert.ok(viewOf(live(i)).closed)
  act(i,'reopen')
  assert.ok(viewOf(live(i)).missing)
  act(i,'decide',{note:'先做试点',who:'负责人',basis:'内部纪要',expected:'试点报告'})
  act(i,'decide',{note:'改为分期',who:'负责人',basis:'内部纪要',expected:'分期计划'})
  assert.equal(viewOf(live(i)).decisionLog.note,'改为分期')
  act(i,'undo',{target:live(i).events.at(-1).id})
  assert.equal(viewOf(live(i)).decisionLog.note,'先做试点')
  assert.equal(live(i).expected,'试点报告')
})
test('跨来源手动关联受限，合并展示与拆分保留独立依据',t=>{
  const {create,live,act,run}=setup(t)
  const [i,j]=create()
  assert.throws(()=>act(i,'link',{source:{...j.origin,box:mailboxKey(other)},type:'answer'}),/同一来源/)
  act(i,'split',{topic:'调试工作'})
  assert.notEqual(live(i).group,j.group)
  act(i,'join',{with:j.id})
  assert.equal(live(i).group,j.group)
  act(i,'link',{source:j.origin,type:'answer'})
  const id=live(i).events.at(-1).id
  assert.equal(viewOf(live(i)).proof.id,id)
  act(i,'unlink',{target:id})
  assert.ok(viewOf(live(i)).missing)
  act(i,'undo',{target:live(i).events.at(-1).id})
  assert.equal(viewOf(live(i)).proof.id,id)
  assert.throws(()=>run({action:'create',expected:'结果',origin:{...j.origin,session:true}}),/同一来源/)
  assert.throws(()=>act(i,'sent'),/无效/)
})
test('新证据撤回原意见，触发复查，否决误关联后恢复正确状态',t=>{
  const {create,act,inspect,live}=setup(t)
  const [item]=create({...root,body:'请项目组确认首期是否必须包含双活。'})
  act(item,'decide',{who:'负责人',note:'先分期',basis:'内部会议'})
  act(item,'verify',{note:'已核对同意分期记录'})
  inspect('客户撤回此前同意分期的意见。')
  assert.equal(viewOf(live(item)).reviewConflict,true)
  assert.equal(viewOf(live(item)).closed,false)
  assert.throws(()=>act(item,'verify',{note:'重复核对'}),/重新确认/)
  const id=live(item).events.at(-1).id
  act(item,'unlink',{target:id})
  assert.equal(viewOf(live(item)).closed,true)
  inspect('客户撤回此前同意分期的意见。')
  assert.ok(!activeEvents(live(item)).some(e=>e.id===id))
})
test('撤下唯一核验来源时恢复复查，保留此前人工结论',t=>{
  const {create,act,inspect,live}=setup(t)
  const [item]=create({...root,body:'请项目组确认首期是否必须包含双活。'})
  inspect('客户确认首期必须包含双活。')
  const id=live(item).events.at(-1).id
  act(item,'verify',{note:'已核对上述来源'})
  assert.equal(viewOf(live(item)).closed,true)
  act(item,'unlink',{target:id})
  assert.ok(!viewOf(live(item)).closed)
  assert.ok(viewOf(live(item)).reviewConflict)
  assert.equal(live(item).events[1].note,'已核对上述来源')
})
function draft(w,t,body='我会在周五前提供调试结果。'){
  const input={key:randomUUID(),mailbox:a.user,box,title:'内部跟进',body,to:'sender@example.invalid',matterIds:[t.id],purpose:'follow'}
  return w.change({op:'draft',item:input}).drafts[0]
}
const dispatch=(w,d)=>w.dispatch.start({...d,draftId:d.id,from:a.user},box)
test('草稿、发送不明、部分接受和全部接受独立，只有开启后确认发出才记入本人承诺',t=>{
  const {create,w,rows,live}=setup(t)
  const [item]=create()
  const status=()=>viewOf(live(item),w.read().drafts)
  const d=draft(w,item)
  assert.equal(status().contact,'草稿已保存')
  assert.equal(rows().length,2)
  dispatch(w,d)()
  assert.equal(status().contact,'发送待核')
  const held=w.read().drafts[0]
  w.change({op:'draft',id:held.id,patch:{release:held.delivery.id}})
  dispatch(w,w.read().drafts[0])({accepted:['one@example.invalid'],rejected:['other@example.invalid']})
  assert.match(status().contact,/部分/)
  assert.equal(rows().length,2)
  w.change({op:'desk',item:{box,mailbox:a.user,sent:true}})
  const q=draft(w,item)
  dispatch(w,q)({accepted:[q.to],messageId:'<sent@test.invalid>'})
  assert.equal(rows().length,3)
  assert.equal(rows()[0].role,'mine')
  assert.ok(!status().closed)
  assert.ok(live(item).events.some(e=>e.action==='sent'))
  assert.throws(()=>w.change({op:'draft',item:{...q,key:randomUUID(),box:mailboxKey(other)}}),/原邮箱/)
})
test('加密备份往返保留原句、事项和历史，不恢复读取权限',async t=>{
  const local=setup(t),copy=setup(t)
  const [i]=local.create()
  local.act(i,'edit',{role:'info'})
  local.inspect('虚机复现记录已提供。')
  local.act(i,'decide',{who:'负责人',note:'改用新排期',basis:'纪要',review:'2026-03-08'})
  local.w.change({op:'desk',item:{box,mailbox:a.user,sent:true}})
  const password='example-secret-for-unit-test'
  const {data}=await local.db.sync.library.execute({op:'backup',password})
  await copy.db.sync.library.execute({op:'preview',data,password})
  assert.deepEqual(copy.rows(),[])
  await copy.db.sync.library.execute({op:'restore',data,password})
  assert.equal(copy.rows().length,2)
  assert.deepEqual(copy.w.read().desk,[])
  assert.equal(copy.live(i).origin.quote,i.origin.quote)
  assert.equal(copy.live(i).review,'2026-03-08')
  assert.equal(viewOf(copy.live(i)).decisionLog.note,'改用新排期')
})

test('模拟 IMAP 的生产接口从只读头部到新信正文，多层引用沿已核对的同账号回复链追踪',async t=>{
  const {operate}=await import('./accounts.js')
  const {db,create,w,live}=setup(t)
  const user={...a,expires:Date.now()+60000}
  const session={store:db.sync,accounts:new Map([['a',user]])}
  let deep=false,reads=0
  const factory=()=>({
    connect(){},on(){},close(){},
    mailboxOpen(folder,options){assert.equal(options.readOnly,true);return {...options,uidValidity:12}},
    search(){return deep?[2,3]:[2]},
    fetchAll(ids){return ids.split(',').map(id=>({
      uid:Number(id),internalDate:new Date('2026-03-0'+id+'T10:00:00'),flags:new Set(),
      envelope:{subject:'Re: 版本评估',messageId:'<'+id+'@internal.invalid>',inReplyTo:'<'+(Number(id)-1)+'@internal.invalid>',
        from:[{address:mail.from}],to:[{address:mail.to}]}
    }))},
    fetchOne(id){
      reads++
      const body=String(id)==='2'?'收到，我们会尽快核对。':'专题会纪要已提交。复现记录待补。\r\n> 故障已复现并验证通过。'
      return {source:Buffer.from('Subject: response\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n'+body)}
    }
  })
  const items=create()
  const action=(op,v)=>operate(session,op,{id:'a',...v},'',{},factory)
  const list=await action('list',{})
  assert.equal(reads,0)
  assert.ok(items.every(i=>live(i).events[0].type==='header'))
  await action('read',{key:list.key,ids:['2'],overview:true})
  assert.ok(items.every(i=>live(i).events[0].type==='receipt'))
  deep=true
  const next=await action('list',{})
  await action('read',{key:next.key,ids:['3'],overview:true})
  assert.equal(reads,2)
  assert.equal(viewOf(live(items.find(i=>i.kind==='meeting'))).state,'review')
  assert.equal(viewOf(live(items.find(i=>i.kind==='repro'))).missing,true)
  assert.ok(w.read().matters.every(i=>i.events.length===2&&i.events.every(e=>e.source.box===box)))
})
test('相似版本与其他编号仅作候选，手工确认或否决留下历史',t=>{
  const {create,inspect,act,live}=setup(t)
  const [item]=create({...root,title:'v2.1.0 网络排期',body:'请研发团队确认网络兼容性与优化排期。'})
  inspect('网络兼容性技术可行，优化排期已提交。',{...response,title:'Re: v2.2.0 网络排期'})
  assert.equal(viewOf(live(item)).pending.length,1)
  const id=live(item).events[0].id
  act(item,'accept',{target:id,type:'answer'})
  assert.equal(viewOf(live(item)).state,'review')
  act(item,'unlink',{target:id})
  assert.ok(viewOf(live(item)).missing)
  assert.equal(live(item).events.length,3)
})
test('同一事项改为仅知悉，收到新请示仍提示，保留原承诺',t=>{
  const {create,inspect,live,act}=setup(t)
  const [item]=create({...root,body:'请项目组确认首期是否包含双活。'})
  act(item,'edit',{role:'info'})
  inspect('客户要求首期必须包含双活，请您明天前决定沟通方向。')
  const next=viewOf(live(item))
  assert.equal(next.role,'decision')
  assert.equal(next.decision,'2026-03-03')
  assert.equal(next.closed,false)
})

test('倒序读取和重复反馈不改动当前结论，相同主题下各次回复仍可追溯',t=>{
  const {w,create,inspect,live,act}=setup(t)
  const [i]=create({...root,body:'请研发团队确认网络兼容性与优化排期。'})
  const newer={...response,id:'newer',stamp:56789,messageId:'<3@internal.invalid>'}
  const body='网络兼容性技术可行，优化排期已提交。'
  inspect(body,newer)
  const first=viewOf(live(i))
  assert.equal(first.state,'review')
  inspect('网络兼容性正在排查中。')
  const backfill=viewOf(live(i))
  assert.equal(backfill.state,'review')
  assert.equal(backfill.last.source.messageId,newer.messageId)
  assert.equal(backfill.reminderKey,first.reminderKey)
  assert.equal(backfill.historical.size,1)
  inspect('网络兼容性正在排查中。',{...newer,id:'p',stamp:67000,messageId:'<4@internal.invalid>'})
  assert.equal(viewOf(live(i)).state,'review')
  const copy={...newer,id:'copy',stamp:77000,messageId:'<5@internal.invalid>'}
  w.observe(a,{messages:[copy],validity:'1'})
  inspect(body,copy)
  const current=viewOf(live(i))
  assert.equal(current.links.length,4)
  assert.equal(current.last.source.messageId,copy.messageId)
  act(i,'decide',{who:'我',note:'先核对测试',basis:'内部纪要',expected:'客户验证'})
  inspect(body,{...copy,id:'c',stamp:79000,messageId:'<6@internal.invalid>'})
  assert.equal(viewOf(live(i)).state,'waiting')
  assert.equal(viewOf(live(i)).last,undefined)
})
test('候选仅记进展不会升级成请示，撤销唯一证据的人工采纳必须回到复查',t=>{
  const {create,inspect,live,act}=setup(t)
  const [i]=create({...root,title:'#300 网络排期',body:'请研发团队确认网络兼容性与优化排期。'})
  inspect('网络兼容性技术可行，优化排期已提交，请您决定是否同意。',{...response,title:'Re: #301 网络排期'})
  const id=live(i).events[0].id
  act(i,'accept',{target:id,type:'progress'})
  assert.equal(viewOf(live(i)).role,'wait')
  act(i,'undo',{target:live(i).events.at(-1).id})
  act(i,'accept',{target:id,type:'answer'})
  const accept=live(i).events.at(-1)
  act(i,'verify',{note:'已确认书面记录'})
  assert.ok(viewOf(live(i)).closed)
  act(i,'undo',{target:accept.id})
  const after=viewOf(live(i))
  assert.equal(after.closed,false)
  assert.equal(after.reviewConflict,true)
  assert.equal(after.pending.length,1)
})
