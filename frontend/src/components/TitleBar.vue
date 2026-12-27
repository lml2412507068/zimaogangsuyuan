<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { fmtClock } from '../lib/format';
import { store } from '../lib/store';

const route = useRoute();
const clock = ref(fmtClock(new Date()));
let timer = null;

onMounted(() => {
  timer = setInterval(() => {
    clock.value = fmtClock(new Date());
  }, 1000);
});
onBeforeUnmount(() => clearInterval(timer));

const net = computed(() => (store.overview && store.overview.network) || {});
const online = computed(() => Boolean(store.overview && store.overview.online));
const crumb = computed(() => (route.meta && route.meta.crumb) || ['监管业务', '运行总览']);
</script>

<template>
  <header class="titlebar">
    <div class="tb-brand">
      <svg class="tb-mark" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M6.4 9.6 4.9 11.1a2.3 2.3 0 0 1-3.2-3.2l1.9-1.9a2.3 2.3 0 0 1 3.2 0" />
        <path d="M9.6 6.4 11.1 4.9a2.3 2.3 0 0 1 3.2 3.2l-1.9 1.9a2.3 2.3 0 0 1-3.2 0" />
        <path d="M5.8 10.2 10.2 5.8" />
      </svg>
      <span class="tb-name">FTZ-TRACE</span>
      <span class="tb-tag">监管端</span>
    </div>

    <div class="tb-mid">
      <span class="crumb" id="crumb">
        <span class="muted">{{ crumb[0] }}</span><span class="sep">/</span><strong>{{ crumb[1] }}</strong>
      </span>
    </div>

    <div class="tb-right">
      <span class="net-pill" id="netPill" :class="{ bad: !online }">
        <i></i>
        <span v-if="online">网络 {{ net.nodesOnline }}/{{ net.nodesTotal }}</span>
        <span v-else>网络不可用</span>
      </span>
      <span class="top-meta mono" id="topHeight">高度 #{{ net.height == null ? '—' : net.height }}</span>
      <span class="top-meta mono" id="topClock">{{ clock }}</span>
      <span class="v-sep"></span>
      <span class="user"><span class="avatar">王</span><span>wanght</span><span class="user-org">洋浦海关</span></span>
    </div>
  </header>
</template>
