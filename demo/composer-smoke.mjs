// Intercept every mail request. No provider, keychain, external service or saved account.
import {chromium} from 'playwright-core'
import {createServer} from 'vite'
import assert from 'node:assert/strict'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
for(const key of Object.keys(process.env))if(key.startsWith('NIUMAIL_'))delete process.env[key]
process.env.NIUMAIL_DB=':memory:'
const service=await createServer({server:{port:0,host:'127.0.0.1',hmr:false},cacheDir:mkdtempSync(join(tmpdir(),'nm-draft-'))})
await service.listen()
const base=service.resolvedUrls.local[0]
let browser
try{
  browser=await chromium.launch({channel:'chrome'})
  const page=await browser.newPage({serviceWorkers:'block'})
  page.setDefaultTimeout(6500)
  const sent=[],errors=[],moved=[],probes=[]
  const user='owner@example.invalid'
  const account={id:'one',box:'box',provider:'exmail',user,sendEnabled:true,manageEnabled:true}
  const m={id:'1',from:'boss@example.invalid',title:'业务进展',date:'2026-01-01',mailbox:user,box:account.box,body:'请确认需求。'}
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  await page.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin!==new URL(base).origin||url.pathname==='/api/assistant'){errors.push('unexpected request');return route.abort()}
    if(!url.pathname.startsWith('/api/mail/'))return route.continue()
    const action=url.pathname.split('/').pop()
    if(action==='status')return route.fulfill({json:{accounts:[account]}})
    if(action==='diagnose'){
      account.diagnostics={folders:[{folder:'inbox',ok:true,count:3,ms:12},{folder:'sent',ok:true,count:1,ms:15}]}
      return route.fulfill({json:account.diagnostics})
    }
    if(action==='probeSend'||action==='probeCheck'){
      probes.push(route.request().postDataJSON())
      account.probe={title:'NiuMail check test',started:Date.now(),state:action==='probeSend'?'accepted':'received',received:Date.now()}
      return route.fulfill({json:account.probe})
    }
    if(action==='list')return route.fulfill({json:{key:'k',messages:[{...m,origin:{...m,id:'origin'}},...['2','3'].map(id=>({...m,id,title:'通知'+id,origin:{...m,id:'origin'+id,title:'通知'+id}}))]}})
    if(action==='folders')return route.fulfill({json:{folders:[{key:'custom-test',title:'跟进'}]}})
    if(action==='manage'){
      const payload=route.request().postDataJSON()
      moved.push(payload.ids[0])
      if(moved.length===2)return route.fulfill({status:502,json:{error:'模拟断线'}})
      return route.fulfill({json:{move:payload.command}})
    }
    if(action==='read')return route.fulfill({json:{parts:[{...m,messageId:'1',recipients:[user,m.from,'cc@example.invalid','cc@example.invalid'],html:'<table><tr><td>验证表格</td></tr></table>'}],warnings:[]}})
    if(action==='send'){
      const data=route.request().postDataJSON()
      sent.push(data)
      return route.fulfill({json:{accepted:[data.to]}})
    }
    return route.fulfill({json:{count:0,rule:{enabled:false},pending:[]}})
  })
  await page.goto(base)
  await page.locator('.mailrow .info').first().click()
  const viewer=page.locator('dialog.reader[open]')
  await viewer.getByText('读取完整邮件及附件',{exact:true}).click()
  await viewer.locator('summary').filter({hasText:'查看排版'}).click()
  await viewer.frameLocator('iframe').getByText('验证表格').waitFor()
  await viewer.getByText('全部回复',{exact:true}).click()
  const dialog=page.locator('dialog[open]').filter({hasText:'写邮件'})
  const field=name=>dialog.getByLabel(name,{exact:true})
  assert.equal(await field('抄送').inputValue(),'cc@example.invalid')
  await field('密送').fill('private@example.invalid')
  await field('主题').fill('草稿重启验证')
  const sample={name:'check.txt',mimeType:'text/plain',buffer:Buffer.from('ok')}
  await dialog.locator('input[type=file]').setInputFiles(sample)
  await dialog.getByText(/已自动保存到本机/).waitFor()
  await page.reload()
  await page.locator('aside').getByRole('button',{name:'偏好与数据',exact:true}).click()
  await page.locator('.library button').filter({hasText:'草稿重启验证'}).click()
  assert.equal(await field('密送').inputValue(),'private@example.invalid')
  const send=dialog.getByText('确认发送',{exact:true})
  await dialog.getByText(/需重新选择/).waitFor()
  assert(await send.isDisabled())
  await dialog.locator('input[type=file]').setInputFiles(sample)
  page.once('dialog',d=>d.dismiss())
  await send.click()
  assert.equal(sent.length,0)
  page.once('dialog',d=>d.accept())
  await send.click()
  await dialog.getByText(/服务商已接受/).waitFor()
  assert.equal(sent.length,1)
  assert.equal(sent[0].attachments[0].data,'b2s=')
  assert.equal(sent[0].to,m.from)
  await dialog.getByLabel('关闭写信').click()
  await page.getByText('暂无草稿').waitFor()
  await page.locator('aside').getByText(user,{exact:true}).click()
  await page.getByText('更多文件夹与标签',{exact:true}).click()
  await page.getByText('读取文件夹',{exact:true}).click()
  const boxes=page.locator('.inbox .row input[type=checkbox]')
  for(const i of [0,1,2])await boxes.nth(i).check()
  await page.getByLabel('目标文件夹').selectOption('custom-test')
  page.once('dialog',d=>d.accept())
  await page.getByText('移动所选',{exact:true}).click()
  await page.getByText(/已确认 1 .*3 封/).waitFor()
  assert.equal(moved.length,2)
  assert.equal(await page.locator('.inbox .row input:checked').count(),2)
  await page.locator('aside').getByLabel('账号管理').click()
  const button=name=>page.getByRole('button',{name,exact:true})
  await button('收发自检').click()
  await page.getByText(/近 7 天 3 封/).waitFor()
  assert.equal(probes.length,0)
  page.once('dialog',d=>d.dismiss())
  await button('向本人发送测试邮件').click()
  assert.equal(probes.length,0)
  page.once('dialog',d=>d.accept())
  await button('向本人发送测试邮件').click()
  await button('检查是否到达').click()
  await page.getByText(/已在收件箱找到自测邮件/).waitFor()
  assert.equal(probes.length,2)
  assert.deepEqual(probes[0],{id:'one',mailbox:user,confirm:true})
  assert.deepEqual(errors,[])
  console.log('Batch interruption, HTML, reply all, draft recovery, attachment and confirmation passed')
}finally{await browser?.close();await service.close()}
