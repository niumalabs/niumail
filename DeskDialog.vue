<script setup>
import {onMounted,ref,watch} from 'vue'
import {X} from 'lucide-vue-next'
import {useDesk} from './useDesk'
import MatterDetail from './MatterDetail.vue'
import DeskPrepare from './DeskPrepare.vue'
import DeskAgenda from './DeskAgenda.vue'
import DeskOptions from './DeskOptions.vue'
const d=useDesk(),modal=ref()
const {popup,selected,message,working}=d
onMounted(()=>modal.value.showModal())
watch(()=>popup.value?.mode,()=>{if(modal.value)modal.value.scrollTop=0},{flush:'post'})
</script>
<template>
<dialog class="deskDialog" ref="modal" :aria-label="({prepare:'确认跟进',detail:'跟进详情',agenda:'会前提纲',settings:'速览设置'})[popup.mode]" @cancel.prevent="!working&&d.close()">
  <button class="close" aria-label="关闭速览窗口" :disabled="working" @click="d.close"><X/></button>
  <p v-if="message" class="risk alertText" role="alert">{{message}}</p>
  <template v-if="popup.mode==='detail'">
    <MatterDetail v-if="selected" :key="selected.id"/>
    <p v-else>来源或跟进项已更新，请从列表重新打开。</p>
  </template>
  <DeskPrepare v-if="popup.mode==='prepare'"/>
  <DeskOptions v-if="popup.mode==='settings'"/>
  <DeskAgenda v-if="popup.mode==='agenda'"/>
</dialog>
</template>
<style>
.deskDialog{width:min(830px,96vw);max-height:min(91vh,980px);padding:28px 30px;line-height:1.6;font-size:14px;min-width:0}
.deskDialog .close{top:13px;right:11px}
.deskDialog h2{line-height:1.42;margin-bottom:8px;color:inherit}
.deskDialog h3{font-size:15px;margin:14px 0 8px}
.deskDialog p{margin:8px 0}
.deskDialog .alertText{position:sticky;top:0;z-index:3;padding:9px 36px 9px 10px;background:var(--surface);border-radius:8px}
.deskDialog small,.deskHint{color:var(--gray);font-size:12px}
.deskDialog button{font-size:13px;padding:7px 10px;gap:5px;min-height:32px}
.deskDialog svg{width:16px;height:16px}
.deskDialog .accent{color:var(--accent);font-weight:550}
.deskDialog .primary{padding:8px 15px}
.deskDialog .bar{display:flex;align-items:center;gap:6px 10px;flex-wrap:wrap;margin:10px 0}
.deskDialog .quiet{padding:3px 0;text-align:left;justify-content:start}
.deskDialog .mark{color:var(--accent);display:inline-flex;font-size:12px;padding:2px 7px;border-radius:5px;background:var(--tint)}
.deskDialog .pane{background:var(--surface);padding:13px 16px;border-radius:10px;margin:12px 0;min-width:0}
.deskDialog .pane h3:first-child{margin-top:0}
.deskDialog .line{padding:11px 0;border-bottom:1px solid var(--line)}
.deskDialog label{display:grid;gap:4px;min-width:0;font-weight:500;font-size:13px;color:inherit}
.deskDialog .inlineCheck{display:flex;align-items:center;gap:6px;font-size:14px;cursor:pointer}
.deskDialog input[type=checkbox]{width:16px;height:16px;flex:none;margin:0}
.deskDialog input:not([type=checkbox]),.deskDialog select,.deskDialog textarea{font:inherit;font-weight:400;border:1px solid var(--line);border-radius:7px;padding:7px 9px;margin:0;min-height:34px;display:block;width:100%;max-width:100%;background-color:Canvas;color:CanvasText}
.dark .deskDialog input:not([type=checkbox]),.dark .deskDialog textarea,.dark .deskDialog select{color:inherit;background:#101a29;color-scheme:dark}
.deskDialog .fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:10px 0}
.deskDialog .fields .wide{grid-column:1/-1}
.deskDialog details{margin:10px 0}
.deskDialog summary{cursor:pointer;font-weight:540;color:var(--text);padding:4px 0}
.deskDialog blockquote{font-size:13px;margin:7px 0;border-left:2px solid var(--mist);padding:2px 10px;white-space:pre-wrap;line-height:1.65}
.deskDialog .eyebrow{margin-right:38px;margin-bottom:4px;font-size:12px;color:var(--gray)}
.deskDialog .pair{display:flex;align-items:baseline;justify-content:space-between;gap:7px;flex-wrap:wrap}
@media(max-width:620px){.deskDialog{padding:19px 15px}.deskDialog h2{font-size:18px}.deskDialog .fields{grid-template-columns:minmax(0,1fr)}.deskDialog .pane{padding:11px}.deskDialog .bar{gap:4px}.deskDialog .primary{margin-left:0}}
</style>
