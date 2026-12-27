<script setup>
/**
 * 最新动态时间轴：圆点 + 连线，右侧显示日期时间。
 * items: [{ id, title, tag, ref, date, time }]
 */
defineProps({
  items: { type: Array, default: () => [] },
});
defineEmits(['select']);
</script>

<template>
  <div class="ch-feed">
    <div v-for="(it, i) in items" :key="it.id || i" class="ch-feed-i" @click="$emit('select', it)">
      <span class="ch-feed-dot"></span>
      <div class="ch-feed-body">
        <div class="ch-feed-t" :title="it.title">{{ it.title }}</div>
        <div class="ch-feed-s">
          <span class="tag plain tiny">{{ it.tag }}</span>
          <span class="ch-feed-ref mono">{{ it.ref }}</span>
        </div>
      </div>
      <div class="ch-feed-time">
        <b>{{ it.date }}</b>
        <span>{{ it.time }}</span>
      </div>
    </div>
    <div v-if="!items.length" class="empty">暂无存证记录</div>
  </div>
</template>
