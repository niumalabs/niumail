import {Parser} from 'htmlparser2'

const tags=new Set('p div span b strong em i u s ul ol li h1 h2 h3 h4 pre code blockquote table thead tbody tfoot tr th td caption sub sup br hr'.split(' '))
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
export function mailHtml(html,files=[]){
  if(!html||html.length>1500000)return ''
  let out='',skip=0,budget=2000000
  const hidden=new Set(['head','script','style','svg','math','form','iframe','object','template','noscript'])
  const images=new Map(files.filter(a=>a.related&&a.cid&&/^image\/(png|jpeg|gif)$/.test(a.contentType)).map(a=>[a.cid,a]))
  new Parser({
    onopentag(tag,attrs){
      if(hidden.has(tag))skip++
      if(skip)return
      if(tag==='img'){
        const file=attrs.src?.startsWith('cid:')&&images.get(attrs.src.slice(4))
        if(file&&file.content.length<=budget){
          budget-=file.content.length
          out+='<img src="data:'+file.contentType+';base64,'+file.content.toString('base64')+'">'
        }else out+=escape(attrs.alt||'')
      }
      if(!tags.has(tag))return
      out+='<'+tag
      if(tag==='td'||tag==='th')for(const key of ['colspan','rowspan'])if(/^[1-9]\d?$/.test(attrs[key]))out+=' '+key+'="'+attrs[key]+'"'
      out+='>'
    },
    ontext(text){if(!skip)out+=escape(text)},
    onclosetag(tag){
      if(!skip&&tags.has(tag)&&!['br','hr'].includes(tag))out+='</'+tag+'>'
      if(hidden.has(tag))skip--
    }
  }).end(html)
  return out
}
