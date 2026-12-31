import {Document,Packer,Paragraph} from 'docx'
import Excel from 'exceljs'
import {mkdirSync,writeFileSync} from 'node:fs'
import {dateKey} from '../mail.js'

mkdirSync('demo',{recursive:true})
const prior=new Date()
prior.setDate(prior.getDate()-7)
const paragraphs=['一、本周进展','达梦 8 单机适配正在开发，暂不可承诺交付。','麒麟集群适配正在验证。','二、下周计划','完善离线授权机制。']
const doc=new Document({sections:[{children:paragraphs.map(text=>new Paragraph(text))}]})
writeFileSync('demo/云枢演示-周报-'+dateKey(prior)+'.docx',await Packer.toBuffer(doc))
const book=new Excel.Workbook()
const sheet=book.addWorksheet('产品更新')
sheet.columns=[{width:18},{width:14},{width:36},{width:22},{width:38}]
sheet.addRows([
 ['产品名称','版本','能力','进度','限制与说明'],
 ['云枢演示','V3.6','达梦 8 单机适配','测试中','尚未正式发布'],
 ['云枢演示','V3.6','麒麟集群适配','延期','等待环境验证'],
 ['云枢演示','V3.6','离线授权按节点计费','已发布','仅企业版，需核对报价'],
 ['星图演示','V2.1','批量导出','开发中','首期仅支持 CSV']
])
sheet.getRow(1).eachCell(c=>{
  c.font={bold:true,color:{argb:'FFFFFFFF'}}
  c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF2059CE'}}
})
sheet.views=[{state:'frozen',ySplit:1}]
await book.xlsx.writeFile('demo/产品周报-'+dateKey()+'.xlsx')
