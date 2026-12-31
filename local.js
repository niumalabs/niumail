export async function api(path,body,signal=undefined){
  const native=window.webkit?.messageHandlers?.niu
  if(native&&!signal){
    const query=path==='library'&&['search','stats'].includes(body?.op)?body:
      path.startsWith('work?since=')&&body===undefined?{op:'work',since:new URLSearchParams(path.slice(5)).get('since')}:null
    if(query){
      try{
        const value=await native.postMessage({op:'query',query})
        if(value&&typeof value==='object')return value
      }catch{/* An older desktop host or an oversized response uses HTTP. */}
    }
  }
  const response=await fetch('/api/'+path,{
    signal,method:body===undefined?'GET':'POST',
    headers:{'X-Niumail':'local'},
    body:body instanceof Blob?body:JSON.stringify(body)
  })
  if(!response.headers.get('content-type')?.includes('application/json'))throw new Error('请启动 NiuMail 本地服务')
  const data=await response.json()
  if(!response.ok)throw new Error(data.error||'无法访问本地服务')
  return data
}

export async function initialize(){
  const db=await api('state')
  const raw=localStorage.getItem('niumail-v1')
  if(raw && !db.revision){
    const legacy=JSON.parse(raw)
    const {revision}=await api('state',{revision:0,imports:legacy.imports||[],subscriptions:[]})
    Object.assign(db,{imports:legacy.imports||[],revision})
  }
  db.mailStatus=await api('mail/status',{})
  return db
}
