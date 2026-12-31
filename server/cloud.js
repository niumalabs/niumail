import {googlePreview,graphPreview} from './preview.js'
import {randomBytes,createHash} from 'node:crypto'
import {problem,selectedReports} from './reader.js'
import {dateKey} from '../mail.js'

const google='https://gmail.googleapis.com/gmail/v1/users/me'
const ms='https://graph.microsoft.com/v1.0/me'
const login='https://login.microsoftonline.com/common/oauth2/v2.0'
const oauth={
  microsoft:{auth:login+'/authorize',token:login+'/token',scope:'https://graph.microsoft.com/Mail.Read https://graph.microsoft.com/User.Read'},
  google:{auth:'https://accounts.google.com/o/oauth2/v2/auth',token:'https://oauth2.googleapis.com/token',scope:'https://www.googleapis.com/auth/gmail.readonly'}
}
export function beginOAuth({provider,remember=false,sendEnabled=false,manageEnabled=false},redirect,env){
  if(!Object.hasOwn(oauth,provider))throw problem('请选择授权服务')
  const client_id=env['NIUMAIL_'+provider.toUpperCase()+'_CLIENT_ID']
  if(!client_id)throw problem('本机尚未配置 OAuth 客户端 ID')
  const verifier=randomBytes(32).toString('base64url')
  const state=randomBytes(32).toString('base64url')
  const params=new URLSearchParams({response_type:'code',scope:oauth[provider].scope,client_id,
    redirect_uri:redirect,state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method:'S256',prompt:'select_account'})
  if(manageEnabled===true)params.set('scope',provider==='google'
    ?'https://www.googleapis.com/auth/gmail.modify'
    :'https://graph.microsoft.com/Mail.ReadWrite https://graph.microsoft.com/User.Read')
  if(sendEnabled===true)params.set('scope',params.get('scope')+' '+(provider==='google'?'https://www.googleapis.com/auth/gmail.send':'https://graph.microsoft.com/Mail.Send'))
  if(remember){
    if(provider==='google'){
      params.set('access_type','offline')
      params.set('prompt','consent select_account')
    }else params.set('scope',params.get('scope')+' offline_access')
  }
  return {remember,manageEnabled:manageEnabled===true,sendEnabled:sendEnabled===true,url:oauth[provider].auth+'?'+params,provider,client_id,redirect,state,verifier,expires:Date.now()+600000}
}
async function cloudGet(account,url,binary=false){
  const response=await fetch(url,{headers:{Authorization:'Bearer '+account.token},redirect:'error',signal:AbortSignal.timeout(30000)})
  if(!response.ok)throw problem('未能读取云邮箱，请检查授权或重新连接。')
  return binary?Buffer.from(await response.arrayBuffer()):response.json()
}
export async function finishOAuth(pending,params,env){
  if(!pending||pending.expires<Date.now()||params.get('state')!==pending.state||!params.get('code'))throw problem('授权取消或过期')
  const {provider,client_id,redirect,verifier}=pending
  const body=new URLSearchParams({grant_type:'authorization_code',code:params.get('code'),client_id,redirect_uri:redirect,code_verifier:verifier})
  const secret=env['NIUMAIL_'+provider.toUpperCase()+'_CLIENT_SECRET']
  if(secret)body.set('client_secret',secret)
  const response=await fetch(oauth[provider].token,{method:'POST',body,redirect:'error',signal:AbortSignal.timeout(20000)})
  const data=await response.json()
  if(!response.ok||!data.access_token)throw problem('授权未通过')
  const account={provider,manageEnabled:pending.manageEnabled===true,sendEnabled:pending.sendEnabled,token:data.access_token,expires:Date.now()+Math.min(3600,data.expires_in||3600)*1000}
  const profile=await cloudGet(account,provider==='google'?google+'/profile':ms+'?$select=mail,userPrincipalName')
  account.user=profile.emailAddress||profile.mail||profile.userPrincipalName
  if(!account.user)throw problem('未获取邮箱地址')
  if(pending.remember)account.refresh=data.refresh_token
  return account
}

