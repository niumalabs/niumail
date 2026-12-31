import {createHash} from 'node:crypto'
import {problem,withInbox} from './reader.js'

async function cloudFolders(a,name){
  const google=a.provider==='google'
  const base=google?'https://gmail.googleapis.com/gmail/v1/users/me/labels':'https://graph.microsoft.com/v1.0/me/mailFolders'
  const request=async(url,body)=>{
    const r=await fetch(url,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(20000),
      headers:{Authorization:'Bearer '+a.token,'Content-Type':'application/json'},body:JSON.stringify(body)})
    if(!r.ok)throw problem('无法操作文件夹，请核对权限、文件夹名称并刷新。',502)
    return r.json()
  }
  if(name)await request(base,google?{name}:{displayName:name})
  if(google)return (await request(base)).labels.filter(f=>f.type==='user').map(f=>[f.id,f.name])
  return (await request(base+'?$top=100&$select=id,displayName')).value.map(f=>[f.id,f.displayName])
}
export async function folderList(a,input,create){
  const name=String(input.name||'').trim()
  if(name&&(a.manageEnabled!==true||input.confirm!==true||input.mailbox!==a.user||a.managing||a.disconnected||
    name.length>64||/[\x00-\x1f\\/*%."<>:]/.test(name)||/^(inbox|sent|drafts|trash|archive)$/i.test(name)))throw problem('请核对管理权限、账号及文件夹名')
  if(name)a.managing=true
  try{
    const entries=a.token?await cloudFolders(a,name):await withInbox(a,async client=>{
      if(name)await client.mailboxCreate(name)
      return (await client.list()).filter(f=>!f.specialUse&&!f.flags?.has('\\Noselect')&&!/^inbox$/i.test(f.path)).map(f=>[f.path,f.path])
    },create,'inbox',!!name)
    const folders=new Map()
    for(const [id,title] of entries.slice(0,500)){
      if(!id||!title||id==='.'||id==='..')continue
      const key='custom-'+createHash('sha256').update(id).digest('hex')
      folders.set(key,{id,title})
    }
    a.folders=folders
    return {folders:[...folders].map(([key,f])=>({key,title:f.title}))}
  }finally{if(name)a.managing=false}
}
