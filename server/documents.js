import {recognize} from './ocr.js'
import {mailHtml} from './html.js'
import {extraFile,reviewExtra} from './attachments.js'
import {dateKey} from '../mail.js'

const error=message=>Object.assign(new Error(message),{status:422})
const plain=async html=>(await import('html-to-text')).convert(html,{
  wordwrap:false,selectors:[{selector:'img',format:'skip'},{selector:'a',options:{ignoreHref:true}}]
})

export function suggest(name){
  const stamp=name.match(/(20\d{2})[-_.年]?(\d\d)[-_.月]?(\d\d)日?/)
  const iso=stamp?.slice(1).join('-')
  const date=iso&&dateKey(new Date(iso+'T12:00'))===iso?iso:''
  const product=name.replace(/\.(txt|md|docx|xlsx|pptx|pdf|html?|eml)$/i,'').replace(stamp?.[0]||'','')
    .replace(/(?:产品|研发)?周报|【|】/g,'').replace(/^[\s_.·-]+|[\s_.·-]+$/g,'').trim()
  return {product,date}
}

async function spreadsheet(buffer,name){
  const {default:Excel}=await import('exceljs')
  const book=new Excel.Workbook()
  await book.xlsx.load(buffer)
  const parts=[]
  for(const sheet of book.worksheets){
    const groups=new Map()
    let productCol=0,headers=[],last='',visited=0
    sheet.eachRow((row,num)=>{
      const cells=[]
      row.eachCell((cell,col)=>{
        if(++visited>100000||col>1024)throw error('工作表超过 10 万个单元格或 1024 列')
        const v=cell.master
        const value=v.value==null?'':v.value instanceof Date?v.value.toISOString().slice(0,10):
          v.formula&&v.result==null?'[公式未计算]':v.formula&&['number','boolean'].includes(typeof v.result)?String(v.result):v.text
        cells[col]=value.trim().replace(/\s*\n\s*/g,'，')})
      const col=cells.findIndex(t=>/^(产品|产品线|产品名称|产品名)$/.test(t))
      if(col>0){productCol=col;headers=cells;last='';return}
      if(!headers.length&&!productCol&&cells.filter(Boolean).length>=2&&cells.filter(t=>/^(?:项目|名称|负责人|计划|任务|日期|状态|进度|进展|变更|明细|编号|客户|型号|版本|数量|单价|金额|合计|本周工作|下周计划)$/.test(t)).length>=2){headers=cells;return}
      const product=productCol?(cells[productCol]||last):''
      last=product
      const text=cells.map((t,i)=>t&&i!==productCol?(headers[i]?headers[i]+'：':'')+t:'').filter(Boolean).join('，')
      if(!text) return
      if(!groups.has(product))groups.set(product,[])
      groups.get(product).push('第'+num+'行 · '+text)
    })
    for(const [product,lines] of groups){
      parts.push({product:product||suggest(name).product||sheet.name,sourceName:name+' / '+sheet.name,body:lines.join('\n')})
    }
  }
  return parts
}

async function mailParts(buffer,name,includeFiles){
  const {simpleParser}=await import('mailparser')
  const m=await simpleParser(buffer,{skipHtmlToText:true,skipTextToHtml:true,skipImageLinks:true})
  const title=m.subject||name
  const from=m.from?.text||'邮件导入'
  const date=m.date?dateKey(m.date):suggest(name).date
  const base={from,title,date,stamp:+m.date||0,messageId:m.messageId,replyTo:m.inReplyTo,to:m.to?.text,cc:m.cc?.text,product:suggest(title).product,sourceName:name}
  if(includeFiles===true){
    const addresses=h=>[h].flat().flatMap(v=>v?.value||[]).map(x=>x.address).filter(Boolean).slice(0,100)
    Object.assign(base,{recipients:[...addresses(m.to),...addresses(m.cc)],response:addresses(m.replyTo)[0]})
  }
  const body=m.text?.trim()||await plain(m.html||'')
  const attachments=m.attachments.filter(a=>!(a.related&&a.contentDisposition!=='attachment'))
  const attachmentNames=attachments.map(a=>(a.filename||'未命名附件').slice(0,250))
  const parts=body.trim()?[{...base,body,attachmentNames}]:[]
  // Automatic previews never unpack, return or index attached files.
  if(includeFiles==='format')return {parts:[{...base,body:'',html:mailHtml(m.html,m.attachments)}],warnings:[],files:[]}
  if(includeFiles==='overview'||includeFiles==='archive'){
    const max=includeFiles==='archive'?160000:32000
    return {parts:[{...base,body:body.slice(0,max),clipped:body.length>max,attachmentNames,
      attachmentCount:attachments.length,inlineCount:m.attachments.length-attachments.length}],warnings:[],files:[]}
  }
  const warnings=[]
  for(const a of attachments){
    const filename=a.filename||'未命名附件'
    try{
      if(extraFile(filename)&&includeFiles!=='review')throw error('可在阅读页手动识别图片或读取压缩包和架构图')
      if(/\.eml$/i.test(filename))throw error('暂不解析嵌套邮件')
      const result=await parseFile(filename,a.content,includeFiles==='review'?'review':'attachment')
      warnings.push(...result.warnings)
      for(const part of result.parts)parts.push({...base,...part,attachment:true,from,title,date:part.date||date,product:part.product||base.product,sourceName:name+' / '+part.sourceName})
    }catch(e){warnings.push(filename+' · '+(e.status?e.message:'解析失败'))}
  }
  const files=includeFiles===true?attachments.map(a=>({name:a.filename||'未命名附件',data:a.content.toString('base64')})):[]
  if(includeFiles===true&&!parts.some(p=>!p.attachment))parts.unshift({...base,body:'',attachmentNames})
  if(includeFiles===true&&m.html)parts[0].html=mailHtml(m.html,m.attachments)
  return {parts,warnings,files}
}

