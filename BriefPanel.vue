<script setup>
import {ref} from 'vue'
import {ArrowRight,TriangleAlert,Tags,PackageCheck,Layers,ChevronDown,ChevronRight} from 'lucide-vue-next'
import Horizon from './Horizon.vue'

defineProps(['briefName','summary','digest','home','released','risks','products','period'])
defineEmits(['open','brief','import'])
const icons={'交付风险':TriangleAlert,'报价关注':Tags,'已发布':PackageCheck,'方案关注':Layers}
const expanded=ref(false)
</script>
<template>
<section class="panel" :class="{expanded,weeklyHome:home}">
  <div class="hero">
    <Horizon/>
    <h2>{{home?'本周'+briefName:'售前速览'}}</h2>
    <p v-if="summary.length">{{products}} 条产品线 · {{summary.length}} 项变化</p>
    <p v-else>本周还没有已核对的进展</p>
    <button v-if="home" class="compactLink" @click="$emit('brief','')">查看简报 <ArrowRight/></button>
  </div>
  <template v-if="summary.length">
    <div v-if="home" class="counts">
      <button :disabled="!released" @click="$emit('brief','已发布')"><PackageCheck/>已发布 <strong>{{released}}</strong></button>
      <button :disabled="!risks" @click="$emit('brief','交付风险')"><TriangleAlert/>交付风险 <strong>{{risks}}</strong></button>
    </div>
    <button v-if="digest.length" class="toggle" :aria-expanded="expanded" @click="expanded=!expanded">{{expanded?'收起重点':'展开重点'}}<ChevronDown/></button>
    <div v-if="digest.length" class="digest">
      <button v-for="c in digest" :key="c.label" @click="$emit('open',c.mail,c)">
        <span class="tag" :class="{risk:c.risk,release:c.label==='已发布'}">
          <component :is="icons[c.label]"/>{{c.label}}
        </span>
        <span class="product">{{c.mail.product}}</span><ChevronRight/>
        <span class="quote">{{c.stage===c.label?'':c.stage+'，'}}{{c.text}}</span>
      </button>
    </div>
    <button class="full" v-if="home" @click="$emit('brief','')">查看完整简报 <ArrowRight/></button>
  </template>
  <button class="full" v-else @click="$emit('import')">导入产品周报 <ArrowRight/></button>
</section>
</template>
<style scoped>
.panel{border:1px solid var(--line);border-radius:16px;overflow:hidden;align-self:start;min-width:0;box-shadow:0 4px 18px #23396306}
.hero{position:relative;isolation:isolate;background:linear-gradient(155deg,var(--tint),var(--sky));padding:20px 21px;color:var(--ink);height:166px;overflow:hidden}
.horizon{position:absolute;right:0;bottom:0;width:100%;height:auto;z-index:-1}
.hero h2{font-size:20px;letter-spacing:-.3px}
.hero p{font-size:13px;margin-top:2px;color:var(--text)}
.counts{display:flex;border-bottom:1px solid var(--line);padding:13px 0}
.counts button{font-size:13px;flex:1;gap:6px;color:var(--gray);padding:3px 0;border-radius:0}
.counts button+button{border-left:1px solid var(--line)}
.counts strong{font-size:16px;color:var(--ink)}
.counts svg,.tag svg,.full svg,.compactLink svg,.toggle svg{width:16px;height:16px}
.counts button:first-child svg{color:#108068}
.counts button+button svg{color:#d36227}
.digest{padding:0 17px}
.digest button{display:grid;grid-template-columns:auto minmax(0,1fr) auto 14px;gap:6px 8px;width:100%;padding:16px 4px;text-align:left;font-size:13px;border-radius:0}
.digest button+button{border-top:1px solid var(--line)}
.digest button>svg{color:var(--gray);grid-column:4;width:14px;height:14px}
.tag{display:flex;align-items:center;gap:6px;font-weight:600;color:var(--accent)}
.tag.risk{color:#ba471b}.tag.release{color:#09795e}
.product{white-space:nowrap;text-overflow:ellipsis;overflow:hidden;color:var(--gray)}

.quote{grid-column:1/-1;overflow-wrap:anywhere;font-size:14px;line-height:1.65;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.full,.toggle,.compactLink{width:100%;color:var(--accent);font-size:14px;font-weight:500;border-radius:0;border-top:1px solid var(--line);padding:14px}
.toggle,.compactLink{display:none}
@container workspace (max-width:819px){
  .hero{height:auto;padding:15px 18px;min-height:96px}
  .hero h2{font-size:18px}
  .horizon{height:100%;width:auto;mask-image:linear-gradient(90deg,transparent,black 42%)}
  .toggle{display:flex;border:0;font-size:13px;padding:10px}
  .expanded .toggle svg{transform:rotate(180deg)}
  .panel:not(.expanded) .digest,.panel:has(.compactLink) .full,.counts{display:none}
  .compactLink{display:flex;width:max-content;padding:0;margin-top:8px;border:0;font-size:13px}
}
@container workspace (max-width:420px){.horizon{height:76%}}
</style>