export async function refreshCloud(account,env){
  const prefix='NIUMAIL_'+account.provider.toUpperCase()+'_CLIENT_'
  if(!env[prefix+'ID'])throw problem('未配置 OAuth 应用，请重新连接。')
  const body=new URLSearchParams({grant_type:'refresh_token',client_id:env[prefix+'ID'],refresh_token:account.refresh})
  if(env[prefix+'SECRET'])body.set('client_secret',env[prefix+'SECRET'])
  const response=await fetch(oauth[account.provider].token,{method:'POST',body,redirect:'error',signal:AbortSignal.timeout(20000)})
  const data=await response.json()
  if(!response.ok||!data.access_token)throw problem('续期失败，请断开并重新授权。')
  account.token=data.access_token
  account.expires=Date.now()+Math.min(3600,data.expires_in||3600)*1000
  if(data.refresh_token)account.refresh=data.refresh_token
}

async function pageNew(account,first,seen){
  const isGoogle=account.provider==='google'
  const collected=[]
  let url=first
  for(let page=0;url&&page<25;page++){
    if(!isGoogle&&!url.startsWith('https://graph.microsoft.com/v1.0/'))throw problem('分页地址异常，请重新查询。')
    const result=await cloudGet(account,url)
    const rows=isGoogle?result.messages||[]:result.value
    for(const row of rows)if(!seen||!seen('',row.id))collected.push(row)
    url=isGoogle?(result.nextPageToken?first+'&pageToken='+encodeURIComponent(result.nextPageToken):''):result['@odata.nextLink']
    if(!seen||collected.length>=20)break
  }
  if(url&&!collected.length)throw problem('邮箱匹配记录过多，尚未覆盖全部邮件，请缩小日期或筛选范围。')
  return {rows:collected.slice(0,20),more:!!url||collected.length>20}
}
export async function cloudList(account,{subject,from,since,seen,subjects,folder="inbox"}){
  if(account.provider==='google'){
    const q=[folder==='archive'&&'-in:inbox -in:sent -in:drafts -in:trash -in:spam','after:'+Math.floor(+since/1000),subjects?'{'+subjects.map(v=>'subject:"'+v+'"').join(' ')+'}':subject&&'subject:"'+subject.replaceAll('"','')+'"',from&&'from:"'+from.replaceAll('"','')+'"'].filter(Boolean).join(' ')
    const result=await pageNew(account,google+'/messages?'+new URLSearchParams({...(folder==='archive'?{}:{labelIds:account.folders?.get(folder)?.id||(folder==='drafts'?'DRAFT':folder.toUpperCase())}),...(folder==='trash'?{includeSpamTrash:true}:{}),maxResults:seen?100:20,q}),seen)
    const messages=await Promise.all(result.rows.map(async({id})=>{
      const m=await cloudGet(account,google+'/messages/'+encodeURIComponent(id)+'?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Message-ID&metadataHeaders=In-Reply-To')
      const header=k=>m.payload.headers?.find(h=>h.name.toLowerCase()===k)?.value
      return {id,title:header('subject')||'无主题',from:header('from')||'未知发件人',date:dateKey(new Date(Number(m.internalDate))),size:m.sizeEstimate,stamp:Number(m.internalDate),thread:m.threadId,messageId:header('message-id'),replyTo:header('in-reply-to'),starred:m.labelIds?.includes("STARRED"),unread:m.labelIds?.includes("UNREAD"),to:header("to"),cc:header("cc")}
    }))
    return {messages,more:result.more}
  }
  const escaped=s=>s.replaceAll("'","''")
  const filter=['receivedDateTime ge '+since.toISOString(),subjects?'('+subjects.map(v=>"contains(subject,'"+escaped(v)+"')").join(' or ')+')':subject&&"contains(subject,'"+escaped(subject)+"')",from&&"from/emailAddress/address eq '"+escaped(from)+"'"].filter(Boolean).join(' and ')
  const path=account.folders?.has(folder)?encodeURIComponent(account.folders.get(folder).id):{inbox:'inbox',archive:'archive',sent:'sentitems',drafts:'drafts',trash:'deleteditems'}[folder]
  const url=ms+'/mailFolders/'+path+'/messages?'+new URLSearchParams({$top:seen?100:20,$select:'id,subject,from,receivedDateTime,isRead,flag,conversationId,internetMessageId,toRecipients,ccRecipients',$filter:filter,$orderby:'receivedDateTime desc'})
  const result=await pageNew(account,url,seen)
  return {more:result.more,messages:result.rows.map(m=>({id:m.id,title:m.subject||'无主题',
    from:m.from?.emailAddress?.address||'未知发件人',stamp:Date.parse(m.receivedDateTime),thread:m.conversationId,messageId:m.internetMessageId,starred:m.flag?.flagStatus==='flagged',unread:m.isRead===false,to:m.toRecipients?.map(v=>v.emailAddress?.address).join(', '),cc:m.ccRecipients?.map(v=>v.emailAddress?.address).join(', '),date:dateKey(new Date(m.receivedDateTime))}))}
}
export function cloudRead(account,selection,includeFiles){
  return selectedReports(account,selection,async id=>{
    const key=encodeURIComponent(id)
    if(account.provider==='google')return Buffer.from((await cloudGet(account,google+'/messages/'+key+'?format=raw')).raw,'base64url')
    return cloudGet(account,ms+'/messages/'+key+'/$value',true)
  },includeFiles,async m=>{
    const key=encodeURIComponent(m.id)
    if(account.provider==='google')return googlePreview((await cloudGet(account,google+'/messages/'+key+'?format=full')).payload)
    return graphPreview(await cloudGet(account,ms+'/messages/'+key+'?$select=body,hasAttachments'))
  })
}

