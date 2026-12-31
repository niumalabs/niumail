import {DatabaseSync} from 'node:sqlite'
import {searchIndex} from './search.js'
import {openStore} from './store.js'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
// A separate temporary db models the search corpus, independent of per-account UI retention.
const count=100000
const directory=mkdtempSync(join(tmpdir(),'nm-bench-'))
process.once('exit',()=>rmSync(directory,{force:true,recursive:true}))
const path=join(directory,'corpus.sqlite')
const seed=openStore(path)
seed.close()
const db=new DatabaseSync(path)
const search=searchIndex(db)
const insert=db.prepare("INSERT INTO cached_mail VALUES(?,'inbox','1',?,?,?,?,0)")
const start=performance.now()
db.exec('BEGIN')
for(let i=0;i<count;i++){
  const title=(i%1000===0?'麒麟适配招标':'产品周报')+' V3.'+(i%10)+' · '+i
  const header=JSON.stringify({title,from:'pm@example.invalid',date:'2026-12-'+String(i%28+1).padStart(2,'0')})
  const body=JSON.stringify({parts:[{body:'已完成本周产品测试，进入客户验收阶段，正在整理下一轮需求。'+(i%1000===0?'离线授权':'')}]})
  insert.run('box'+i%10,String(i),i,header,body)
}
db.exec('COMMIT')
console.log({count,insertMs:Math.round(performance.now()-start)})
for(const [term,expected] of [['麒麟',100],['适配 离线',100],['周报',200],['不存在',0],['客',200]]){
  const times=[]
  for(let n=0;n<12;n++){
    const t=performance.now()
    const rows=search({term})
    times.push(performance.now()-t)
    assert.equal(rows.length,expected)
  }
  times.sort((a,b)=>a-b)
  console.log({term,expected,medianMs:((times[5]+times[6])/2).toFixed(1),maxMs:times.at(-1).toFixed(1)})
}
db.close()
