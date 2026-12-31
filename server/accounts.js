import {configureAlerts,resumeAlerts,collectAlerts,finishAlerts} from './background.js'
import {checkFolders,probeInbox} from './acceptance.js'
import {stopLive,waitForInbox} from './live.js'
import {deliver,verifySmtp} from './send.js'
import {mailboxView} from './mailview.js'
import {vault,ensureLogin} from './vault.js'
import {digest,mailboxKey,interval,collect,pendingReports,updateRule} from './sync.js'
import {randomUUID} from 'node:crypto'
import {imapAccount,problem,withInbox,imapList} from './reader.js'
import {smtpEndpoint} from '../providers.js'
import {beginOAuth,finishOAuth,cloudList,checkCloudInbox} from './cloud.js'

export function addAccount(session,account){
  const id=randomUUID()
  for(const [key,existing] of session.accounts){
    if(mailboxKey(existing)===mailboxKey(account)){stopLive(existing);session.accounts.delete(key)}
  }
  session.accounts.set(id,{...account,expires:account.expires||Date.now()+3600000})
  return id
}
function replacement(session,account,id){
  if(!id)return
  const current=session.accounts.get(id)
  if(!current||current.disconnected||mailboxKey(current)!==mailboxKey(account))
    throw problem('重连的服务商、服务器或邮箱地址已变化，原连接已保留。请核对账号。',409)
}

async function attach(session,account,remember,reconnectId){
  replacement(session,account,reconnectId)
  const old=[...session.accounts.values()].find(a=>mailboxKey(a)===mailboxKey(account))
  if(old?.savedId&&!remember&&!reconnectId)throw problem('该邮箱已记住登录，请到账号管理中重新登录。')
  if(old?.sending||old?.managing||old?.updating)throw problem('邮箱正在操作中，请稍后重试。')
  if(old)old.updating=true
  try{
    if(old?.renewing)await old.renewing.catch(()=>{})
    if(remember){
      account.savedId=old?.savedId
      await session.vault.save(account)
    }else if(old?.savedId)await session.vault.forget(old)
    if(old)old.disconnected=true
    resumeAlerts(session,account)
    return addAccount(session,account)
  }finally{if(old)delete old.updating}
}

// Never expose raw server errors or credentials through status and diagnostics.
async function checkConnection(a,session,env,create,smtpFactory){
  const cloud=!!(a.token||a.refresh)
  try{
    if(cloud){
      await ensureLogin(a,session,env)
      await checkCloudInbox(a)
    }else{
      await withInbox(a,()=>true,create)
      if(a.sendEnabled)await verifySmtp(a,smtpFactory)
    }
    a.connection={ok:true,time:Date.now(),message:cloud?'收件箱授权有效':a.sendEnabled?'IMAP 和 SMTP 验证通过':'IMAP 收信验证通过'}
    return a.connection
  }catch(e){
    const error=e.public?e:problem('连接失败，请核对网络或重新登录。',502)
    a.connection={ok:false,time:Date.now(),message:error.message}
    throw error
  }
}

async function synchronize(session,a,env,create){
  if(!a.syncing)a.syncing=(async()=>{
    await ensureLogin(a,session,env)
    await collect(session.store,a,create)
  })().finally(()=>{delete a.syncing})
  return a.syncing
}