// Cursors are short lived and tied to a single authorized account. A changed
// folder triggers the same filtered, read-only refresh used by manual reload.
export async function cloudChanges(account,cursor){
  if(account.provider==='google'){
    if(!cursor){
      const {historyId}=await cloudGet(account,google+'/profile')
      if(!historyId)throw problem('没有历史记录游标')
      return {cursor:historyId,changed:true}
    }
    const url=google+'/history?'+new URLSearchParams({startHistoryId:cursor,labelId:'INBOX',maxResults:100})
    const result=await cloudGet(account,url)
    if(result.nextPageToken)return cloudChanges(account,'')
    return {cursor:result.historyId||cursor,changed:!!result.history?.length}
  }
  // Only recent changes are needed for live notifications, not a full archive.
  const endpoint=ms+'/mailFolders/inbox/messages/delta'
  let url=cursor||endpoint+'?'+new URLSearchParams({$select:'id,isRead,flag,receivedDateTime',
    $filter:'receivedDateTime ge '+new Date(Date.now()-86400000).toISOString()})
  let changed=!cursor
  for(let page=0;page<10;page++){
    const target=new URL(url)
    if(target.origin!=='https://graph.microsoft.com'||!target.pathname.startsWith('/v1.0/')||target.username||target.password)
      throw problem('增量地址异常')
    const result=await cloudGet(account,url)
    changed||=!!result.value?.length
    if(result['@odata.deltaLink'])return {changed,cursor:result['@odata.deltaLink']}
    url=result['@odata.nextLink']
    if(!url)break
  }
  throw problem('增量结果过多，请刷新列表')
}

export async function checkCloudInbox(account){
  const url=account.provider==='google'?google+'/labels/INBOX':ms+'/mailFolders/inbox?$select=id'
  const result=await cloudGet(account,url)
  if(!result.id)throw problem('无法确认收件箱访问权限，请重新授权。')
}