export async function parseFile(name,buffer,includeFiles=false){
  const max=/\.eml$/i.test(name)?32:['review','attachment'].includes(includeFiles)?16:10
  if(!buffer.length||buffer.length>max*1024*1024)throw error('文件为空或超过 '+max+' MB')
  const ext=name.split('.').pop().toLowerCase()
  let parts=[],warnings=[],body='',files=[]
  try{
    if(ext==='eml')({parts,warnings,files}=await mailParts(buffer,name,includeFiles))
    else if(includeFiles==='review'&&extraFile(name)||ext==='drawio')({parts,warnings}=await reviewExtra(name,buffer,parseFile))
    else if(ext==='xlsx')parts=await spreadsheet(buffer,name)
    else if(ext==='pptx')body=await (await import('./slides.js')).slideText(buffer,warnings,name)
    else if(ext==='docx'){
      const {default:mammoth}=await import('mammoth')
      const result=await mammoth.extractRawText({buffer})
      body=result.value
      if(result.messages.length){
        const graphics=result.messages.every(m=>/v:|w:tblPrEx|schemas-microsoft-com:office|image\/x-emf/.test(m.message))
        const verified=graphics&&await (await import('./word-check.js')).wordBodyMatches(buffer,body)
        warnings.push(name+' · '+(verified?'Word 正文文字已比对一致（忽略空白），图形、图片及表格样式请对照原件':'Word 部分内容可能未提取，请核对原件'))
      }
    }else if(ext==='pdf'){
      const {PDFParse}=await import('pdf-parse')
      const pdf=new PDFParse({data:new Uint8Array(buffer)})
      try{
        const {pages}=await pdf.getText()
        let budget=6
        for(const p of pages)if(!p.text.trim()){
          const label=name+' · 第 '+p.num+' 页'
          if(includeFiles!=='review'||budget--<=0){warnings.push(label+'无文本，未进行 OCR');continue}
          try{
            const shot=await pdf.getScreenshot({partial:[p.num],desiredWidth:1500,imageDataUrl:false,imageBuffer:true})
            p.text='[第 '+p.num+' 页 · OCR，需核对] '+await recognize(Buffer.from(shot.pages[0].data))
          }catch{warnings.push(label+'扫描页未能识别，请核对原件')}
        }
        body=pages.map(p=>p.text).join('\n')
      }finally{await pdf.destroy()}
    }else if(['md','txt','html','htm'].includes(ext)){
      body=new TextDecoder('utf8',{fatal:true}).decode(buffer)
      if(ext.startsWith('htm'))body=await plain(body)
    }else throw error('不支持的格式，请转为 XLSX、DOCX、PPTX、文本 PDF 或 UTF-8 文本')
  }catch(e){
    if(e.status===422)throw e
    throw error('解析失败，请检查文件格式、编码或加密状态')
  }
  if(body.trim())parts.push({body:body.trim()})
  if(!parts.length)throw error(warnings.join('；')||'未找到可提取文字，扫描件需先转为文本')
  return {...(files.length?{files}:{}),parts:parts.map(p=>({sourceName:name,...suggest(name),...p})),warnings}
}
