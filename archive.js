import {api} from './local.js'
const limit=32*1024*1024
// Decompress one message at a time. Never extract archive paths on disk.
function decompress(entry,budget){
  return new Promise((resolve,reject)=>{
    const chunks=[]
    let length=0
    const stream=entry.internalStream('uint8array')
    stream.on('data',chunk=>{
      length+=chunk.length
      if(length>Math.min(limit,budget)){
        stream.pause()
        reject(Error('文件超过本次读取上限'))
      }else chunks.push(chunk)
    }).on('error',reject).on('end',()=>resolve(new Blob(chunks))).resume()
  })
}
export async function readLocal(files,progress,signal){
  const jobs=[],rows=[],seen=new Set()
  let budget=256*1024*1024,failed=0,duplicates=0
  if(files.reduce((n,f)=>n+f.size,0)>160*1024*1024)throw Error('一次最多选择 160 MB 文件')
  for(const f of files){
    if(/\.zip$/i.test(f.name)){
      const {default:JSZip}=await import('jszip')
      const zip=await JSZip.loadAsync(f)
      for(const e of Object.values(zip.files)){
        if(!e.dir&&/\.eml$/i.test(e.name)&&!/(?:^|\/)(?:__MACOSX\/|\._)/.test(e.name))jobs.push(()=>decompress(e,budget))
      }
    }else if(/\.eml$/i.test(f.name))jobs.push(()=>f)
  }
  if(!jobs.length||jobs.length>200)throw Error('请选择包含 1 至 200 封 EML 的文件或 ZIP')
  for(const job of jobs){
    if(signal.aborted)break
    progress(rows.length+failed+duplicates+1,jobs.length)
    try{
      const file=await job()
      if(file.size>limit||file.size>budget)throw Error()
      budget-=file.size
      const {parts}=await api('parse?name=message.eml&preview=1',file,signal)
      const m=parts[0]
      const key=m.messageId||JSON.stringify([m.title,m.from,m.stamp,m.body])
      if(seen.has(key)){duplicates++;continue}
      seen.add(key)
      rows.push({...m,id:crypto.randomUUID(),session:true,sourceName:'本次查阅',original:file})
    }catch{failed++}
  }
  return {rows,failed,duplicates}
}

// Results live only on the temporary row. A second reader shares the same
// pending request. Normal live messages never use this path.
export async function reviewAttachments(mail,signal){
  if(!mail.session||!mail.original)throw Error('请选择本次查阅的邮件')
  if(mail.review)return mail.review
  if(!mail.reading)mail.reading=api('parse?name=message.eml&review=1',mail.original,signal)
    .then(result=>{
      const parts=result.parts.filter(p=>p.attachment)
      mail.review={warnings:result.warnings,parts}
      return mail.review
    }).finally(()=>{mail.reading=null})
  return mail.reading
}