export async function operate(session,action,input,redirect,env,create,smtpFactory){
  const {accounts}=session
  for(const [key,a] of accounts)if(!a.savedId&&a.expires<Date.now()){stopLive(a);accounts.delete(key)}
  if(action==='resume')return {ok:true}
  if(action==='status'){
    const error=session.error
    session.error=''
    return {error,redirect,desktopAlerts:!!session.notify,google:!!env.NIUMAIL_GOOGLE_CLIENT_ID,microsoft:!!env.NIUMAIL_MICROSOFT_CLIENT_ID,
      accounts:Array.from(accounts,([id,a])=>{
        const {user,provider,expires,savedId,scanError,sendEnabled,manageEnabled}=a
        const box=mailboxKey(a)
        const {alias,color,rank,cursor}=session.store?.library?.prefs(box)||{}
        const imap=a.host?{host:a.host,port:a.port||993}:null
        const smtp=imap&&sendEnabled?smtpEndpoint(a):null
        return {id,box,user,provider,background:!!a.alerts,probe:a.probe,diagnostics:a.diagnostics,renewed:a.renewed,restored:a.restored,scanError,expires,imap,smtp,connection:a.connection,inboxStatus:a.inboxStatus,manageEnabled:manageEnabled===true,sendEnabled:!!sendEnabled,remember:!!savedId,
          alias,color,rank,checked:a.checked||cursor,cache:!!session.store?.cache?.enabled(box)}
      }).sort((a,b)=>(a.rank??100)-(b.rank??100))}
  }
  if(action==='authorize'){
    if(input.reconnectId&&accounts.get(input.reconnectId)?.provider!==input.provider)throw problem('原连接已变化，请刷新。',409)
    session.pending={...beginOAuth(input,redirect,env),reconnectId:input.reconnectId}
    return {url:session.pending.url}
  }
  if(action==='connect'||(action==='test'&&!Object.hasOwn(input,'id'))){
    const config=imapAccount(input)
    replacement(session,config,input.reconnectId)
    const check=await checkConnection(config,session,env,create,smtpFactory)
    if(action==='test')return check
    return {id:await attach(session,config,input.remember===true,input.reconnectId)}
  }
  const a=accounts.get(input.id)
  if(!a)throw problem('连接已过期，请重新添加邮箱。')
  if(a.updating)throw problem('账号正在更新，请稍后重试。',409)
  if(action==='test')return checkConnection(a,session,env,create,smtpFactory)
  if(action==='diagnose'){
    delete a.diagnostics
    const checked=Date.now()
    await checkConnection(a,session,env,create,smtpFactory)
    const folders=await checkFolders(a,create)
    a.diagnostics={checked,folders}
    return a.diagnostics
  }
  if(action==='probeSend'||action==='probeCheck')return probeInbox(session,a,action,input,env,create,smtpFactory)
  if(action==='background'){
    if(a.scanning)await a.scanning
    if(a.disconnected||a.updating)throw problem('账号连接已变化，请刷新')
    configureAlerts(session,a,input.enabled)
    return {enabled:!!a.alerts}
  }
  if(action==='preferences'){
    const alias=String(input.alias||'').trim().slice(0,50)
    const color=/^#[a-f0-9]{6}$/i.test(input.color)?input.color:'#2059ce'
    const rank=Math.min(100,Math.max(0,Number(input.rank)||0))
    session.store.library.save(mailboxKey(a),{alias,color,rank})
    return {ok:true}
  }
  if(action==='send'){
    if(a.sending)throw problem('正在发送，请勿重复提交')
    a.sending=true
    let settle,result
    try{
      await ensureLogin(a,session,env)
      result=await deliver(a,input,{factory:smtpFactory,beforeSend:()=>{settle=session.store.work.dispatch.start(input,mailboxKey(a))}})
      return {...result,settled:true}
    }catch(e){
      if(e.public)throw e
      throw problem('未确认发送结果，请先检查原邮箱，避免重复发送。',502)
    }finally{a.sending=false;settle?.(result)}
  }
  if(action==='disconnect'){
    if(a.sending||a.managing)throw problem('请等待邮箱操作结束')
    const owner=a.savedId
    a.updating=true
    try{
      await Promise.allSettled([a.scanning,a.syncing,a.renewing])
      if(a.savedId)await session.vault.forget(a)
    }finally{delete a.updating}
    stopLive(a)
    if(a.alerts){
      if(owner&&session.store.library.prefs(mailboxKey(a)).alerts?.owner===owner)
        session.store.library.save(mailboxKey(a),{alerts:null})
      delete a.alerts
    }
    a.disconnected=true
    if(session.store){
      const key=mailboxKey(a)
      const rule=session.store.rule(key)
      session.store.set(key,{...rule,enabled:false,version:randomUUID()})
    }
    session.store?.cache?.toggle(mailboxKey(a),false)
    accounts.delete(input.id)
    return {ok:true}
  }
  if(['queue','rule','sync','dismiss'].includes(action)){
    const key=mailboxKey(a)
    const store=session.store
    if(action==='rule'){
      if(a.syncing)await a.syncing
      updateRule(store,key,input)
    }
    if(action==='dismiss')store.dismiss(key,input.queueId)
    if(action==='sync'||(action==='rule'&&input.enabled))await synchronize(session,a,env,create)
    return {rule:store.rule(key),count:store.count(key),pending:pendingReports(store,key)}
  }
  const opening=action==='list'&&!input.offline&&(input.folder||'inbox')==='inbox'
  try{
    const result=await mailboxView(session,a,action,input,env,create)
    if(opening)recordInbox(a,result.offline?result.warning||'离线缓存模式':'')
    return result
  }catch(e){
    if(opening)recordInbox(a,e.public?e.message:'收件箱读取失败，请测试连接。')
    throw e
  }
}

