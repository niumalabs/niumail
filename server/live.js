import {withInbox} from './reader.js'
import {ensureLogin} from './vault.js'
import {cloudChanges} from './cloud.js'

// One short lease per account, shared by all open inboxes. No server-side
// subscriptions survive sign-out, loss of the UI, or service shutdown.
export function stopLive(a){
  const live=a.live
  if(!live)return
  delete a.live
  clearTimeout(live.timer)
  clearTimeout(live.lease)
  live.client?.close()
  for(const wake of live.listeners)wake()
}
function monitor(a,session,env,create){
  const live=a.live??={revision:0,listeners:new Set(),started:false,mode:'连接中'}
  clearTimeout(live.lease)
  live.lease=setTimeout(()=>stopLive(a),50000).unref()
  if(live.started)return live
  live.started=true
  const active=()=>a.live===live&&!a.disconnected&&(a.savedId||a.expires>Date.now())
  const changed=()=>{
    if(!active())return
    live.revision++
    for(const wake of live.listeners)wake()
  }
  const retry=(fn,time)=>{
    if(active())live.timer=setTimeout(fn,time).unref()
  }
  async function watchCloud(){
    if(!active())return
    try{
      await ensureLogin(a,session,env)
      const next=await cloudChanges(a,live.cursor)
      live.cursor=next.cursor
      live.mode=a.provider==='google'?'Gmail History':'Graph Delta'
      if(next.changed)changed()
      retry(watchCloud,30000)
    }catch{
      live.mode='定时刷新'
      delete live.cursor
      retry(watchCloud,300000)
    }
  }
  async function watchImap(){
    if(!active())return
    try{
      await withInbox(a,async client=>{
        if(!active()||!client.capabilities?.has('IDLE'))return
        live.client=client
        live.mode='IMAP IDLE'
        client.on('exists',changed)
        client.on('expunge',changed)
        client.on('flags',changed)
        changed()
        while(active()&&await client.idle())if(!client.usable)break
      },create,'inbox',false,true)
    }catch{/* polling remains active when the live connection drops */}
    live.mode='定时刷新'
    delete live.client
    retry(watchImap,300000)
  }
  if(a.refresh||a.token)watchCloud()
  else watchImap()
  return live
}
export function waitForInbox(session,ids,cursors,env,create,signal,delay=24000){
  const entries=[...session.accounts].filter(([id,a])=>ids.includes(id)&&!a.disconnected&&(a.savedId||a.expires>Date.now()))
    .map(([id,a])=>[id,monitor(a,session,env,create)])
  return new Promise(resolve=>{
    const finish=()=>{
      clearTimeout(timer)
      signal?.removeEventListener('abort',abort)
      for(const [,live] of entries)live.listeners.delete(finish)
      resolve({cursors:Object.fromEntries(entries.map(([id,l])=>[id,l.revision])),
        modes:[...new Set(entries.map(([,l])=>l.mode))],
        changed:entries.some(([id,l])=>l.revision!==(cursors[id]||0))})
    }
    const abort=()=>{
      finish()
      for(const [id,live] of entries){
        const a=session.accounts.get(id)
        if(a?.live===live&&!live.listeners.size)stopLive(a)
      }
    }
    const timer=setTimeout(finish,delay)
    if(signal?.aborted)return abort()
    if(!entries.length||entries.some(([id,l])=>l.revision!==(cursors[id]||0)))return finish()
    for(const [,l] of entries)l.listeners.add(finish)
    signal?.addEventListener('abort',abort,{once:true})
  })
}
