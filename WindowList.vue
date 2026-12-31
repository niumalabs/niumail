<script setup lang="ts" generic="T extends {id:string}">
import {computed,ref,shallowReactive,watch,onMounted,onUnmounted} from 'vue'
const props=defineProps<{items:T[]}>()
const view=ref<HTMLElement>()
const top=ref(0),viewport=ref(900)
const sizes=shallowReactive(new Map<string,number>())
const active=computed(()=>props.items.length>80)
const offsets=computed(()=>{
  const y=[0]
  if(active.value)for(const row of props.items)y.push(y[y.length-1]+(sizes.get(row.id)||84))
  return y
})
function at(pixel:number){
  const y=offsets.value
  let lo=0,hi=y.length-1
  while(lo<hi){
    const mid=(lo+hi+1)>>>1
    if(y[mid]<=pixel)lo=mid
    else hi=mid-1
  }
  return lo
}
const start=computed(()=>active.value?Math.max(0,at(top.value)-8):0)
const end=computed(()=>active.value?Math.min(props.items.length,at(top.value+viewport.value)+9):props.items.length)
const visible=computed(()=>props.items.slice(start.value,end.value))
let observer:ResizeObserver
function measure(){
  if(!view.value)return
  top.value=view.value.scrollTop
  viewport.value=view.value.clientHeight||900
}
onMounted(()=>{
  observer=new ResizeObserver(entries=>{
    for(const {target,contentRect} of entries){
      if(target===view.value)measure()
      else if(target instanceof HTMLElement&&target.dataset.row&&contentRect.height)
        sizes.set(target.dataset.row,contentRect.height)
    }
  })
  if(view.value)observer.observe(view.value)
})
const vMeasure={
  mounted(el:HTMLElement){queueMicrotask(()=>{if(el.isConnected)observer?.observe(el)})},
  beforeUnmount(el:HTMLElement){observer?.unobserve(el)}
}
watch(()=>props.items[0]?.id,()=>{
  if(view.value)view.value.scrollTop=0
  top.value=0
  sizes.clear()
})
onUnmounted(()=>observer?.disconnect())
</script>
<template>
  <div ref="view" :class="{windowed:active}" @scroll.passive="measure">
    <div v-if="active" aria-hidden="true" :style="{height:offsets[start]+'px'}"/>
    <div v-for="item in visible" :key="item.id" v-measure :data-row="item.id" class="windowRow"><slot :item="item"/></div>
    <div v-if="active" aria-hidden="true" :style="{height:(offsets[items.length]-offsets[end])+'px'}"/>
  </div>
</template>
<style scoped>
.windowed{max-height:70vh;overflow-y:auto;overscroll-behavior:contain;overflow-anchor:none}
.windowRow{display:flow-root}
</style>
