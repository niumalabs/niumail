<script setup>
import {ref,computed} from 'vue'
import {api} from './local'
import {download} from './workspace'
import {ledgerCsv,invoicesFor,tripsFor} from './ledger'
const props=defineProps(['rows'])
defineEmits(['open'])
const invoices=computed(()=>invoicesFor(props.rows.map(r=>r.m)))
const trips=computed(()=>tripsFor(props.rows.map(r=>r.m)))
const busy=ref(false),note=ref('')
function exportRows(){
  download(new Blob([ledgerCsv(invoices.value)],{type:'text/csv;charset=utf-8'}),'发票明细.csv')
}
async function collect(){
  const rows=invoices.value.filter(row=>row.status==='已识别')
  if(!confirm('读取并导出当前结果中可用的发票附件？仅处理前 50 张，最多 60 MB。不会访问邮件内的下载链接。'))return
  busy.value=true
  try{
    const {default:JSZip}=await import('jszip')
    const zip=new JSZip()
    let count=0,left=60*1024*1024
    for(const {sources,data} of rows.slice(0,50)){
      let found=false
      for(const m of sources){
        if(!m.original&&!m.remote)continue
        try{
          const r=m.original?await api('parse?original=1&name=message.eml',m.original):await api('mail/read',{id:m.remote.id,key:m.remote.key,ids:[m.remote.mid],preview:true})
          for(const [i,file] of (r.files||[]).entries()){
            const ext=file.name.match(/\.(pdf|ofd|xml)$/i)?.[0]
            if(!ext||file.data.length*0.75>left)continue
            zip.file(data.票号+'-'+(i+1)+ext,file.data,{base64:true})
            left-=file.data.length*0.75
            found=true
          }
        }catch{continue}
        if(found){count++;break}
      }
    }
    if(count)download(await zip.generateAsync({type:'blob'}),'发票附件.zip')
    note.value='已整理 '+count+' 张，另有 '+(rows.length-count)+' 张未导出。链接、超限或不可读取的请查看原邮件。'
  }catch{note.value='导出失败，请减少选择范围。'}
  finally{busy.value=false}
}
</script>
<template>
<details v-if="invoices.length" class="ledger">
  <summary>发票明细与导出</summary>
  <div class="tools"><button @click="exportRows">导出明细 CSV</button><button :disabled="busy" @click="collect">{{busy?'正在整理…':'批量下载附件'}}</button></div>
  <small>仅按票号去重，冲突与缺字段需核对。{{note}}</small>
  <div v-for="row in invoices">
    <b>{{row.status}} · {{row.data.开票日}} · {{row.amount?'¥'+row.amount:'金额待核实'}}</b> {{row.data.开票方}}　{{row.data.抬头}}
    <button v-for="m in row.sources" @click="$emit('open',m)">原件 · {{m.title}}</button>
  </div>
</details>
<details v-if="trips.length" class="ledger"><summary>出行安排 · {{trips.length}} 封</summary>
  <button v-for="trip in trips" @click="$emit('open',trip.m)">{{trip.when||'日期待核实'}} · {{trip.m.notes.scene}} · {{trip.summary||trip.m.title}}</button>
  <small>按出发或入住时间排列，请核对改签和取消通知。</small>
</details>
</template>
<style scoped>.ledger{padding:12px 0;overflow-wrap:anywhere}.ledger button{display:block;text-align:left;white-space:normal}.ledger div{margin:10px 0}.ledger summary{cursor:pointer;color:var(--accent)}</style>
