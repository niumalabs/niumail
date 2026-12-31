import {Readable} from 'node:stream'
import JSZip from 'jszip'
import {SaxesParser} from 'saxes'

// Compare emitted characters, never infer completeness of graphics or headers.
// AlternateContent can store the same text box twice. Compare both renderings
// and only attest to a match when they agree (after ignoring whitespace).
export async function wordBodyMatches(buffer,body){
  try{
    const file=(await JSZip.loadAsync(buffer)).file('word/document.xml')
    if(!file||!body.trim())return false
    const parser=new SaxesParser({xmlns:true})
    const mc='http://schemas.openxmlformats.org/markup-compatibility/2006'
    const word='http://schemas.openxmlformats.org/wordprocessingml/2006/main'
    const choice=[],fallback=[]
    let remaining=12*1024*1024,inChoice=0,inFallback=0,capture=false,inBody=false
    parser.on('doctype',()=>{throw Error('DOCTYPE')})
    parser.on('opentag',t=>{
      if(t.uri===word&&t.local==='body')inBody=true
      if(t.uri===mc&&t.local==='Choice')inChoice++
      if(t.uri===mc&&t.local==='Fallback')inFallback++
      if(inBody&&t.local==='t')capture=true
    })
    const append=text=>{
      if(!capture)return
      if(!inChoice)fallback.push(text)
      if(!inFallback)choice.push(text)
    }
    parser.on('text',append)
    parser.on('cdata',append)
    parser.on('closetag',t=>{
      if(t.uri===word&&t.local==='body')inBody=false
      if(t.uri===mc&&t.local==='Choice')inChoice--
      if(t.uri===mc&&t.local==='Fallback')inFallback--
      if(t.local==='t')capture=false
    })
    const decoder=new TextDecoder('utf-8',{fatal:true})
    for await(const chunk of new Readable().wrap(file.nodeStream())){
      remaining-=chunk.length
      if(remaining<0)return false
      parser.write(decoder.decode(chunk,{stream:true}))
    }
    parser.write(decoder.decode()).close()
    const clean=value=>value.replace(/\s+/g,'')
    const expected=clean(body)
    return clean(choice.join(''))===expected&&clean(fallback.join(''))===expected
  }catch{return false}
}
