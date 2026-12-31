import {createTransport} from 'nodemailer'
import {problem} from './reader.js'
import {smtpEndpoint} from '../providers.js'

function smtpTransport(a,factory){
  const {host,port}=smtpEndpoint(a)
  if(!host||![465,587].includes(port))throw problem('请先配置发信服务器')
  return factory({host,port,secure:port===465,requireTLS:port===587,auth:{user:a.user,pass:a.password},
    disableFileAccess:true,disableUrlAccess:true,connectionTimeout:15000,greetingTimeout:15000,socketTimeout:30000})
}
export async function verifySmtp(a,factory=createTransport){
  if(!a.sendEnabled||a.token||a.refresh)throw problem('未开启 SMTP 发信')
  const transport=smtpTransport(a,factory)
  try{
    if(!await transport.verify())throw Error()
  }catch{
    throw problem('收信正常，SMTP 验证失败。请检查发信服务、端口和授权码，也可关闭发信后登录。',502)
  }finally{transport.close()}
}

export async function deliver(a,input,{factory=createTransport,request=fetch,beforeSend}={}){
  if(input.pending?.length)throw problem('请先重新选择附件')
  if(!a.sendEnabled||input.confirm!==true||input.from!==a.user)throw problem('发送未获授权')
  const {title,body,reply}=input
  const list=v=>v?String(v).split(/[,，;；]/).map(s=>s.trim()):[]
  const to=list(input.to),cc=list(input.cc),bcc=list(input.bcc),all=[...to,...cc,...bcc]
  if(!to.length||all.length>20||new Set(all.map(s=>s.toLowerCase())).size!==all.length||[a.user,...all].some(s=>!/^[-\w.+%]+@[\w.-]+\.[a-z]{2,}$/i.test(s)))throw problem('请核对地址并去重，最多 20 位收件人')
  if(!title?.trim()||title.length>500||/[\r\n]/.test(title)||!body?.trim()||body.length>60000)throw problem('请核对主题与正文')
  const files=input.attachments??[]
  if(!Array.isArray(files)||files.length>10)throw problem('最多添加 10 个附件')
  let remaining=8*1024*1024
  const attachments=files.map(({name,data})=>{
    if(typeof name!=='string'||!name.trim()||name.length>200||/[\x00-\x1f/\\]/.test(name)||typeof data!=='string'||!data||data.length>11200000)throw problem('附件无效')
    const content=Buffer.from(data,'base64')
    remaining-=content.length
    if(remaining<0||content.toString('base64')!==data)throw problem('附件无效或合计超过 8 MB')
    return {filename:name,content}
  })
  const message={from:a.user,to,cc,bcc,attachments,subject:title,text:body}
  if(/^<[^<>\s]+@[^<>\s]+>$/.test(reply))message.inReplyTo=reply
  if(a.token){
    if(!['google','microsoft'].includes(a.provider))throw problem('账号类型与授权不匹配')
    const google=a.provider==='google'
    const url=google?'https://gmail.googleapis.com/gmail/v1/users/me/messages/send':'https://graph.microsoft.com/v1.0/me/sendMail'
    const mime=await createTransport({streamTransport:true,buffer:true,newline:'windows'}).sendMail(message)
    beforeSend?.()
    const response=await request(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),
      headers:{Authorization:'Bearer '+a.token,'Content-Type':google?'application/json':'text/plain'},
      body:google?JSON.stringify({raw:mime.message.toString('base64url')}):mime.message.toString('base64')})
    if(!response.ok)throw problem('服务商未确认发送，请先检查已发送文件夹。',502)
    return {accepted:all,messageId:mime.messageId}
  }
  const transport=smtpTransport(a,factory)
  try{
    beforeSend?.()
    const result=await transport.sendMail(message)
    return {accepted:result.accepted,rejected:result.rejected,messageId:result.messageId}
  }finally{transport.close()}
}
