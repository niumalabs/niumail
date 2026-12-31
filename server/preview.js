// Pass only a text part to the existing isolated MIME decoder. Never open a URL
// from the message, descend into attached messages or fetch attachment IDs.
function envelope({type,encoding,charset,bytes,names,unknown=false}){
  if(!bytes?.length||bytes.length>2*1024*1024)throw Error('Missing or oversized text part')
  const safe=s=>/^[a-z0-9._-]{1,48}$/i.test(s||'')?s:''
  const headers='Content-Type: '+(type==='text/html'?type:'text/plain')+'; charset='+(safe(charset)||'utf-8')+
    '\r\nContent-Transfer-Encoding: '+(safe(encoding)||'8bit')+'\r\n\r\n'
  return {source:Buffer.concat([Buffer.from(headers),bytes]),attachmentNames:names.map(n=>n.slice(0,250)),attachmentCount:names.length||Number(unknown),unknown}
}
function collect(root){
  const names=[],texts=[]
  function visit(node){
    const type=(node.mimeType||node.type||'').toLowerCase()
    const filename=node.filename||node.dispositionParameters?.filename||node.parameters?.name
    if(node.disposition==='attachment'||filename||type==='message/rfc822'||node.body?.attachmentId){
      if(!(node.disposition==='inline'&&type.startsWith('image/')))names.push(filename||'未命名附件')
    }else if(type==='text/plain'||type==='text/html')texts.push({...node,type})
    else if(type.startsWith('multipart/'))(node.parts||node.childNodes||[]).forEach(visit)
  }
  visit(root)
  return {names,text:texts.find(n=>n.type==='text/plain')||texts[0]}
}
export async function imapPreview(client,m){
  const meta=await client.fetchOne(m.id,{bodyStructure:true},{uid:true})
  if(!meta?.bodyStructure){
    if(meta?.source?.length<=1048576)return {source:meta.source}
    throw Error('Missing structure')
  }
  const {names,text}=collect(meta.bodyStructure)
  if(!text||text.size>2*1024*1024||!/^\d+(?:\.\d+)*$/.test(text.part||'1'))throw Error('Missing text')
  const part=text.part||'1'
  const row=await client.fetchOne(m.id,{bodyParts:[part]},{uid:true})
  return envelope({type:text.type,encoding:text.encoding,charset:text.parameters?.charset,bytes:row.bodyParts?.get(part),names})
}
export function googlePreview(payload){
  const {names,text}=collect(payload)
  const header=text?.headers?.find(h=>h.name.toLowerCase()==='content-type')?.value
  return envelope({type:text?.type,charset:header?.match(/charset=["']?([\w.-]+)/i)?.[1],
    bytes:Buffer.from(text?.body?.data||'','base64url'),names})
}
export function graphPreview(message){
  return envelope({type:message.body?.contentType?.toLowerCase()==='html'?'text/html':'text/plain',
    bytes:Buffer.from(message.body?.content||''),names:[],unknown:!!message.hasAttachments})
}
