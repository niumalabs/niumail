<script setup>
import {computed,ref,onUnmounted} from 'vue'
import {deskMeasures} from './trial'
import {trialClock as clock,pauseTrial,finishTrial} from './trialClock'
const emit=defineEmits(['review'])
const label=computed(()=>{
  const key=clock.field.slice(0,-3)
  const system=clock.field==='original'||clock.field.endsWith('Old')?'原邮箱':'工作台'
  return [system,deskMeasures[key]].filter(Boolean).join(' · ')
})
const now=ref(Date.now())
const timer=setInterval(()=>{now.value=Date.now()},500)
const seconds=computed(()=>Math.floor((clock.elapsed+(clock.start?Math.max(0,now.value-clock.start):0))/1000))
function stop(cancel){
  finishTrial(cancel)
  emit('review')
}
onUnmounted(()=>clearInterval(timer))
</script>
<template>
<div class="stopwatch">
  <strong>{{label}} · {{Math.floor(seconds/60)}}:{{String(seconds%60).padStart(2,'0')}}</strong>
  <button @click="clock.start?pauseTrial():clock.start=Date.now()">{{clock.start?'暂停':'继续'}}</button>
  <button @click="stop(false)">结束并核对</button>
  <button @click="stop(true)">放弃</button>
</div>
</template>
<style scoped>
.stopwatch{position:fixed;z-index:12;bottom:18px;right:16px;max-width:calc(100vw - 32px);padding:6px 10px;display:flex;align-items:center;flex-wrap:wrap;gap:6px;background:var(--brand);color:white;box-shadow:0 4px 16px #16294b33;border-radius:12px;font-size:13px;font-variant-numeric:tabular-nums}
.stopwatch button{font-size:13px;padding:7px 6px;color:white;border-radius:6px}
.stopwatch button:hover{background:#ffffff26}
</style>
