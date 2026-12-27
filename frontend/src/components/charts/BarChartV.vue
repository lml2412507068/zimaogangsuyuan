<script setup>
import { computed, ref } from 'vue';

/**
 * 纵向柱状图：刻度网格 + 渐变柱体 + 柱顶数值，悬停高亮当前列。
 */
const props = defineProps({
  items: { type: Array, default: () => [] }, // [{ label, value }]
  unit: { type: String, default: '' },
  color: { type: String, default: '#c2a06a' },
});

const W = 620;
const H = 196;
const PL = 32;
const PR = 12;
const PT = 22;
const PB = 26;

const gid = 'bv' + Math.random().toString(36).slice(2, 8);
const hover = ref(-1);

function niceStep(raw) {
  if (raw <= 1) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / pow;
  const mult = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return mult * pow;
}

const model = computed(() => {
  const list = props.items || [];
  const n = Math.max(list.length, 1);
  const innerW = W - PL - PR;
  const innerH = H - PT - PB;
  const baseY = PT + innerH;

  const maxV = Math.max.apply(null, list.map((p) => Number(p.value) || 0).concat([1]));
  /* 计数值不出现小数刻度 */
  const step = Math.max(1, niceStep(maxV / 4));
  const top = step * 4;
  const ticks = [];
  for (let i = 0; i <= 4; i += 1) {
    const v = step * i;
    ticks.push({ v: v, y: PT + innerH - (v / top) * innerH });
  }

  const slot = innerW / n;
  const bw = Math.min(30, Math.max(8, slot * 0.32));
  const bars = list.map((p, i) => {
    const v = Number(p.value) || 0;
    const h = v > 0 ? Math.max(2, (v / top) * innerH) : 0;
    const x = PL + slot * i + (slot - bw) / 2;
    return {
      label: p.label,
      value: v,
      x: x,
      y: baseY - h,
      w: bw,
      h: h,
      cx: x + bw / 2,
      slotX: PL + slot * i,
    };
  });

  return { ticks, bars, baseY, slot };
});
</script>

<template>
  <div class="ch-svg-wrap">
    <svg :viewBox="'0 0 ' + W + ' ' + H" class="ch-svg" @mouseleave="hover = -1">
      <defs>
        <linearGradient :id="gid" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" :stop-color="color" stop-opacity="0.96" />
          <stop offset="100%" :stop-color="color" stop-opacity="0.34" />
        </linearGradient>
      </defs>

      <!-- 刻度网格 -->
      <g v-for="t in model.ticks" :key="t.v">
        <line :x1="PL" :x2="W - PR" :y1="t.y" :y2="t.y" stroke="#272b31" stroke-width="1" />
        <text :x="PL - 7" :y="t.y + 3" text-anchor="end" class="ch-tick">{{ t.v }}</text>
      </g>
      <line :x1="PL" :x2="W - PR" :y1="model.baseY" :y2="model.baseY" stroke="#3a4149" stroke-width="1" />

      <!-- 柱体 -->
      <g v-for="(b, i) in model.bars" :key="i">
        <rect :x="b.x" :y="b.y" :width="b.w" :height="b.h" :rx="b.h > 2 ? 1.5 : 0" :fill="'url(#' + gid + ')'" :opacity="hover >= 0 && hover !== i ? 0.45 : 1" class="ch-vbar" />
        <text :x="b.cx" :y="b.y - 6" text-anchor="middle" class="ch-vval" :class="{ on: hover === i, zero: b.value === 0 }">
          {{ b.value }}{{ unit && b.value > 0 ? unit : '' }}
        </text>
        <text :x="b.cx" :y="H - 8" text-anchor="middle" class="ch-axis" :class="{ on: hover === i }">{{ b.label }}</text>
        <rect
          :x="b.slotX"
          :y="PT - 10"
          :width="model.slot"
          :height="model.baseY - PT + 18"
          fill="transparent"
          @mouseenter="hover = i"
        />
      </g>
    </svg>
  </div>
</template>
