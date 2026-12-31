import {currentText} from './insights.js'
export const presets=['产品简报','产品知识库','产品时间线','开源动态']
export const layouts=['邮件列表',...presets]
const reserved=['今日速览','主题查阅','今日关注','我的邮箱','添加邮箱','全部邮件','待处理','等回复','稍后再看','我的收藏','全局搜索','分类规则','附件中心','模型设置','偏好与数据']

export function defaultCenter(){
  return {title:'关注主题',version:0,entries:presets.map(name=>({id:name,name,layout:name,visible:true}))}
}

export function validateCenter(data){
  const title=String(data?.title||'').trim()
  if(!title||title.length>16)throw Error('分组名称请填写 1 到 16 个字')
  if(!Array.isArray(data.entries)||data.entries.length>64)throw Error('最多可设置 64 个栏目')
  const ids=new Set(),names=new Set(reserved)
  const entries=data.entries.map(item=>{
    const {id,layout}=item
    const name=String(item.name||'').trim()
    if(!name||name.length>24)throw Error('栏目名称请填写 1 到 24 个字')
    if(names.has(name.toLowerCase()))throw Error('栏目名称重复，请修改「'+name+'」')
    names.add(name.toLowerCase())
    if(ids.has(id)||!layouts.includes(layout))throw Error('栏目配置无效')
    ids.add(id)
    const visible=item.visible!==false
    if(presets.includes(id)){
      if(layout!==id)throw Error('默认栏目的视图类型不可改变')
      return {id,name,layout,visible}
    }
    if(typeof id!=='string'||!/^topic-[a-f0-9-]{36}$/.test(id))throw Error('栏目编号无效')
    const field=k=>String(item[k]||'').trim()
    const terms=field('terms'),sender=field('sender'),mailbox=field('mailbox')
    const exclude=field('exclude')
    const fields=['动作','团队动作','时限','进度','变化','风险'].filter(v=>Array.isArray(item.fields)&&item.fields.includes(v))
    if([terms,sender,mailbox,exclude].some(v=>v.length>254))throw Error('筛选条件过长')
    const collect=item.collect===true&&layout==='邮件列表'
    if(collect&&!terms&&!sender)throw Error('自动收集需要填写发件人或关键词')
    return {id,name,layout,visible,terms,sender,mailbox,any:item.any===true,collect,...(exclude?{exclude}:{}),...(fields.length?{fields}:{})}
  })
  if(!presets.every(id=>ids.has(id)))throw Error('默认栏目可以隐藏，不能删除')
  return {title,entries}
}

export function matchesMailbox(entry,mailbox){
  return !entry.mailbox||entry.mailbox.toLowerCase()===(mailbox||'').toLowerCase()
}
export function matchesEntryFilter(entry,m){
  if(!matchesMailbox(entry,m.mailbox))return false
  if(entry.sender&&!(m.from||'').toLowerCase().includes(entry.sender.toLowerCase()))return false
  if(!entry.terms&&!entry.exclude)return true
  const text=[m.title,m.notes?.fresh??currentText(m.body||''),m.product,m.sourceName,...(m.tags||[]),...(m.items||[]).map(i=>i.text)].join(' ').toLowerCase()
  if(entry.exclude?.toLowerCase().split(/[,，\s]+/).some(t=>t&&text.includes(t)))return false
  if(!entry.terms)return true
  const terms=entry.terms.toLowerCase().split(/[,，\s]+/).filter(Boolean)
  return terms.length>0&&(entry.any?terms.some(t=>text.includes(t)):terms.every(t=>text.includes(t)))
}

// Templates contain filters only. They may not silently activate collection on
// the destination machine or override a concurrent local edit.
export function importCenter(raw,version){
  const input=JSON.parse(raw)
  if(input?.format!=='NiuMail-Center-1')throw Error('请选择 NiuMail 栏目模板')
  const config=validateCenter(input.center)
  return {...config,version,entries:config.entries.map(entry=>({...entry,collect:false}))}
}
