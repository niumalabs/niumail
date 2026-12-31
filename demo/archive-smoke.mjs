// Usage: node demo/archive-smoke.mjs path/to/archive.zip [expectedCount]
// Run only against the local test service. No stored fixtures, reports, screenshots or mail content in logs.
import {chromium} from 'playwright-core'
import {createServer} from 'vite'
import assert from 'node:assert/strict'
import JSZip from 'jszip'
import {parseFile} from '../server/document-pool.js'
import {mkdtempSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {extractNotes} from '../overview.js'
import {reportParts} from '../insights.js'
import {answers} from '../reading.js'
import {extractReport} from '../report.js'
import {conversations} from '../conversations.js'
const [path,count]=process.argv.slice(2)
assert.ok(path)
for(const k of Object.keys(process.env))if(k.startsWith('NIUMAIL_'))delete process.env[k]
process.env.NIUMAIL_DB=':memory:'
const service=await createServer({server:{port:0,host:'127.0.0.1',hmr:false},cacheDir:mkdtempSync(join(tmpdir(),'nm-browser-'))})
await service.listen()
const url=service.resolvedUrls.local[0]
let browser
try{
  browser=await chromium.launch({channel:'chrome'})
  const page=await browser.newPage({viewport:{width:1350,height:810},serviceWorkers:'block'})
  page.setDefaultTimeout(12000)
  const rows=[],errors=[],blocked=[]
  page.on('pageerror',e=>{errors.push(e.name)})
  await page.route('**/*',async route=>{
    const u=new URL(route.request().url())
    if(u.origin!==new URL(url).origin||u.pathname.startsWith('/api/')&&!['/api/parse','/api/work','/api/state','/api/mail/status','/api/library'].includes(u.pathname)){
      blocked.push(u.pathname.split('/')[1])
      return route.abort()
    }
    await route.continue()
  })
  const archive=await JSZip.loadAsync(readFileSync(path))
  for(const f of Object.values(archive.files)){
    if(!/\.eml$/i.test(f.name)||/(?:^|\/)(?:__MACOSX\/|\._)/.test(f.name))continue
    const m=(await parseFile('message.eml',await f.async('nodebuffer'),'archive')).parts[0]
    rows.push({...m,key:rows.length,notes:extractNotes(m)})
  }
  await page.goto(url)
  await page.getByRole('button',{name:'主题查阅',exact:true}).click()
  await page.getByLabel('查阅本地邮件').setInputFiles(resolve(path))
  await page.locator('.explorer [role=status]').filter({hasText:'已读取'}).waitFor({timeout:150000})
  console.log(await page.locator('.explorer [role=status]').innerText())
  if(count){assert.equal(rows.length,+count);assert.equal(await page.locator('.explorer [role=status]').innerText(),'已读取 '+count+' 封 · 重复 0 · 未读取 0')}
  assert(rows.length>0)
  const report=rows.filter(m=>m.notes.scene==='产品周报')
  const parts=report.flatMap(reportParts)
  let excerpts=0
  for(const m of rows){
    for(const f of [...m.notes.facts,...m.notes.events]){
      const body=f.subject?m.title:m.notes.fresh,quote=f.source||f.text
      assert(f.subject?body.includes(quote):body.slice(f.start,f.start+quote.length)===quote,'quote offset')
      excerpts++
    }
  }
  for(const p of parts)for(const f of extractReport(p.body).items)assert(p.body.slice(f.start,f.start+f.source.length)===f.source)
  console.log({bodies:rows.filter(m=>m.body).length,weekly:report.length,parts:parts.length,excerpts,
    clipped:rows.filter(m=>m.clipped).length,history:rows.filter(m=>m.notes.history).length,
    threads:conversations(rows).map(g=>g.items.length).filter(n=>n>1),attachments:rows.reduce((a,m)=>a+m.attachmentCount,0)})
  const field=page.locator('header input[type=search]')
  for(const [q,expected] of JSON.parse(process.env.MAIL_CHECKS||'[]')){
    const res=answers(rows,q,'2026-12-23')
    assert(res.length>0,'no local evidence')
    assert(res.slice(0,3).some(r=>r.facts.some(f=>(f.text+f.stage).includes(expected))),'unexpected local answer')
    await field.fill(q)
    await page.locator('.result .record').filter({hasText:expected}).first().waitFor()
    await page.locator('.result .record').filter({hasText:expected}).first().click()
    await page.locator('dialog[open] mark').waitFor()
    await page.keyboard.press('Escape')
  }
  await field.fill('')
  const click=name=>page.locator('.explorer').getByRole('button',{name,exact:true}).click()
  await page.locator('.directory button').nth(1).click()
  await click('前后对照')
  await page.locator('.notice button').first().waitFor()
  const weeks=page.getByLabel('对照往期')
  assert(await weeks.inputValue()<await page.getByLabel('对照本期').inputValue())
  if(await weeks.locator('option').count()>1)await weeks.selectOption({index:1})
  await page.locator('.weekEvidence .pair button').first().click()
  await page.locator('dialog[open] mark').waitFor()
  await page.keyboard.press('Escape')
  await click('简报')
  await page.getByLabel('简报周期').selectOption({label:'日报'})
  await page.locator('.explorer .notice button').first().click()
  await page.locator('dialog[open] mark').waitFor()
  await page.keyboard.press('Escape')
  await click('时间线')
  await page.locator('.result .record').first().waitFor()
  await click('全部主题')
  await click('附件')
  if(rows.some(m=>m.attachmentCount)){
    await page.locator('.result .title').first().click()
    await page.locator('dialog[open]').getByText(/本机读取附件文字/).click()
    await page.locator('dialog[open] .attachmentText,dialog[open] .muted:not(:first-child)').first().waitFor()
    await page.getByText('正在读取…',{exact:true}).waitFor({state:'hidden',timeout:60000})
    assert.equal(await page.locator('dialog[open] .risk').filter({hasText:'解析失败'}).count(),0)
    await page.keyboard.press('Escape')
  }
  if(process.env.MAIL_READ_FILES==='1'){
    const total=rows.filter(m=>m.attachmentCount).length
    await click('读取全部附件文字')
    await page.locator('.fileTools span').filter({hasText:'已读取 '+total+' 封'}).first().waitFor({timeout:240000})
    await page.getByText('暂停读取',{exact:true}).waitFor({state:'hidden'})
    await field.fill(process.env.MAIL_FILE_TERM||'IP')
    const hits=page.locator('.inFiles button:not(.source)')
    await hits.first().waitFor()
    if(await page.locator('.inFiles button.source').count())await page.locator('.inFiles button.source').click()
    const kinds=['图片识别','压缩包文档','图中文字']
    for(const kind of kinds){
      const target=hits.filter({hasText:kind})
      const n=await target.count()
      console.log(kind,'matches',n)
      if(process.env.MAIL_REQUIRE_EXTRA==='1')assert(n>0,'missing '+kind+' evidence')
      if(!n)continue
      await target.first().click()
      await page.locator('dialog[open] details.attachmentText[open] mark').waitFor()
      await page.keyboard.press('Escape')
    }
    await field.fill('')
    console.log('Reviewed messages',total)
  }
  await click('概览')
  for(const width of [375,768,1120,1440]){
    await page.setViewportSize({width,height:820})
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
  }
  await click('结束查阅')
  assert.equal(await page.locator('.result').count(),0)
  assert.equal(await page.evaluate(()=>localStorage.getItem('niumail-v1')),null)
  assert.equal(blocked.length,0)
  assert.deepEqual(errors,[])
  console.log('Local archive UI passed')
}finally{await browser?.close();await service.close()}