function recordInbox(a,error){
  a.inboxStatus={time:Date.now(),ok:!error,message:error||'收信正常'}
}

async function scanInbox(session,a,env,create,now){
  await ensureLogin(a,session,env)
  const box=mailboxKey(a)
  const cache=session.store.cache
  const cached=cache?.enabled(box)
  const cursor=cached?session.store.library?.prefs(box).cursor:a.cursor
  const sinceDay=cursor?new Date(cursor-300000):cached?new Date(now-31*86400000):session.store.work.start(a,now)
  const start=a.alerts?new Date(Math.min(+sinceDay,a.alerts.since)):sinceDay
  const scan=a.scanState??={seen:new Set(),started:now,since:start,alerts:a.alerts}
  const {seen,since}=scan
  for(let page=0;page<10;page++){
    const query={folder:'inbox',since,seen:(_,id)=>seen.has(id)}
    const result=a.token?await cloudList(a,query):await imapList(a,query,create)
    if(a.disconnected)return
    if(scan.alerts)collectAlerts(a,scan,result,session.store.work.rules())
    if(cached)cache.save(box,'inbox',result)
    session.store.work.observe(a,result)
    for(const m of result.messages)seen.add(m.id)
    if(!result.more||!result.messages.length){
      if(cached&&cache.enabled(box))session.store.library?.save(box,{cursor:scan.started,user:a.user})
      finishAlerts(session,a,scan)
      a.cursor=scan.started
      delete a.scanState
      break
    }
  }
  a.checked=now
}

export function pollAccounts(session,env,create,now=Date.now()){
  const tasks=[]
  for(const [id,a] of session.accounts){
    if(!a.savedId&&a.expires<=now){stopLive(a);session.accounts.delete(id);continue}
    if(a.updating)continue
    const box=mailboxKey(a)
    const rule=session.store.rule(box)
    if((!a.nextScan||now>=a.nextScan)&&(a.alerts||session.store.cache?.enabled(box)||session.store.work?.needed(a))&&!a.scanning&&(!a.checked||now-a.checked>=(a.alerts?55000:300000))){
      a.scanning=scanInbox(session,a,env,create,now).then(()=>{a.nextScan=0;a.scanFailures=0;a.scanError=a.scanState?'邮件量较大，下一轮继续追踪':''}).catch(()=>{
        a.scanFailures=Math.min(5,(a.scanFailures||0)+1)
        const minutes=2**(a.scanFailures-1)
        a.nextScan=now+minutes*60000
        a.scanError='自动追踪失败，请检查邮箱连接，约 '+minutes+' 分钟后重试'
      }).finally(()=>{delete a.scanning})
      tasks.push(a.scanning)
    }
    if(!rule.enabled||a.syncing||now-rule.last<interval)continue
    tasks.push(synchronize(session,a,env,create).catch(()=>{
      if(!a.disconnected&&session.store.rule(box).version===rule.version)
        session.store.set(box,{...rule,last:now,added:0,warnings:['无法自动续期，请检查授权。']})
    }))
  }
  return Promise.all(tasks)
}

