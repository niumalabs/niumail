<script setup>
import {computed,ref,onUnmounted} from 'vue'
import {api} from './local'
import {decode} from './workflow'
const props=defineProps(['files'])
const extra=computed(()=>(props.files||[]).filter(f=>/\.(?:png|jpe?g|heic|heif|webp|pdf|zip)$/i.test(f.name)))
const results=ref({}),loading=ref(null)
const abort=new AbortController()
onUnmounted(()=>abort.abort())
async function inspect(file,index){
  loading.value=index
  try{
    results.value[index]=await api('parse?review=1&name='+encodeURIComponent(file.name),decode(file.data),abort.signal)
  }catch(e){results.value[index]={warnings:[e.message]}}
  finally{loading.value=null}
}
</script>
<template>
<section v-if="extra.length">
  <p class="muted">本机临时读取，结果不写入正文。图片识别和图中文字请对照原件核实。</p>
  <div v-for="(file,i) in extra" :key="i">
    <button v-if="!results[i]?.parts" class="source" :disabled="loading!==null" @click="inspect(file,i)">
      {{loading===i?'读取中…':/\.zip$/i.test(file.name)?'读取压缩包内文档':/\.pdf$/i.test(file.name)?'识别扫描页（最多 6 页）':'识别图片文字'}} · {{file.name}}
    </button>
    <p v-for="w in results[i]?.warnings" class="muted">{{w}}</p>
    <details class="attachmentText" v-for="(part,k) in results[i]?.parts" :key="k">
      <summary>{{part.method}} · {{part.sourceName}}</summary><pre>{{part.body}}</pre>
    </details>
  </div>
</section>
</template>
