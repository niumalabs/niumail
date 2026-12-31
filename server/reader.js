import {imapPreview} from './preview.js'
import { ImapFlow } from 'imapflow'
import { parseFile } from './document-pool.js'
import {providers} from '../providers.js'
import {dateKey} from '../mail.js'

export const problem=(message,status=422)=>Object.assign(new Error(message),{status,public:true})
function mailHost(host,protocol){
  if(typeof host!=='string'||host.length>253||!/^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(host))
    throw problem('请填写 '+protocol+' 域名，不含协议和端口')
  return host
}
export function imapAccount({provider,user,host,password,port=993,sendEnabled,manageEnabled,smtpHost,smtpPort=465}){
  if(!Object.hasOwn(providers,provider)||providers[provider][1]===null)throw problem('请选择 IMAP 服务商')
  const custom=provider==='custom'
  host=mailHost(providers[provider][1]||host,'IMAP')
  if(typeof user!=='string'||user.length>254||!/^([^\s@,;<>]+)@[^\s@]+\.[^\s@]+$/.test(user)||typeof password!=='string'||!password)throw problem('请填写完整邮箱和应用授权码')
  if(custom&&![993,143].includes(port))throw problem('IMAP 端口请选择 993 或 143')
  const config={provider,user,host,password,port:custom?port:993,sendEnabled:sendEnabled===true,manageEnabled:manageEnabled===true}
  if(custom&&config.sendEnabled){
    config.smtpHost=mailHost(smtpHost,'SMTP')
    if(![465,587].includes(smtpPort))throw problem('SMTP 端口请选择 465 或 587')
    config.smtpPort=smtpPort
  }
  return config
}

const limit=32*1024*1024
export async function withInbox(account,work,create=options=>new ImapFlow(options),folder="inbox",write=false,live=false){
  if(write&&account.manageEnabled!==true)throw problem('未开启邮件管理权限')
  const startTLS=account.provider==='custom'&&account.port===143
  const client=create({host:account.host,port:startTLS?143:993,secure:!startTLS,doSTARTTLS:startTLS,auth:{user:account.user,pass:account.password},
    logger:false,disableAutoIdle:true,connectionTimeout:15000,socketTimeout:live?1800000:30000,maxIdleTime:1500000,
    clientInfo:{name:'NiuMail',version:'0.3'}})
  client.on('error',()=>{})
  try{
    await client.connect()
    let path='INBOX'
    if(folder!=='inbox'){
      const custom=account.folders?.get(folder)
      const target=(await client.list()).find(f=>custom?f.path===custom.id:f.specialUse?.toLowerCase()==='\\'+folder)
      if(!target)throw problem('该账号未提供这个系统文件夹。')
      path=target.path
    }
    const box=await client.mailboxOpen(path,{readOnly:!write})
    if(write&&box.readOnly!==false)throw problem('服务器没有提供写入权限')
    if(!write&&!box.readOnly)throw problem('服务器没有确认只读模式，已停止读取。')
    return await work(client,box)
  }catch(e){
    if(e.public)throw e
    if(e.authenticationFailed)throw problem('登录未通过，请检查邮箱授权码和 IMAP 开通状态。')
    if(write)throw problem('未确认修改结果，请刷新原邮箱核对后再试。',502)
    if(['ENOTFOUND','EAI_AGAIN'].includes(e.code))throw problem('未能找到 IMAP 服务器，请检查主机名和网络。',502)
    if(['ETIMEDOUT','ECONNREFUSED','ETIMEOUT'].includes(e.code))throw problem('无法连接 IMAP 服务器，请检查网络和端口。',502)
    if(e.tlsFailed||/CERT|TLS/.test(e.code||''))throw problem('IMAP 加密连接失败，请核对证书和端口。',502)
    throw problem('未能打开只读收件箱，请核对 IMAP 主机、网络和邮箱权限。',502)
  }finally{client.close()}
}

export async function imapList(account,{subject,from,since,seen,folder,subjects},create){
  return withInbox(account,async(client,box)=>{
    const query={since}
    if(subjects)query.or=subjects.map(subject=>({subject}))
    else if(subject)query.subject=subject
    if(from)query.from=from
    const ids=await client.search(query,{uid:true})||[]
    const unseen=seen?ids.filter(id=>!seen(String(box.uidValidity),String(id))):ids
    const recent=unseen.slice(-20)
    const messages=[]
    if(recent.length){
      for(const m of await client.fetchAll(recent.join(','),{uid:true,flags:true,envelope:true,internalDate:true,size:true},{uid:true})){
        messages.push({id:String(m.uid),title:m.envelope?.subject||'无主题',from:m.envelope?.from?.[0]?.address||'未知发件人',
          date:dateKey(m.internalDate||m.envelope?.date||new Date()),size:m.size,
          starred:m.flags?.has('\\Flagged'),stamp:+(m.internalDate||m.envelope?.date||new Date()),unread:m.flags?!m.flags.has('\\Seen'):null,
          messageId:m.envelope?.messageId,replyTo:m.envelope?.inReplyTo,cc:m.envelope?.cc?.map(v=>v.address).join(', '),to:m.envelope?.to?.map(v=>v.address).join(', ')})
      }
    }
    return {messages:messages.sort((a,b)=>Number(b.id)-Number(a.id)),more:unseen.length>20,validity:String(box.uidValidity)}
  },create,folder)
}

export async function selectedReports(account,selection,fetchSource,includeFiles=false,preview){
  const warnings=[],parts=[],files=[]
  let remaining=32*1024*1024
  for(const m of selection){
    try{
      const fast=includeFiles==='overview'&&preview
      const cap=includeFiles==='overview'?(fast?2100000:1048576):limit
      if(!fast&&m.size>Math.min(cap,remaining))throw problem('超过读取上限')
      const partial=fast?await preview(m):null
      const source=partial?partial.source:await fetchSource(m.id)
      if(!source?.length||source.length>remaining||source.length>cap)throw problem('邮件为空或超过读取上限')
      remaining-=source.length
      const name='INBOX-'+m.id.slice(0,24)+'.eml'
      const result=await parseFile(name,source,includeFiles)
      files.push(...result.files||[])
      for(const part of result.parts){
        if(includeFiles==='overview'&&!preview)delete part.attachmentNames
        if(partial){
          Object.assign(part,{title:m.title,from:m.from,date:m.date,cc:m.cc,to:m.to})
          if(partial.attachmentNames)Object.assign(part,{attachmentCount:partial.attachmentCount,attachmentNames:partial.attachmentNames,unknown:partial.unknown})
        }
        parts.push({...part,stamp:m.stamp,date:part.date||m.date,mailbox:account.user,
          sourceName:part.sourceName.replace(name,m.title),messageId:m.id})
      }
      warnings.push(...result.warnings)
    }catch(e){warnings.push(m.title+' · '+(e.public||e.status===422?e.message:'无法读取该邮件，请刷新后重试'))}
  }
  return {parts,warnings,...(files.length?{files}:{})}
}
export async function imapRead(account,selection,validity,create,folder,includeFiles){
  return withInbox(account,async(client,box)=>{
    if(String(box.uidValidity)!==validity)throw problem('收件箱已变化，请刷新列表')
    return selectedReports(account,selection,async id=>(await client.fetchOne(id,{source:true},{uid:true})).source,includeFiles,m=>imapPreview(client,m))
  },create,folder)
}
