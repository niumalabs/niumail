import {randomUUID} from 'node:crypto'
import {refreshCloud} from './cloud.js'
import {problem} from './reader.js'

async function systemEntry(id){
  const {AsyncEntry}=await import('@napi-rs/keyring')
  return new AsyncEntry('NiuMail.local',id)
}
export function vault(store,owner,entry=systemEntry){
  async function save(a){
    const {provider,user,host,port,smtpHost,smtpPort,password,refresh,sendEnabled,manageEnabled}=a
    const id=a.savedId||randomUUID()
    if(!password&&!refresh)throw problem('服务商未返回长期授权，请重新授权。')
    try{
      const target=await entry(id)
      await target.setPassword(JSON.stringify({provider,user,host,port,smtpHost,smtpPort,password,refresh,sendEnabled,manageEnabled}))
      store.register(owner,id)
      a.savedId=id
    }catch{throw problem('系统钥匙串不可用，请取消记住登录后重试。')}
  }
  async function forget(a){
    if(!a.savedId)return
    try{
      const target=await entry(a.savedId)
      await target.deleteCredential()
      store.unregister(owner,a.savedId)
      delete a.savedId
    }catch{throw problem('无法删除钥匙串记录，请解锁后重试。')}
  }
  async function restore(session){
    for(const id of store.profiles(owner)){
      try{
        const target=await entry(id)
        const raw=await target.getPassword()
        if(!raw){store.unregister(owner,id);continue}
        session.accounts.set(id,{...JSON.parse(raw),savedId:id,expires:0,restored:Date.now()})
      }catch{session.error='未能恢复已保存的账号，请解锁系统钥匙串后重试。'}
    }
  }
  return {save,forget,restore}
}

export async function ensureLogin(a,session,env){
  if(!a.refresh||a.expires>Date.now()+60000)return
  if(!a.renewing)a.renewing=(async()=>{
    const previous=a.refresh
    await refreshCloud(a,env)
    a.renewed=Date.now()
    if(!a.disconnected&&a.refresh!==previous)await session.vault.save(a)
  })().finally(()=>{delete a.renewing})
  await a.renewing
}
