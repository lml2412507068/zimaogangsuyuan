<script setup>
import { computed } from 'vue';
import { num } from '../lib/format';
import { store } from '../lib/store';

const net = computed(() => (store.overview && store.overview.network) || {});
const recent = computed(() => (store.overview && store.overview.recentBlocks) || []);
const avgMined = computed(() => {
  const list = recent.value.map((b) => b.minedMs).filter((v) => v != null);
  return list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : null;
});
const chainId = computed(() => (store.overview && store.overview.chainId) || (store.meta && store.meta.chainId) || '—');
</script>

<template>
  <footer class="statusbar">
    <div class="sb-l">
      <span class="sb-item" id="sbChain">{{ chainId }}</span>
      <span class="sb-item" id="sbHeight">#{{ net.height == null ? '—' : net.height }}</span>
      <span class="sb-item" id="sbTx">存证 {{ net.txCount == null ? '—' : num(net.txCount) }}</span>
      <span class="sb-item" id="sbNodes">节点 {{ net.nodesOnline == null ? '—' : net.nodesOnline + '/' + net.nodesTotal }}</span>
    </div>
    <div class="sb-r">
      <span class="sb-item" id="sbMined">出块 {{ avgMined == null ? '—' : avgMined + ' ms' }}</span>
      <span
        class="sb-item"
        id="sbConsist"
        :style="{ color: net.consistent ? 'var(--ok)' : 'var(--warn)' }"
      >一致性 {{ net.consistent ? '通过' : '待同步' }}</span>
      <span class="sb-item">PoW · 难度 4</span>
      <span class="sb-item">UTF-8</span>
    </div>
  </footer>
</template>
