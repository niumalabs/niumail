import {problem} from './reader.js'
export function addressRecord(kind,id,data,existing){
  const field=kind==='contact'?'email':'mailbox'
  const email=String(data[field]??'').trim().toLowerCase()
  if(!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)||email.length>254)throw problem('请输入单个完整的邮箱地址')
  if(existing.some(r=>r.id!==id&&r[field]===email))throw problem('该地址已存在，请编辑已有记录')
  if(kind==='contact'){
    const name=String(data.name??'').trim()
    if(!name||name.length>80)throw problem('请填写 80 字以内的联系人姓名')
    return {id,name,email}
  }
  const body=String(data.body??'').trim()
  if(!body||body.length>3000)throw problem('请填写 3000 字以内的签名')
  return {id,mailbox:email,body}
}
