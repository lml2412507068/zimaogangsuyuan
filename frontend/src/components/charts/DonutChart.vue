<script setup>
import { computed, ref } from 'vue';

/**
 * 环形占比图：左侧圆环 + 右侧图例。
 * 悬停扇区或图例行时，圆心切换为该分类的数值与名称。
 */
const props = defineProps({
  items: { type: Array, default: () => [] }, // [{ label, value, color? }]
  centerLabel: { type: String, default: '合计' },
});

const PALETTE = ['#c2a06a', '#7ea8c9', '#63b58c', '#a58fc2', '#cf8a5e', '#5fa9a3', '#c9776e', '#8a94a3'];

const R = 50;
const C = 2 * Math.PI * R;
const GAP = 2.2;

const hover = ref(-1);

const segs = computed(() => {
  const rows = props.items.filter((it) => Number(it.value) > 0);
  const sum = rows.reduce((a, b) => a + Number(b.value), 0);
  if (!sum) return [];
  let acc = 0;
  return rows.map((it, i) => {
    const value = Number(it.value);
    const frac = value / sum;
    const len = Math.max(frac * C - GAP, 0.6);
    const seg = {
      label: it.label,
      value: value,
      pct: Math.round(frac * 1000) / 10,
      color: it.color || PALETTE[i % PALETTE.length],
      dash: len.toFixed(2) + ' ' + (C - len).toFixed(2),
      offset: (-acc * C).toFixed(2),
    };
    acc += frac;
    return seg;
  });
});

const total = computed(() => props.items.reduce((a, b) => a + Number(b.value || 0), 0));
const focus = computed(() => (hover.value >= 0 ? segs.value[hover.value] : null));
</script>

<template>
  <div class="ch-donut-wrap">
    <div class="ch-donut">
      <svg viewBox="0 0 132 132" class="ch-donut-svg" role="img" aria-label="占比分布">
        <circle cx="66" cy="66" :r="R" fill="none" stroke="#252a30" stroke-width="15" />
        <g transform="rotate(-90 66 66)">
          <circle
            v-for="(s, i) in segs"
            :key="s.label"
            cx="66"
            cy="66"
            :r="R"
            fill="none"
            :stroke="s.color"
            :stroke-width="hover === i ? 18 : 15"
            :stroke-dasharray="s.dash"
            :stroke-dashoffset="s.offset"
            :opacity="hover >= 0 && hover !== i ? 0.3 : 1"
            class="ch-donut-seg"
            @mouseenter="hover = i"
            @mouseleave="hover = -1"
          >
            <title>{{ s.label }}：{{ s.value }} 笔（{{ s.pct }}%）</title>
          </circle>
        </g>
      </svg>
      <div class="ch-donut-c">
        <b>{{ focus ? focus.value : total }}</b>
        <span>{{ focus ? focus.label : centerLabel }}</span>
      </div>
    </div>
    <div class="ch-donut-legend">
      <button
        v-for="(s, i) in segs"
        :key="s.label"
        type="button"
        class="ch-lg"
        :class="{ on: hover === i }"
        @mouseenter="hover = i"
        @mouseleave="hover = -1"
        @focus="hover = i"
        @blur="hover = -1"
      >
        <i :style="{ background: s.color }"></i>
        <span class="ch-lg-l">{{ s.label }}</span>
        <b class="ch-lg-v">{{ s.value }}</b>
        <em class="ch-lg-p">{{ s.pct }}%</em>
      </button>
      <div v-if="!segs.length" class="empty">暂无数据</div>
    </div>
  </div>
</template>
