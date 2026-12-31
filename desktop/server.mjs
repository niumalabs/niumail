import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {extname} from 'node:path'
const windows=process.platform==='win32'
const smoke=process.env.NIUMAIL_DB===':memory:'
const fromSource=windows||(smoke&&process.argv.includes('--source-check'))
const {install}=await import(fromSource?'../server/api.js':'./server/api.js')

const types={'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.html':'text/html'}
let api
const server=createServer(async(req,res)=>{
  if(req.headers.host!=='127.0.0.1:'+server.address().port){res.writeHead(403).end();return}
  if(req.url.startsWith('/api/')){
    req.url=req.url.slice(4)
    return api(req,res)
  }
  const path=req.url==='/'?'/index.html':req.url
  if(!/^\/(index\.html|niumail\.svg|assets\/[\w.-]+\.(css|js|svg))$/.test(path)){res.writeHead(404).end();return}
  try{
    const data=await readFile('dist'+path)
    res.writeHead(200,{'Content-Type':types[extname(path)],'Cache-Control':'no-store',
      'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'"})
    res.end(data)
  }catch{res.writeHead(404).end()}
})
const desktop=!windows&&process.env.NIUMAIL_DESKTOP_BRIDGE==='1'
install({
  notify:desktop?count=>console.log('newmail '+count):undefined,
  onWake:desktop?fn=>process.on('SIGUSR2',()=>{
    fn()
    if(smoke)console.log('wake-ok')
  }):undefined,
  useBridge:desktop,
  httpServer:server,
  middlewares:{use(_,handler){api=handler}},
  authorized:windows?undefined:()=>console.log('authorized')
})
server.listen(smoke?0:5179,'127.0.0.1',()=>console.log('ready '+server.address().port))
const parent=process.ppid
setInterval(()=>{if(process.ppid!==parent)process.exit()},3000).unref()
