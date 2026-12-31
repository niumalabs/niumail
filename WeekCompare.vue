<script setup>
import {computed,ref} from 'vue'
import {compareWeeks} from './weekly'
const props=defineProps(['ranges','current','previous'])
defineEmits(['open'])
const bothOnly=ref(false)
function stats(items){
  return {items,reports:new Set(items.map(i=>i.mail.id)).size,risks:items.filter(c=>c.risk).length}
}
const groups=computed(()=>compareWeeks(props.current,props.previous))
const paired=computed(()=>groups.value.filter(g=>g.before.length&&g.items.length))
const displayed=computed(()=>(bothOnly.value?paired.value:groups.value).map(g=>({
  ...g,weeks:[stats(g.before),stats(g.items)]
})))
</script>
<template>
<section class="comparison">
  <div class="caption">
    <label><input type="checkbox" v-model="bothOnly">只看两周都有进展的产品线（{{paired.length}}）</label>
    <span>按周报日期对照，点击条目查看原文。</span>
  </div>
  <p v-if="groups.length&&!displayed.length" class="muted">没有同时匹配两周的产品线。取消勾选即可查看单周记录。</p>
  <section v-for="g in displayed" :key="g.key" class="line">
    <h2>{{g.product}} <span class="muted">{{g.mailbox||'本地导入'}}</span></h2>
    <div class="pair">
      <section v-for="({items,reports,risks},index) in g.weeks" :key="index" class="week">
        <h3>{{index?'所选周':'前一周'}} <span>{{ranges[1-index].label}}</span></h3>
        <p v-if="!items.length" class="muted">当前筛选下无匹配进展</p>
        <template v-else>
          <p class="muted">{{reports}} 份周报，{{items.length}} 项变化<span v-if="risks" class="risk">，{{risks}} 项交付风险</span></p>
          <button v-for="(c,i) in items" :key="i" @click="$emit('open',c.mail,c)">
            <em :class="{ok:c.stage==='已发布',risk:c.risk}">{{c.stage}}</em>
            <span>{{c.text}}<small v-if="reports>1">{{c.mail.date}}　{{c.mail.sourceName||c.mail.title}}</small></span>
          </button>
        </template>
      </section>
    </div>
  </section>
</section>
</template>
<style scoped>
.comparison{overflow-wrap:anywhere}
.caption{display:flex;justify-content:space-between;gap:4px 18px;flex-wrap:wrap;color:var(--gray);font-size:13px;margin-top:16px}
label{display:flex;gap:5px;align-items:center}
.line{padding:22px 0;border-bottom:1px solid var(--line)}
.line h2{font-size:18px;margin:0 0 12px}
h2 span{margin-left:6px}
.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:22px}
.week{padding:14px 18px;border:1px solid var(--line);border-radius:12px}
.week:last-child{background:var(--surface);border-color:var(--tint)}
h3{margin:0;font-size:15px}
.week:last-child h3{color:var(--accent)}
h3 span{font-size:13px;margin-left:8px;font-weight:400}
p{margin:5px 0 10px}
button{padding:10px 0;border-radius:0;width:100%;text-align:left;align-items:baseline;justify-content:start;font-size:14px;line-height:1.75}
button+button{border-top:1px solid var(--line)}
button:hover{color:var(--accent);background:var(--tint)}
small{display:block;font-size:12px;color:var(--gray)}
em{flex:none}
@container workspace (max-width:690px){.pair{grid-template-columns:100%;gap:10px}.week:last-child{order:-1}.week{padding:12px}}
</style>
