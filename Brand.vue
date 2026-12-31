<script setup>
import logo from './niumail.svg?raw'
</script>

<template>
  <div class="brand" role="img" aria-label="NiuMail" title="NiuMail · 牛马邮箱">
    <span class="mark" aria-hidden="true" v-html="logo"></span>
    <svg class="wordmark" aria-hidden="true" viewBox="0 0 105 28" fill="none">
      <g stroke="currentColor" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M3 23V5L16 23V5M24 11V23M31 11V18A5 5 0 0 0 41 18V11M41 18V23"/>
        <path d="M92 11V23M100 4V23"/>
        <path stroke="var(--brand)" d="M50 23V5L58 17L66 5V23M85 11V23"/>
        <circle stroke="var(--brand)" cx="78.5" cy="17" r="6.5"/>
      </g>
      <g fill="currentColor">
        <circle cx="24" cy="4.4" r="2.5"/>
        <circle cx="92" cy="4.4" r="2.5"/>
      </g>
    </svg>
  </div>
</template>
