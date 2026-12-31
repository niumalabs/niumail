import {createInterface} from 'node:readline'

// The desktop pipe only serves idempotent reads. Authentication, mutation,
// large payloads and user downloads continue to use the normal local API.
export async function bridgeQuery(store,query){
  if(query.op==='work'&&typeof query.since==='string'&&query.since.length<128)return store.work.delta(query.since)
  if(query.op==='stats'||query.op==='search')return store.library.execute(query)
  throw Error('不支持的桌面查询')
}
export function installBridge(database,input=process.stdin,output=process.stdout){
  const lines=createInterface({input,crlfDelay:Infinity})
  lines.on('line',async line=>{
    if(line.length>32768)return
    const [id,encoded]=line.split(' ')
    if(!/^[A-Fa-f0-9-]{36}$/.test(id))return
    let reply='-'
    try{
      const data=JSON.parse(Buffer.from(encoded,'base64'))
      const result=JSON.stringify(await bridgeQuery(database().sync,data))
      if(Buffer.byteLength(result)<512*1024)reply=Buffer.from(result).toString('base64')
    }catch{/* read-only fallback through the normal API */}
    output.write('query '+id+' '+reply+'\n')
  })
  return lines
}
