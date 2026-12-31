<script setup>
import {ref} from 'vue'
import {api} from './local'
const props=defineProps({html:String,original:Blob})
const local=ref(''),status=ref('')
async function showOriginal(){
  status.value='正在读取排版…'
  try{
    const result=await api('parse?name=message.eml&format=1',props.original)
    local.value=result.parts[0].html
    status.value=local.value?'':'此信没有可展示的 HTML 排版。'
  }catch(e){status.value=e.message}
}
const show=ref(false)
const prefix='<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\';img-src data:;style-src \'unsafe-inline\';base-uri \'none\';form-action \'none\'"><style>body{font:15px/1.65 system-ui;color:#182941;overflow-wrap:anywhere}img{max-width:100%}table{border-collapse:collapse}td,th{padding:5px;border:1px solid #ccd6e4}th{background:#eef4fb}pre{white-space:pre-wrap}</style>'
</script>
<template>
<button class="source" v-if="original&&!local&&!status" @click="showOriginal">读取原信排版</button>
<small v-if="status">{{status}}</small>
<details v-if="html||local" :open="!!local" @toggle="show=$event.target.open"><summary>查看排版与内嵌图片 · 已拦截外部内容</summary>
<iframe v-if="show" sandbox="" referrerpolicy="no-referrer" title="邮件排版" :srcdoc="prefix+(html||local)"/>
</details>
</template>
<style scoped>iframe{border:0;width:100%;height:48vh;background:white}summary{cursor:pointer;color:var(--accent);font-size:13px;padding:8px 0}</style>
