import {Readable} from 'node:stream'
import JSZip from 'jszip'
import {SaxesParser} from 'saxes'
import {recognize} from './ocr.js'
const MB=1024*1024
const problem=message=>Object.assign(Error(message),{status:422})
const image=/\.(?:png|jpe?g|webp|heic|heif)$/i
const supported=/\.(?:pdf|xlsx|docx|pptx|txt|md|drawio)$/i
export const extraFile=name=>image.test(name)||/\.(?:zip|drawio)$/i.test(name)

function diagramText(buffer){
  const parser=new SaxesParser({xmlns:true})
  const lines=[]
  parser.on('doctype',()=>{throw problem('架构图包含不支持的文档声明')})
  parser.on('opentag',tag=>{
    if(!['diagram','mxCell','object','UserObject'].includes(tag.local))return
    const label=tag.attributes.value?.value||tag.attributes.label?.value
    if(!label)return
    const text=label.replace(/<br\s*\/?>|<\/div>/gi,' ').replace(/<[^>]{1,500}>/g,'')
      .replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim()
    if(text)lines.push(text)
  })
  parser.write(buffer.toString('utf8')).close()
  if(!lines.length)throw problem('未读取到图中文字，暂不处理压缩的图层')
  return lines.join('\n')
}

// Only explicitly requested files reach here. No disk extraction, external
// relationships, image OCR in nested containers, or recursive archives.
export async function reviewExtra(name,buffer,parse){
  if(image.test(name))return {parts:[{sourceName:name,body:await recognize(buffer),method:'图片识别'}],warnings:[]}
  if(/\.drawio$/i.test(name))return {parts:[{sourceName:name,body:diagramText(buffer),method:'图中文字'}],warnings:[]}
  if(!/\.zip$/i.test(name))throw problem('不支持该附件类型')
  const archive=await JSZip.loadAsync(buffer)
  const entries=Object.values(archive.files).filter(e=>!e.dir&&!/(?:^|\/)(?:__MACOSX\/|\.)/.test(e.name))
  if(entries.length>40)throw problem('压缩包超过 40 个文件，请单独选取文档')
  const warnings=[],parts=[]
  let budget=48*MB,chars=512000
  for(const entry of entries){
    const path=entry.unsafeOriginalName||entry.name
    if(/(^|[\\/])\.\.([\\/]|$)|^[\\/]|^[a-z]:|[\x00-\x1f]/i.test(path)||!supported.test(entry.name)){
      warnings.push(entry.name.slice(0,240)+' · 已跳过非常规路径或不支持的文件')
      continue
    }
    const source=name+' / '+entry.name.slice(0,300)
    try{
      const chunks=[]
      let size=0
      for await(const chunk of new Readable().wrap(entry.nodeStream())){
        size+=chunk.length
        budget-=chunk.length
        if(budget<0||size>16*MB)throw problem('解压大小超过上限')
        chunks.push(chunk)
      }
      const result=await parse(entry.name,Buffer.concat(chunks),/\.pdf$/i.test(entry.name)?'review':'attachment')
      for(const part of result.parts){
        if(chars<=0)break
        const body=part.body.slice(0,chars)
        if(body.length<part.body.length)warnings.push(source+' · 仅展示部分文字')
        chars-=body.length
        parts.push({...part,body,sourceName:name+' / '+part.sourceName,method:part.method||'压缩包文档'})
      }
      warnings.push(...result.warnings)
    }catch(e){warnings.push(source+' · '+(e.status===422?e.message:'文档读取失败'))}
    if(budget<0||chars<=0){warnings.push('已达压缩包读取上限，剩余内容未读取');break}
  }
  if(!parts.length)throw problem(warnings.slice(0,3).join('；')||'未找到可读取的文档')
  return {parts,warnings}
}
