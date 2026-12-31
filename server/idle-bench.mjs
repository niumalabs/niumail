// Deliberately omit GUI, OAuth and network access. This isolates service cost.
import {setTimeout as wait} from 'node:timers/promises'
const {openStore}=await import('./store.js')
const {mailService}=await import('./accounts.js')
const store=openStore(':memory:')
const service=mailService({},()=>store.sync)
store.read()
store.sync.work.delta('')
const ready=performance.now()
await wait(500)
const begin=performance.now(),start=process.cpuUsage()
await wait(5000)
const {user,system}=process.cpuUsage(start)
console.log({
  readyMs:Math.round(ready),rssMiB:(process.memoryUsage().rss/1048576).toFixed(1),
  idleCpuPercent:((user+system)/1000/(performance.now()-begin)*100).toFixed(2)
})
service.close()
store.close()
