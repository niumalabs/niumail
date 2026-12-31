import { ImapFlow } from 'imapflow'
import { parseFile } from './document-pool.js'

export async function fetchReports(env,create=options=>new ImapFlow(options)){
  const {NIUMAIL_HOST:host, NIUMAIL_USER:user, NIUMAIL_PASSWORD:pass}=env
  if(!host||!user||!pass)throw Object.assign(new Error('请先在本机配置邮箱。'),{status:422})
  const client=create({host,port:993,secure:true,auth:{user,pass},logger:false,
    disableAutoIdle:true,connectionTimeout:15000,socketTimeout:30000})
  client.on('error',()=>{})
  try{
    await client.connect()
    const box=await client.mailboxOpen('INBOX',{readOnly:true})
    if(!box.readOnly)throw new Error('Expected read-only inbox')
    const query={subject:env.NIUMAIL_SUBJECT||'周报',since:new Date(Date.now()-31*86400000)}
    if(env.NIUMAIL_FROM)query.from=env.NIUMAIL_FROM
    const ids=await client.search(query,{uid:true})||[]
    const parts=[],warnings=[]
    if(ids.length>20)warnings.push('命中 '+ids.length+' 封，仅检查最近 20 封')
    let remaining=32*1024*1024
    for(const uid of ids.slice(-20).reverse()){
      const name='INBOX-'+uid+'.eml'
      try{
        const info=await client.fetchOne(String(uid),{size:true},{uid:true})
        if(!info?.size||info.size>Math.min(remaining,32*1024*1024)){
          warnings.push(name+' · 大小未知或超过读取上限')
          continue
        }
        remaining-=info.size
        const msg=await client.fetchOne(String(uid),{source:true},{uid:true})
        const parsed=await parseFile(name,msg.source)
        parts.push(...parsed.parts.map(p=>({...p,mailbox:user})))
        warnings.push(...parsed.warnings)
      }catch(e){warnings.push(name+' · '+(e.status===422?e.message:'读取失败'))}
    }
    return {parts,warnings}
  }catch{
    throw Object.assign(new Error('只读同步失败，请核对邮箱授权、IMAP 服务与网络。'),{status:502})
  }finally{client.close()}
}
