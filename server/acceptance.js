import {randomUUID} from 'node:crypto'
import {imapList,problem} from './reader.js'
import {cloudList} from './cloud.js'
import {deliver} from './send.js'
import {ensureLogin} from './vault.js'
import {address} from '../organize.js'

// The client never supplies a probe recipient, subject, or body.
export async function probeInbox(session,a,action,input,env,create,smtpFactory){
  const now=Date.now()
  if(action==='probeSend'){
    if(!a.sendEnabled||input.confirm!==true||input.mailbox!==a.user||a.sending||a.disconnected)
      throw problem('请核对当前账号和发信权限')
    if(a.probe&&now-a.probe.started<600000)throw problem('已有自测邮件，十分钟内请直接检查回信')
    a.sending=true
    try{
      await ensureLogin(a,session,env)
      const title='NiuMail check '+randomUUID()
      a.probe={title,started:Date.now(),state:'unknown'}
      try{
        const r=await deliver(a,{confirm:true,title,body:'NiuMail 邮箱收发自测。无需回复。',from:a.user,to:a.user},{factory:smtpFactory})
        if(r.accepted?.length)a.probe.state='accepted'
      }catch{/* The server might already have received it. Do not retry. */}
    }finally{a.sending=false}
  }else{
    const probe=a.probe
    if(!probe)throw problem('当前连接没有自测邮件')
    if(probe.state!=='received'){
      await ensureLogin(a,session,env)
      const query={folder:'inbox',subject:probe.title,since:new Date(probe.started-300000)}
      const list=a.token?await cloudList(a,query):await imapList(a,query,create)
      const found=list.messages.find(m=>m.title===probe.title&&address(m.from)===address(a.user))
      if(found){probe.state='received';probe.received=Date.now()}
      probe.checked=Date.now()
    }
  }
  return a.probe
}

export async function checkFolders(a,create){
  const result=[]
  for(const folder of ['inbox','sent']){
    const start=Date.now()
    try{
      const query={folder,since:new Date(start-7*86400000)}
      const list=a.token?await cloudList(a,query):await imapList(a,query,create)
      result.push({folder,ok:true,count:list.messages.length,more:!!list.more,ms:Date.now()-start})
    }catch(e){
      result.push({folder,ok:false,error:e.public?e.message:'未能读取列表，请检查授权和网络。',ms:Date.now()-start})
    }
  }
  return result
}
