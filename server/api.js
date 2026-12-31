import {installBridge} from './bridge.js'
import {mailService} from './accounts.js'
import { openStore } from './store.js'
import { resolve } from 'node:path'

async function readBody(req,limit){
  const chunks=[]
  let size=0
  for await(const chunk of req){
    size+=chunk.length
    if(size>limit)throw Object.assign(new Error('数据量过大，请分批导入。'),{status:413})
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

export function install(server){
  let store
  const database=()=>store??=openStore(process.env.NIUMAIL_DB||resolve('.niumail/data.sqlite'),process.env.NIUMAIL_DATABASE_PASSWORD,process.env.NIUMAIL_DATABASE_MODE)
  if(server.useBridge)installBridge(database)
  const mail=mailService(process.env,()=>database().sync,server.authorized,server.notify)
  server.onWake?.(()=>mail.wake())
  server.httpServer?.once('close',()=>mail.close())
  server.httpServer?.once('close',()=>store?.close())
  server.middlewares.use('/api',async(req,res)=>{
    const send=(value,status=200)=>{
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'})
      res.end(JSON.stringify(value))
    }
    const host=req.headers.host
    const callback=req.method==='GET'&&req.url.split('?')[0]==='/mail/callback'
    const localHost=/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)
    const sameOrigin=(!req.headers.origin||req.headers.origin==='http://'+host)&&
      (!req.headers['sec-fetch-site']||req.headers['sec-fetch-site']==='same-origin')
    if(!localHost||(!callback&&(!sameOrigin||req.headers['x-niumail']!=='local')))return send({},403)
    try{
      const url=new URL(req.url,'http://localhost')
      if(url.pathname.startsWith('/mail/'))return await mail.handle(req,res,url,readBody,send)
      if(req.method==='POST'&&url.pathname==='/office'){
        const {office}=await import('./export.js')
        return send(await office(JSON.parse(await readBody(req,12*1024*1024))))
      }
      if(req.method==='POST'&&url.pathname==='/library'){
        return send(await database().sync.library.execute(JSON.parse(await readBody(req,128*1024*1024))))
      }
      if(url.pathname==='/work'){
        const work=database().sync.work
        if(req.method==='GET')return send(work.delta(url.searchParams.get('since')))
        if(req.method==='POST')return send(work.change(JSON.parse(await readBody(req,256*1024)),url.searchParams.get('since')))
      }
      if(req.method==='POST'&&url.pathname==='/files'){
        const work=database().sync.work
        if(url.searchParams.has('id'))return send(work.file(url.searchParams.get('id')))
        return send(work.save(Object.fromEntries(url.searchParams),await readBody(req,10*1024*1024),url.searchParams.get('since')))
      }
      if(req.method==='POST'&&url.pathname==='/assistant'){
        const {assistant}=await import('./assistant.js')
        return send(await assistant(JSON.parse(await readBody(req,256*1024))))
      }
      if(url.pathname==='/state'){
        database()
        if(req.method==='GET')return send({...store.read(),encrypted:process.env.NIUMAIL_DATABASE_PASSWORD!==undefined,imap:!!(process.env.NIUMAIL_HOST&&process.env.NIUMAIL_USER&&process.env.NIUMAIL_PASSWORD)})
        if(req.method==='POST')return send(store.write(JSON.parse((await readBody(req,32*1024*1024)).toString())))
      }
      if(req.method==='POST'&&url.pathname==='/parse'){
        const {parseFile}=await import('./document-pool.js')
        const name=url.searchParams.get('name')||''
        const eml=/\.eml$/i.test(name)
        const mode=eml&&url.searchParams.has('format')?'format':eml&&url.searchParams.get('original')==='1'?true:eml&&url.searchParams.get('preview')==='1'?'archive':url.searchParams.get('review')==='1'?'review':false
        return send(await parseFile(name,await readBody(req,(eml?32:mode==='review'?16:10)*1024*1024),mode))
      }
      if(req.method==='POST'&&url.pathname==='/inbox'){
        const {fetchReports}=await import('./inbox.js')
        return send(await fetchReports(process.env))
      }
      send({},404)
    }catch(e){
      send({error:e.status?e.message:'本地服务处理失败，请检查文件格式、数据库或邮箱配置。'},e.status||500)
    }
  })
}
