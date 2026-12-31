// Executed only by the source-only macOS smoke host, after verifying the
// in-memory database is empty. All transport stays on the host's loopback API.
async () => {
  const work=async body=>{
    const response=await fetch('/api/work',{method:body?'POST':'GET',headers:{'X-Niumail':'local'},body:JSON.stringify(body)})
    if(!response.ok)throw Error('Work API '+response.status)
    return response.json()
  }
  const find=async (select,text='')=>{
    for(let i=0;i<75;i++){
      const row=[...document.querySelectorAll(select)].find(e=>e.textContent.includes(text))
      if(row)return row
      await new Promise(resolve=>setTimeout(resolve,35))
    }
    throw Error('Missing '+select+' '+text)
  }
  const box='b'.repeat(64),mailbox='reader@example.invalid'
  const origin={id:'native-original',box,mailbox,from:'team@example.invalid',folder:'inbox',to:mailbox,title:'服务计划核对',
    date:'2026-03-01',stamp:1,thread:'native-test',messageId:'<1@example.invalid>',start:0}
  const item=[['meeting','会议纪要','研发团队负责专题会议，给出纪要。'],['repro','复现记录','测试团队负责验证虚机偶发故障。']].map(([kind,label,quote])=>
    ({action:'create',kind,label,role:'wait',promised:true,origin:{...origin,quote},expected:label,owner:'研发团队'}))
  await work({op:'matter',item})
  const reply={...origin,id:'native-reply',messageId:'<2@example.invalid>',replyTo:origin.messageId,stamp:2,
    date:'2026-03-02',title:'Re: 服务计划核对',body:'会议纪要已提交。虚机复现记录稍后补。'}
  await work({op:'reconcile',item:{box,messages:[reply]}})
  window.dispatchEvent(new Event('focus'))
  document.querySelector('aside button[aria-label=今日速览]').click()
  const row=await find('.executive .matterLine','服务计划核对')
  if(!row.textContent.includes('1 项有答复')||!row.textContent.includes('1 项待补'))throw Error('Unexpected group summary')
  row.click()
  await find('.deskDialog[open] button','只追问未答的 1 项')
  ;(await find('.deskDialog[open] button','会前提纲')).click()
  ;(await find('.deskDialog[open] button','生成提纲')).click()
  await find('.paperAgenda','会议纪要已提交')
  await find('.paperAgenda','复现记录')
  if(document.querySelectorAll('.agendaEntry').length!==2)throw Error('Incomplete outline')
  ;(await find('.deskDialog[open] button','核对往来与记录意见')).click()
  await find('.deskDialog[open] button','返回本次提纲')
  document.querySelector('.deskDialog[open] .close').click()
  const state=await work()
  if(state.drafts.length||state.matters.length!==2||state.matters.some(t=>t.events.length!==1))throw Error('Unexpected writes')
  await work({op:'matter',item:state.matters.map(t=>({action:'remove',id:t.id,box,revision:t.revision}))})
  return (await work()).matters.length===0
}
