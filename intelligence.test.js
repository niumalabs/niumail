import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openStore} from './server/store.js'
import {defaultCenter,matchesEntryFilter,validateCenter} from './intelligence.js'
import {checkRelease} from './desktop/release-check.mjs'
const a={user:'one@example.invalid',provider:'qq'}
const other={user:'two@example.invalid',provider:'qq'}
const mail={id:'2',from:'PM@example.invalid',title:'工业网关 · 项目投标',date:'2026-11-06',stamp:1}
const topic=(patch={})=>({id:'topic-'+randomUUID(),name:'我的项目',terms:'工业 投标',visible:true,layout:'邮件列表',...patch})
function withTopic(options){
  const config=defaultCenter()
  config.entries.unshift(topic(options))
  return config
}
test('同名、空名称、无条件自动归集和冒用内置视图都会被拒绝',()=>{
  for(const patch of [{name:' '},{name:'我的邮箱'},{name:'产品简报'},{terms:'',collect:true},{id:'产品简报'},{layout:'偏好与数据'}]){
    assert.throws(()=>validateCenter(withTopic(patch)))
  }
  assert.equal(validateCenter(withTopic({layout:'产品简报',collect:true})).entries[0].collect,false)
})
test('自定义条件支持来源、发件人、关键词任一或全部、邮件标签和周报摘要',()=>{
  const config=topic({sender:'pm@',mailbox:a.user})
  assert.ok(matchesEntryFilter(config,{...mail,mailbox:a.user}))
  assert.ok(!matchesEntryFilter(config,{...mail,mailbox:other.user}))
  assert.ok(!matchesEntryFilter(config,{...mail,mailbox:a.user,from:'dev@example.invalid'}))
  assert.ok(!matchesEntryFilter(topic({terms:'工业 升级'}),mail))
  assert.ok(matchesEntryFilter(topic({terms:'工业，升级',any:true}),mail))
  assert.ok(matchesEntryFilter(topic({terms:'工业 升级'}),{...mail,items:[{text:'升级'}]}))
  assert.ok(matchesEntryFilter(topic({terms:'工业 投标 紧急'}),{...mail,tags:['紧急']}))
})
test('新库为空，改名、排序和隐藏在重启后保留，过期编辑不能覆盖新版设置',()=>{
  const path=join(mkdtempSync(join(tmpdir(),'nm-center-')),'scratch.sqlite')
  const db=openStore(path)
  assert.deepEqual(db.read().imports,[])
  assert.deepEqual(db.sync.work.read().tasks,[])
  const config=withTopic()
  config.entries[1].name='客户周报'
  config.entries[2].visible=false
  const result=db.sync.work.change({op:'center',item:config})
  assert.throws(()=>db.sync.work.change({op:'center',item:config}),/更新/)
  db.close()
  const next=openStore(path)
  assert.deepEqual(next.sync.work.read().center,result.center)
  next.close()
})
test('自动收集默认关闭，按邮箱匹配并去重，隐藏、删除栏目保留已有邮件',t=>{
  const db=openStore(':memory:')
  t.after(()=>db.close())
  const {work}=db.sync
  const save=item=>work.change({op:'center',item}).center
  let data=save(withTopic({mailbox:a.user}))
  assert.ok(!work.needed(a))
  work.observe(a,{messages:[mail]})
  assert.equal(work.read().tasks.length,0)
  data.entries[0].collect=true
  data=save(data)
  assert.ok(work.needed(a))
  assert.ok(!work.needed(other))
  for(const box of [a,other,a])work.observe(box,{messages:[mail,{...mail,id:'3',title:'其他通知'}]})
  assert.equal(work.read().tasks.length,1)
  assert.equal(work.read().tasks[0].body,'')
  data.entries[0].visible=false
  data=save(data)
  assert.ok(!work.needed(a))
  work.observe(a,{messages:[{...mail,id:'4'}]})
  data.entries.shift()
  save(data)
  assert.equal(work.read().tasks.length,1)
})
test('发版检查可拦截示例文本、测试模块、数据库和备份',()=>{
  const dir=mkdtempSync(join(tmpdir(),'nm-check-'))
  for(const [n,file] of ['index.js','server.test.js','data.sqlite.encrypted','user.nmbackup','sample.eml','demo/fixtures.js'].entries()){
    const root=join(dir,String(n))
    mkdirSync(join(root,'assets'),{recursive:true})
    writeFileSync(join(root,'assets','index.js'),'打开邮件')
    checkRelease(root)
    if(file.startsWith('demo'))mkdirSync(join(root,'demo'))
    writeFileSync(join(root,file),n===0?'华东政务云项目':'test')
    assert.throws(()=>checkRelease(root),/发布/)
  }
})

test('导入栏目使用本地版本号并要求重新开启自动收集',async()=>{
  const {importCenter,defaultCenter}=await import('./intelligence.js')
  const center=defaultCenter()
  center.entries.push({id:'topic-'+'a'.repeat(36),name:'交付',layout:'邮件列表',collect:true,terms:'上线'})
  const result=importCenter(JSON.stringify({format:'NiuMail-Center-1',center}),11)
  assert.equal(result.version,11)
  assert.equal(result.entries.at(-1).collect,false)
  assert.equal(result.entries.at(-1).terms,'上线')
  assert.throws(()=>importCenter('{}',11))
})
