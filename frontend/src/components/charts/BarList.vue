<script setup>
import { computed, ref } from 'vue';

/**
 * 横向条形分布：左侧分类、条体长度映射数值、条尾数值与占比。
 * color: gold（环节）/ blue（批次状态）
 */
const props = defineProps({
  items: { type: Array, default: () => [] }, // [{ key, label, value, pct? }]
  color: { type: String, default: 'gold' },
  unit: { type: String, default: '' },
  showPct: { type: Boolean, default: true },
});

const hover = ref('');

const rows = computed(() => {
  const list = props.items || [];
  const max = Math.max.apply(null, list.map((it) => Number(it.value) || 0).concat([1]));
  const sum = list.reduce((a, b) => a + (Number(b.value) || 0), 0) || 1;
  return list.map((it, i) => {
    const value = Number(it.value) || 0;
    return {
      key: it.key != null ? it.key : i,
      label: it.label,
      value: value,
      pct: it.pct != null ? it.pct : Math.round((value / sum) * 100),
      /* 最长条占 82%，给条尾数字留出位置 */
      width: value > 0 ? Math.max(1.6, (value / max) * 82) : 0,
    };
  });
});
</script>

<template>
  <div class="ch-hb" :class="'ch-hb-' + color">
    <div
      v-for="r in rows"
      :key="r.key"
      class="ch-hb-row"
      :class="{ on: hover === r.key }"
      @mouseenter="hover = r.key"
      @mouseleave="hover = ''"
    >
      <span class="ch-hb-l" :title="r.label">{{ r.label }}</span>
      <span class="ch-hb-zone">
        <span class="ch-hb-fill" :style="{ width: r.width + '%' }"></span>
        <span class="ch-hb-v">{{ r.value }}<small v-if="unit">{{ unit }}</small></span>
      </span>
      <span v-if="showPct" class="ch-hb-p">{{ r.pct }}%</span>
    </div>
    <div v-if="!rows.length" class="empty">暂无数据</div>
  </div>
</template>