export function mailService(env,getStore,authorized,notify){
  const sessions=new Map()
  const timer=setInterval(()=>{
    for(const [id,s] of sessions){
      pollAccounts(s,env).catch(()=>{})
      if(s.pending?.expires<=Date.now())delete s.pending
      if(!s.pending&&!s.accounts.size&&s.last<Date.now()-600000)sessions.delete(id)
    }
  },60000)
  timer.unref()
  return {
    wake(){for(const s of sessions.values()){for(const a of s.accounts.values()){stopLive(a);delete a.checked;delete a.nextScan}pollAccounts(s,env).catch(()=>{})}},
    close(){clearInterval(timer);for(const s of sessions.values())for(const a of s.accounts.values()){a.disconnected=true;stopLive(a)}sessions.clear()},
    async handle(req,res,url,readBody,send){
      const action=url.pathname.split('/').at(-1)
      const host=req.headers.host
      const name='niumail_'+host.split(':')[1]
      const cookie=req.headers.cookie?.split(/; */).find(v=>v.startsWith(name+'='))?.slice(name.length+1)
      let session=sessions.get(cookie)
      if(action==='callback'){
        if(authorized){
          const state=url.searchParams.get('state')
          session=[...sessions.values()].find(s=>s.pending&&s.pending.state===state&&s.pending.expires>Date.now())
          if(!session)return send({},400)
        }
        const pending=session?.pending
        if(session&&pending&&pending.state===url.searchParams.get('state')){
          delete session.pending
          try{
            const account=await finishOAuth(pending,url.searchParams,env)
            replacement(session,account,pending.reconnectId)
            await checkConnection(account,session,env)
            await attach(session,account,pending.remember,pending.reconnectId)
          }catch(e){session.error=e.public?e.message:'授权取消或失败。请核对 OAuth 应用和组织许可后重试。'}
        }else if(session)session.error='授权请求已过期，请重新连接。'
        if(authorized){
          authorized()
          res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'})
          res.end('请返回 NiuMail 查看授权结果，可以关闭此窗口。')
          return
        }
        res.writeHead(303,{Location:'/#mail','Cache-Control':'no-store','Referrer-Policy':'no-referrer'})
        res.end()
        return
      }
      if(req.method!=='POST')return send({},405)
      const store=getStore()
      let id=cookie
      if(!session){
        if(!cookie||!store.profiles(digest(cookie)).length)id=randomUUID()
        session={accounts:new Map(),store,notify,vault:vault(store,digest(id))}
        sessions.set(id,session)
        session.restoring=session.vault.restore(session).then(()=>{for(const a of session.accounts.values())resumeAlerts(session,a)})
      }
      await session.restoring
      session.last=Date.now()
      const input=JSON.parse((await readBody(req,action==='send'?12*1024*1024:8192)).toString())
      if(action==='watch'){
        if(!Array.isArray(input.ids)||input.ids.length>100)return send({},422)
        const controller=new AbortController()
        res.once('close',()=>controller.abort())
        const result=await waitForInbox(session,input.ids,input.cursors||{},env,undefined,controller.signal)
        if(!res.destroyed)return send(result)
        return
      }
      const redirect='http://'+host+'/api/mail/callback'
      const result=await operate(session,action,input,redirect,env)
      const remember=session.pending?.remember||store.profiles(digest(id)).length
      res.setHeader('Set-Cookie',name+'='+id+'; Path=/api/mail; HttpOnly; SameSite=Lax'+(remember?'; Max-Age=2592000':''))
      return send(result)
    }
  }
}
