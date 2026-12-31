import {extractNotes} from '../overview.js'
interface Source {messageId?:string;sourceName:string;body:string;title?:string}
export function digest(parts:Source[]){
  const budget=Math.floor(23000/Math.max(1,parts.length))
  const material=parts.map((part,i)=>{
    const source=part.sourceName||part.title||'邮件'
    const notes=extractNotes(part)
    const text='['+(i+1)+'] '+source+'\n'+notes.fresh

    return {source,text:text.slice(0,budget),short:text.length>budget,
      notes}
  })
  return {material,prompt:material.map(row=>row.text).join('\n\n').slice(0,24000)}
}
