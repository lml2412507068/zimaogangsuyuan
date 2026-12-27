<script setup>
import { computed, ref } from 'vue';

/**
 * 面积趋势图：平滑曲线 + 渐变填充 + 刻度网格，悬停显示十字参考线与数值。
 */
const props = defineProps({
  points: { type: Array, default: () => [] }, // [{ label, value }]
  unit: { type: String, default: '' },
  color: { type: String, default: '#c2a06a' },
});

const W = 620;
const H = 196;
const PL = 34;
const PR = 14;
const PT = 14;
const PB = 26;

const gid = 'ta' + Math.random().toString(36).slice(2, 8);
const hover = ref(-1);

function niceStep(raw) {
  if (raw <= 1) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / pow;
  const mult = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return mult * pow;
}

const fmt = (v) => (Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100));

const model = computed(() => {
  const list = props.points || [];
  const n = list.length;
  const innerW = W - PL - PR;
  const innerH = H - PT - PB;
  const baseY = PT + innerH;

  const maxV = Math.max.apply(null, list.map((p) => Number(p.value) || 0).concat([1]));
  const step = niceStep(maxV / 4);
  const top = step * 4;
  const ticks = [];
  for (let i = 0; i <= 4; i += 1) {
    const v = step * i;
    ticks.push({ v: v, y: PT + innerH - (v / top) * innerH });
  }

  const pts = list.map((p, i) => ({
    label: p.label,
    value: Number(p.value) || 0,
    x: n > 1 ? PL + (i / (n - 1)) * innerW : PL + innerW / 2,
    y: PT + innerH - ((Number(p.value) || 0) / top) * innerH,
  }));

  /* Catmull-Rom 转三次贝塞尔，得到平滑曲线 */
  let line = '';
  if (pts.length === 1) {
    line = 'M ' + pts[0].x.toFixed(1) + ' ' + pts[0].y.toFixed(1);
  } else if (pts.length > 1) {
    line = 'M ' + pts[0].x.toFixed(1) + ' ' + pts[0].y.toFixed(1);
    for (let i = 0; i < pts.length - 1; i += 1) {
      const p0 = pts[i - 1] || pts[i];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[i + 2] || p2;
      const c1x = p1.x + (p2.x - p0.x) / 6;
      const c1y = p1.y + (p2.y - p0.y) / 6;
      const c2x = p2.x - (p3.x - p1.x) / 6;
      const c2y = p2.y - (p3.y - p1.y) / 6;
      line +=
        ' C ' + c1x.toFixed(1) + ' ' + c1y.toFixed(1) +
        ', ' + c2x.toFixed(1) + ' ' + c2y.toFixed(1) +
        ', ' + p2.x.toFixed(1) + ' ' + p2.y.toFixed(1);
    }
  }

  const area =
    pts.length > 1
      ? line + ' L ' + pts[pts.length - 1].x.toFixed(1) + ' ' + baseY + ' L ' + pts[0].x.toFixed(1) + ' ' + baseY + ' Z'
      : '';

  const hitW = n > 1 ? innerW / (n - 1) : innerW;
  const active = hover.value >= 0 && hover.value < pts.length ? pts[hover.value] : null;
  let tip = null;
  if (active) {
    const tw = 108;
    const th = 24;
    const tx = Math.min(Math.max(active.x - tw / 2, PL), W - PR - tw);
    const ty = Math.max(active.y - th - 10, 2);
    tip = {
      x: tx,
      y: ty,
      w: tw,
      h: th,
      cx: active.x,
      label: active.label,
      value: active.value,
    };
  }

  return { pts, ticks, line, area, baseY, hitW, active, tip };
});

function hitX(x) {
  const half = model.value.hitW / 2;
  return Math.min(Math.max(x - half, PL), W - PR - model.value.hitW);
}
</script>

<template>
  <div class="ch-svg-wrap">
    <svg :viewBox="'0 0 ' + W + ' ' + H" class="ch-svg" @mouseleave="hover = -1">
      <defs>
        <linearGradient :id="gid" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" :stop-color="color" stop-opacity="0.28" />
          <stop offset="100%" :stop-color="color" stop-opacity="0.015" />
        </linearGradient>
      </defs>

      <!-- 横向网格与纵轴刻度 -->
      <g v-for="t in model.ticks" :key="t.v">
        <line :x1="PL" :x2="W - PR" :y1="t.y" :y2="t.y" stroke="#272b31" stroke-width="1" />
        <text :x="PL - 7" :y="t.y + 3" text-anchor="end" class="ch-tick">{{ fmt(t.v) }}</text>
      </g>

      <!-- 面积与曲线 -->
      <path v-if="model.area" :d="model.area" :fill="'url(#' + gid + ')'" />
      <path
        v-if="model.line"
        :d="model.line"
        fill="none"
        :stroke="color"
        stroke-width="1.8"
        stroke-linejoin="round"
        stroke-linecap="round"
      />

      <!-- 数据点与横轴标签 -->
      <g v-for="(p, i) in model.pts" :key="i">
        <circle
          :cx="p.x"
          :cy="p.y"
          :r="hover === i ? 3.9 : 2.4"
          :fill="hover === i ? color : '#1e2125'"
          :stroke="color"
          stroke-width="1.5"
        />
        <text :x="p.x" :y="H - 8" text-anchor="middle" class="ch-axis" :class="{ on: hover === i }">{{ p.label }}</text>
        <rect
          :x="hitX(p.x)"
          :y="PT"
          :width="model.hitW"
          :height="H - PT - PB + 8"
          fill="transparent"
          @mouseenter="hover = i"
        />
      </g>

      <!-- 悬浮参考线与提示 -->
      <g v-if="model.tip" pointer-events="none">
        <line
          :x1="model.tip.cx"
          :x2="model.tip.cx"
          :y1="PT"
          :y2="model.baseY"
          stroke="#4a525c"
          stroke-width="1"
          stroke-dasharray="3 3"
        />
        <rect
          :x="model.tip.x"
          :y="model.tip.y"
          :width="model.tip.w"
          :height="model.tip.h"
          rx="2"
          fill="#15171a"
          stroke="#3b424b"
        />
        <text :x="model.tip.x + 10" :y="model.tip.y + 16" class="ch-tip-l">{{ model.tip.label }}</text>
        <text :x="model.tip.x + model.tip.w - 10" :y="model.tip.y + 16" text-anchor="end" class="ch-tip-v">
          {{ model.tip.value }}{{ unit }}
        </text>
      </g>
    </svg>
  </div>
</template>
