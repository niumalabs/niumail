import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {trialSummary,benchmark} from './trial.js'

test('对照天数不累加重复日期、断档、无效数据或未来日期',()=>{
  const row={reviewed:10,missed:1,falseAlerts:0,original:20,actual:12}
  const days=['2024-02-28','2024-02-29','2024-02-30','2024-03-01','2024-03-01','2024-03-03','2024-03-05'].map(day=>({...row,day}))
  days.push({...row,day:'2024-03-02',missed:11})
  assert.deepEqual(trialSummary(days,'2024-03-04'),{longest:3,missed:4,falseAlerts:0,saved:32,reviewed:40})
  const week=Array.from({length:7},(_,i)=>({...row,day:'2024-03-0'+(i+1)}))
  assert.equal(trialSummary(week,'2024-03-07').longest,7)
})
test('两周模拟标注逐条对照，未核准发布和误提示分开统计',()=>{
  const reports=JSON.parse(readFileSync(new URL('./demo/labels.json',import.meta.url)))
  const result=benchmark(reports)
  assert.equal(result.weeks,2)
  assert.equal(result.matched,5)
  assert.deepEqual(result.issues,[])
  assert.throws(()=>benchmark([...reports,reports[0]]))
  const row={date:'2024-02-02',format:'文本',body:'V3.0 已正式发布。其它事项',labels:[{quote:'V3.0',stage:'计划中'}]}
  assert.equal(benchmark([row]).falseRelease,1)
  row.labels[0].stage='已发布'
  assert.equal(benchmark([row]).unverified,1)
  assert.equal(benchmark([row]).extra,1)
  row.labels[0].quote='找不到的来源'
  assert.throws(()=>benchmark([row]))
})

test('领导速览计时逐项核对、错误分开计数且兼容历史试用记录',async()=>{
  const {deskTimers,deskMistakes,validDeskReview,deskReviewSummary,makeTrialClock}=await import('./trial.js')
  const {dateKey}=await import('./mail.js')
  const {startTrial,trialClock,pauseTrial,finishTrial}=makeTrialClock()
  const row={day:dateKey(),compareDesk:true,reviewed:1,missed:0,falseAlerts:0,original:5,actual:1,
    ...Object.fromEntries(deskTimers.map(k=>[k,30])),...Object.fromEntries(Object.keys(deskMistakes).map(k=>[k,0]))}
  assert.equal(validDeskReview(row),true)
  assert.equal(validDeskReview({...row,agendaOld:0}),false)
  assert.equal(validDeskReview({...row,wrongClose:-1}),false)
  startTrial('decideNew',row)
  pauseTrial(trialClock.start+15500)
  finishTrial()
  assert.equal(trialClock.draft.decideNew,16)
  const summary=deskReviewSummary([trialClock.draft,{...row,compareDesk:false}])
  assert.equal(summary.days,1)
  assert.equal(summary.measurements[0].actual,16)
  assert.equal(summary.mistakes.unsafeCopy,0)
})
