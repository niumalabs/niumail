import {problem} from './reader.js'

export async function office({format,rows,text}){
  if(format==='docx'&&typeof text==='string'&&text.length<=2000000){
    const {Document,Packer,Paragraph,HeadingLevel}=await import('docx')
    const children=text.split('\n').map((line,i)=>new Paragraph({text:line,
      heading:!i?HeadingLevel.TITLE:line.endsWith('〕')||line==='来源'?HeadingLevel.HEADING_2:undefined}))
    return {data:(await Packer.toBuffer(new Document({sections:[{children}]}))).toString('base64')}
  }
  if(format==='xlsx'&&Array.isArray(rows)&&rows.length&&rows.length<=20000){
    const {default:Excel}=await import('exceljs')
    const book=new Excel.Workbook()
    const sheet=book.addWorksheet('产品能力',{views:[{state:'frozen',ySplit:1}]})
    sheet.columns=[22,18,15,12,52,52,38].map(width=>({width}))
    for(const row of rows){
      if(!Array.isArray(row)||row.length!==7)throw problem('导出字段无效')
      const r=sheet.addRow(row.map(v=>String(v??'')))
      r.alignment={vertical:'top',wrapText:true}
    }
    sheet.autoFilter='A1:G1'
    sheet.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}}
    sheet.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF2059CE'}}
    return {data:Buffer.from(await book.xlsx.writeBuffer()).toString('base64')}
  }
  throw problem('请缩小导出范围')
}
