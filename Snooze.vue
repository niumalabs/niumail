<script setup>
import {ref,computed} from 'vue'
import {dateKey} from './mail'
const props=defineProps(['until','now'])
const emit=defineEmits(['set'])
const custom=ref(''),box=ref()
const date=d=>dateKey(d)+'T'+d.toTimeString().slice(0,5)
const presets=computed(()=>{
  const tomorrow=new Date(props.now)
  tomorrow.setDate(tomorrow.getDate()+1)
  tomorrow.setHours(9,0,0,0)
  const monday=new Date(tomorrow)
  monday.setDate(monday.getDate()+(8-monday.getDay())%7)
  return [['一小时后',props.now+3600000],['明早 9 点',+tomorrow],['下周一',+monday]]
})
function set(t){
  if(t&&t<=Date.now())return
  emit('set',t)
  box.value.open=false
}
</script>
<template>
<details ref="box">
  <summary>稍后再看{{until>now?' · '+new Date(until).toLocaleString():''}}</summary>
  <div class="actions">
    <button v-for="[name,t] in presets" @click="set(t)">{{name}}</button>
    <button v-if="until>now" @click="set(0)">立即恢复</button>
    <input aria-label="自定义返回时间" type="datetime-local" v-model="custom" :min="date(new Date(now))">
    <button :disabled="!(Date.parse(custom)>now)" @click="set(Date.parse(custom))">设定时间</button>
  </div>
</details>
</template>
<style scoped>details{margin:15px 0;color:var(--accent)}summary{cursor:pointer}input{max-width:100%}</style>
