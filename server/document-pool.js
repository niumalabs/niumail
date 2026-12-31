import {Worker} from 'node:worker_threads'

const queue=[]
const slots=new Set()
const failure=message=>Object.assign(Error(message),{status:422,public:true})

function startWorker(){
  const worker=new Worker(new URL('./document-worker.js',import.meta.url),{
    env:{},execArgv:[],resourceLimits:{maxOldGenerationSizeMb:256}
  })
  const slot={worker}
  slots.add(slot)
  function stop(reason){
    if(!slots.delete(slot))return
    clearTimeout(slot.timer)
    slot.job?.reject(failure(reason))
    worker.terminate().catch(()=>{})
    processQueue()
  }
  slot.stop=stop
  worker.on('error',()=>stop('附件解析失败，请检查文件大小或格式'))
  worker.on('exit',()=>stop('解析被中断，请重新尝试'))
  worker.on('message',({error,result})=>{
    if(!slots.has(slot))return
    const {reject,resolve}=slot.job
    clearTimeout(slot.timer)
    slot.job=null
    if(error)reject(failure(error))
    else resolve(result)
    worker.unref()
    slot.timer=setTimeout(()=>stop(),15000).unref()
    processQueue()
  })
  return slot
}
function processQueue(){
  while(queue.length){
    let slot=[...slots].find(s=>!s.job)
    if(!slot&&slots.size>=2)return
    const job=queue.shift()
    try{
      slot??=startWorker()
      clearTimeout(slot.timer)
      slot.job=job
      slot.worker.ref()
      slot.timer=setTimeout(()=>slot.stop('附件解析超时，请缩小文件后重试'),job.payload.includeFiles==='review'?120000:45000)
      slot.worker.postMessage(job.payload,[job.payload.bytes.buffer])
    }catch{
      job.reject(failure('无法启动附件解析'))
      slot?.stop('无法启动附件解析')
    }
  }
}
export function parseFile(name,input,includeFiles=false){
  const max=/\.eml$/i.test(name)?32:includeFiles==='review'?16:10
  if(!(input instanceof Uint8Array)||!input.length||input.length>max*1024*1024)return Promise.reject(failure('请选择 '+max+' MB 以内的非空文件'))
  if(queue.length>=12)return Promise.reject(failure('解析队列已满，请稍后重试'))
  return new Promise((resolve,reject)=>{
    queue.push({resolve,reject,payload:{name,bytes:new Uint8Array(input),includeFiles}})
    processQueue()
  })
}
