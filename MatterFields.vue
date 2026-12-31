<script setup>
import {roles} from './executive'
defineProps(['form','compact'])
</script>
<template>
<div class="fields">
  <label v-if="!compact" class="wide">议题<input v-model.trim="form.topic" maxlength="200" required></label>
  <label>跟进名称<input v-model.trim="form.label" maxlength="200" required></label>
  <label>我的角色<select v-model="form.role"><option v-for="(name,key) in roles" :key="key" :value="key">{{name}}</option></select></label>
  <label class="wide">要等的结果或核验依据<textarea v-model.trim="form.expected" maxlength="640" rows="2" required/></label>
  <label>负责落实<input v-model.trim="form.owner" placeholder="原文未指明" maxlength="100"></label>
  <label>个人复查日<input type="date" v-model="form.review"></label>
</div>
<details :open="!compact||!!form.request||!!form.plan||!!form.decision">
  <summary>原定时间和决策窗口 {{form.due||''}}</summary>
  <div class="fields">
    <label>时间原话<input v-model.trim="form.due" maxlength="100" placeholder="原文未写明"></label>
    <label>结果约定日<input type="date" v-model="form.dueDay"></label>
    <label>客户要求 {{form.requestRaw}}<input type="date" v-model="form.request"></label>
    <label>内部计划 {{form.planRaw}}<input type="date" v-model="form.plan"></label>
    <label>最迟决策日 {{form.decisionRaw}}<input type="date" v-model="form.decision"></label>
  </div>
  <small>相对日期按原信日期换算。没有明确日期的留空，复查日由本人设置。</small>
</details>
</template>
