<script setup>
import { computed } from 'vue';

/**
 * 环形达成率：圆环进度 + 圆心百分比 + 图例说明。
 */
const props = defineProps({
  percent: { type: Number, default: 0 }, // 0 - 100
  color: { type: String, default: '#63b58c' },
  centerLabel: { type: String, default: '确认率' },
  legend: { type: String, default: '' },
  sub: { type: String, default: '' },
});

const R = 56;
const SW = 10;
const C = 2 * Math.PI * R;

const pct = computed(() => Math.max(0, Math.min(100, Math.round(Number(props.percent) || 0))));
const dash = computed(() => ((pct.value / 100) * C).toFixed(2) + ' ' + C.toFixed(2));
</script>

<template>
  <div class="ch-ring-wrap">
    <div class="ch-ring">
      <svg viewBox="0 0 150 150" class="ch-ring-svg" role="img" :aria-label="centerLabel + ' ' + pct + '%'">
        <circle cx="75" cy="75" :r="R - SW / 2 - 2" :fill="color" opacity="0.07" />
        <circle cx="75" cy="75" :r="R" fill="none" stroke="#252a30" :stroke-width="SW" />
        <circle
          cx="75"
          cy="75"
          :r="R"
          fill="none"
          :stroke="color"
          :stroke-width="SW"
          :stroke-dasharray="dash"
          stroke-linecap="round"
          transform="rotate(-90 75 75)"
          class="ch-ring-arc"
        />
      </svg>
      <div class="ch-ring-c">
        <b :style="{ color: color }">{{ pct }}<small>%</small></b>
        <span>{{ centerLabel }}</span>
      </div>
    </div>
    <div v-if="legend" class="ch-ring-legend">
      <i :style="{ background: color }"></i>
      <span>{{ legend }}</span>
    </div>
    <div v-if="sub" class="ch-ring-sub">{{ sub }}</div>
  </div>
</template>
