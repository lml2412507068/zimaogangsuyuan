<script setup>
import { computed } from 'vue';

const props = defineProps({
  total: { type: Number, default: 0 },
  page: { type: Number, default: 1 },
  size: { type: Number, default: 12 },
});
const emit = defineEmits(['goto']);

const pages = computed(() => Math.max(1, Math.ceil(props.total / props.size)));
const from = computed(() => (props.total === 0 ? 0 : (props.page - 1) * props.size + 1));
const to = computed(() => Math.min(props.total, props.page * props.size));

/* 页码过多时折叠中间页，只留首尾与当前页相邻 */
const nums = computed(() => {
  const out = [];
  for (let i = 1; i <= pages.value; i += 1) {
    if (pages.value <= 7 || i === 1 || i === pages.value || Math.abs(i - props.page) <= 1) out.push(i);
    else if (out[out.length - 1] !== '…') out.push('…');
  }
  return out;
});

function go(p) {
  if (p < 1 || p > pages.value || p === props.page) return;
  emit('goto', p);
}
</script>

<template>
  <div class="pager">
    <span>共 {{ total }} 条，当前显示 {{ from }}–{{ to }}</span>
    <div class="pg-btns">
      <button class="pg" :disabled="page <= 1" @click="go(page - 1)">上一页</button>
      <template v-for="(n, i) in nums" :key="i">
        <span v-if="n === '…'" style="color: var(--txt-3); padding: 0 2px">…</span>
        <button v-else class="pg" :class="{ on: n === page }" @click="go(n)">{{ n }}</button>
      </template>
      <button class="pg" :disabled="page >= pages" @click="go(page + 1)">下一页</button>
    </div>
  </div>
</template>
