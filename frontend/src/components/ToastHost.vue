<script setup>
import { store } from '../lib/store';
</script>

<template>
  <div class="toasts" id="toasts">
    <div v-for="t in store.toasts" :key="t.id" class="toast" :class="t.type">{{ t.msg }}</div>
  </div>
</template>
