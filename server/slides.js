import {Readable} from 'node:stream'
import JSZip from 'jszip'
import {SaxesParser} from 'saxes'

// Stream slide XML only. Embedded media, macros, relationships and notes are ignored.
export async function slideText(buffer,warnings,name){
  const archive=await JSZip.loadAsync(buffer)
  const slides=Object.keys(archive.files).filter(n=>/^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a,b)=>a.localeCompare(b,'en',{numeric:true}))
  if(slides.length>500)throw Error('slide limit')
  let remaining=20*1024*1024
  const text=[]
  for(const [i,path] of slides.entries()){
    const parser=new SaxesParser({xmlns:true})
    let value='',capture=false
    parser.on('doctype',()=>{throw Error('DOCTYPE')})
    parser.on('opentag',tag=>{if(tag.local==='t')capture=true})
    parser.on('text',s=>{if(capture)value+=s})
    parser.on('closetag',tag=>{
      if(tag.local==='t')capture=false
      if(tag.local==='p'||tag.local==='br')value+='\n'
    })
    const decoder=new TextDecoder()
    for await(const chunk of new Readable().wrap(archive.files[path].nodeStream())){
      remaining-=chunk.length
      if(remaining<0)throw Error('XML limit')
      parser.write(decoder.decode(chunk,{stream:true}))
    }
    parser.write(decoder.decode()).close()
    if(value.trim())text.push('幻灯片 '+(i+1)+'\n'+value.trim())
    else warnings.push(name+' · 幻灯片 '+(i+1)+' 未找到文字，未进行 OCR')
  }
  return text.join('\n\n')
}
