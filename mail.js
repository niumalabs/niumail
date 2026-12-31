export function dateKey(d=new Date()){
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
}
export function weekStart(day){
  const d=new Date(day+'T12:00')
  d.setDate(d.getDate()-(d.getDay()+6)%7)
  return dateKey(d)
}
export const stages=['待核实','已发布','计划中','开发中','测试中','延期','已取消']
export function changes(mails,start,end){
  return mails.filter(m=>m.date>=start&&m.date<=end)
    .flatMap(mail=>(mail.items||[]).map(item=>({...item,mail})))
}
