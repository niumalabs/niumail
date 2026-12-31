import {readFileSync,writeFileSync} from 'node:fs'
import {chromium} from 'playwright-core'
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8')
const liveWord=read('../Brand.vue').match(/<svg class="wordmark"[\s\S]*?<\/svg>/)[0]
const original=liveWord.replaceAll('stroke="var(--brand)"','').replace('fill="currentColor"','fill="var(--brand)"').replace('stroke-width="4.2"','stroke-width="4"').replace('stroke-linecap="round"','stroke-linecap="square"').replaceAll('r="2.5"','r="2.15"')
const sets={
  mane:['mane',['E+','E1','E2'],['直线版','三段弧线','双弧线']],
  details:['details',['H','I','J'],['信纸折角','书签','闪电']],
  accents:['accents',['E+','F','G'],['直线马鬃','纸飞机','未读圆点']],
  brand:['brand',['E','E+'],['折纸 M','牛马邮箱']],
  folds:['folds',['D','E'],['内嵌折线','折纸 M']],
  horns:['horns',['C','C1','C2','C3'],['原版','外弯圆角','分离弧角','内收短角']],
  index:['index',['A','B','C'],['比例精修','牛角信封','字母 M']]
}
const [stem,columns,names]=sets[Object.keys(sets).find(key=>process.argv.includes('--'+key))||'index']
const width=columns.length*280
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>NiuMail 标志对比</title>
<style>
*{box-sizing:border-box}body{margin:0;color:#18263b;font:16px -apple-system,"PingFang SC",sans-serif}
main{display:grid;grid-template-columns:repeat(${columns.length},1fr);max-width:${width}px;margin:auto;padding:30px 0}
section{text-align:center}section+section{border-left:1px solid #e1e6ef}
h2{font-size:18px;margin:0 0 26px}h2 b{margin-right:10px;color:#2059ce}
div{display:flex;align-items:center;justify-content:center;gap:7px}
.large{gap:18px;margin-bottom:25px}.large svg{width:84px}
.brand{height:66px;margin:8px 22px;background:#f6f8fc;border-radius:10px}
.brand svg{width:38px}.brand .wordmark{width:103px}.orange{background:#fcf8f4}
footer{display:flex;align-items:center;justify-content:center;gap:15px;color:#63728b;font-size:13px;margin-top:23px}
@media(max-width:720px){main{grid-template-columns:1fr;gap:44px}section+section{border:0}}
</style><main>${names.map((label,i)=>{
 const id=columns[i],blue=read(id+'.svg'),orange=blue.replace('#2059ce','#ee6917')
 const word=['mane','details','accents'].includes(stem)||id==='E+'?liveWord:original
 return `<section><h2><b>${id}</b>${label}</h2><div class="large">${blue}${orange}</div>
 <div class="brand" style="--brand:#2059ce">${blue}${word}</div>
 <div class="brand orange" style="--brand:#ee6917">${orange}${word}</div>
 <footer>16 px ${blue.replace('<svg','<svg width="16"')} ${orange.replace('<svg','<svg width="16"')} 24 px ${blue.replace('<svg','<svg width="24"')} ${orange.replace('<svg','<svg width="24"')}</footer></section>`
}).join('')}</main></html>`
writeFileSync(new URL(stem+'.html',import.meta.url),html)
const browser=await chromium.launch({channel:'chrome'})
try{
 const page=await browser.newPage({viewport:{width:Math.max(width,740),height:500}})
 await page.setContent(html)
 await page.locator('main').screenshot({path:'design/'+(stem==='index'?'compare':stem)+'.png'})
}finally{await browser.close()}
