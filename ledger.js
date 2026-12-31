const fields=m=>Object.fromEntries(m.notes.facts.map(f=>[f.kind,f.text]))
export function invoicesFor(items){
  const seen=new Map(),rows=[]
  for(const m of items){
    if(m.notes.scene!=='发票')continue
    const data=fields(m)
    const id=data.票号
    const amount=data.金额?.replaceAll(',','')
    const complete=id&&/^\d+(?:\.\d{1,2})?$/.test(amount||'')
    const old=complete&&seen.get(id)
    if(old){
      old.sources.push(m)
      if(old.data.抬头!==data.抬头||Number(old.amount)!==Number(amount))old.status='冲突'
      continue
    }
    const row={m,sources:[m],data,amount,status:complete?'已识别':'缺字段'}
    if(complete)seen.set(id,row)
    rows.push(row)
  }
  return rows
}
export function ledgerCsv(rows){
  const cell=v=>{
    const text=String(v??'')
    return '"'+(/^\s*[=+@-]|^\d{15}/.test(text)?"'":'')+text.replaceAll('"','""')+'"'
  }
  return '\ufeff'+[['票号','开票日','开票方','抬头','金额','核对','来源封数'],...rows.map(({data,amount,status,sources})=>[data.票号,data.开票日,data.开票方,data.抬头,amount,status,sources.length])].map(row=>row.map(cell).join(',')).join('\r\n')
}
export function tripsFor(items){
  return items.filter(m=>['火车票','航班','酒店'].includes(m.notes.scene)).map(m=>{
    const data=fields(m)
    const when=data.发车||data.起飞||data.入住||''
    const match=when.match(/^(20\d\d)[年./-](\d{1,2})[月./-](\d{1,2})日?\s*(\d{1,2})?:?(\d{2})?/)
    const sort=match?match.slice(1).map(s=>(s||'').padStart(2,'0')).join(''):'z'
    return {m,sort,when,summary:[data.车次,data.区间,data.航班,data.航线,data.酒店,data.离店&&'离店 '+data.离店,data.状态||data.预订].filter(Boolean).join(' · ')}
  }).sort((a,b)=>a.sort.localeCompare(b.sort))
}
