import {withInbox,problem} from './reader.js'

const operations={
  read:{unread:false},unread:{unread:true},star:{starred:true},unstar:{starred:false},archive:{archive:true},trash:{move:'trash'},inbox:{move:'inbox'}
}
export async function manageMessage(account,folder,validity,id,command,create){
  const custom=folder==='inbox'&&account.folders?.get(command)
  if(account.manageEnabled!==true||!custom&&!Object.hasOwn(operations,command))throw problem('无效的管理操作')
  const patch=custom?{move:command}:operations[command]
  if(account.token)await cloudManage(account,id,patch,folder)
  else await withInbox(account,async(client,box)=>{
    if(String(box.uidValidity)!==validity||!/^\d+$/.test(id))throw problem('文件夹已变化，请刷新')
    if(patch.archive||patch.move){
      const path=custom?custom.id:patch.move==='inbox'?'INBOX':(await client.list()).find(f=>f.specialUse?.toLowerCase()==='\\'+(patch.move||'archive'))?.path
      if(!path||!client.capabilities.has('MOVE'))throw problem('服务器未提供目标文件夹或 MOVE 命令')
      if(!await client.messageMove(id,path,{uid:true}))throw problem('未确认移动，请刷新核对')
    }else{
      const seen='unread' in patch
      const method=(seen?!patch.unread:patch.starred)?'messageFlagsAdd':'messageFlagsRemove'
      if(!await client[method](id,[seen?'\\Seen':'\\Flagged'],{uid:true}))throw problem('未确认标记，请刷新核对')
    }
  },create,folder,true)
  return patch
}

async function cloudManage(account,id,patch,folder){
  const google=account.provider==='google'
  const key=encodeURIComponent(id)
  let body
  if(patch.move){
    const dest=account.folders?.get(patch.move)?.id
    if(dest)body=google?{removeLabelIds:['INBOX'],addLabelIds:[dest]}:{destinationId:dest}
    else if(!google)body={destinationId:patch.move==='trash'?'deleteditems':'inbox'}
    else if(patch.move==='inbox')body={removeLabelIds:account.folders?.has(folder)?[account.folders.get(folder).id]:[],addLabelIds:['INBOX']}
  }else if(google){
    const label=patch.archive?'INBOX':'unread' in patch?'UNREAD':'STARRED'
    body={[patch.unread||patch.starred?'addLabelIds':'removeLabelIds']:[label]}
  }else{
    body=patch.archive?{destinationId:'archive'}:'unread' in patch?{isRead:!patch.unread}:
      {flag:{flagStatus:patch.starred?'flagged':'notFlagged'}}
  }
  const url=google?'https://gmail.googleapis.com/gmail/v1/users/me/messages/'+key+(patch.move==='trash'?'/trash':'/modify'):
    'https://graph.microsoft.com/v1.0/me/messages/'+key+(patch.archive||patch.move?'/move':'')
  try{
    if(google&&patch.move==='inbox'&&folder==='trash'){
      const response=await fetch(url.replace(/modify$/,'untrash'),{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+account.token}})
      if(!response.ok)throw Error()
    }
    const result=await fetch(url,{method:google||patch.archive||patch.move?'POST':'PATCH',redirect:'error',
      signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+account.token,'Content-Type':'application/json'},
      body:JSON.stringify(body)})
    if(!result.ok)throw Error()
  }catch{throw problem('未确认修改结果，请在原邮箱核对状态和权限。',502)}
}
