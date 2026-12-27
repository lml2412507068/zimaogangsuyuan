<script setup>
import { computed } from 'vue';
import { fmtClock } from '../lib/format';

const props = defineProps({
  list: { type: Array, default: () => [] },
  filter: { type: String, default: 'ALL' },
});

const rows = computed(() =>
  (props.list || []).filter((l) => props.filter === 'ALL' || l.node === props.filter)
);
</script>

<template>
  <div v-if="!rows.length" class="empty">暂无日志</div>
  <div v-for="(l, i) in rows" :key="i" class="log-row">
    <span class="lt">{{ fmtClock(new Date(l.t)) }}</span>
    <span class="ln">{{ l.node }}</span>
    <span class="lv" :class="l.level">{{ l.level }}</span>
    <span class="lm">{{ l.msg }}</span>
  </div>
</template>
