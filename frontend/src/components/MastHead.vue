<script setup>
import { computed } from 'vue';
import { store } from '../lib/store';

const version = computed(() => (store.meta && store.meta.version ? 'v' + store.meta.version : '—'));
const chainId = computed(() => (store.overview && store.overview.chainId) || (store.meta && store.meta.chainId) || '—');
const net = computed(() => (store.overview && store.overview.network) || {});
</script>

<template>
  <div class="masthead">
    <div class="mh-l">
      <h1 class="mh-name">自贸港跨境商品溯源与存证系统</h1>
      <span class="mh-sep"></span>
      <span class="mh-en">FTZ · CROSS-BORDER COMMODITY TRACEABILITY &amp; NOTARY CHAIN</span>
    </div>
    <div class="mh-r">
      <span class="mh-kv"><i>版本</i><b class="mono">{{ version }}</b></span>
      <span class="mh-kv"><i>链标识</i><b class="mono">{{ chainId }}</b></span>
      <span class="mh-kv"><i>联盟节点</i><b class="mono">{{ net.nodesOnline == null ? '—' : net.nodesOnline + ' / ' + net.nodesTotal }}</b></span>
    </div>
  </div>
</template>
