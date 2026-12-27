<script setup>
import { onMounted, ref, watch } from 'vue';
import { api } from '../lib/api';
import { fmtTime, hh } from '../lib/format';
import { openDrawer, store } from '../lib/store';
import Pager from '../components/Pager.vue';

const page = ref(1);
const data = ref({ items: [], total: 0, page: 1, size: 12 });
const loading = ref(true);
const error = ref('');

async function load() {
  loading.value = true;
  try {
    data.value = await api('/api/blocks?page=' + page.value + '&size=12');
    error.value = '';
  } catch (e) {
    error.value = e.message;
  } finally {
    loading.value = false;
  }
}

onMounted(load);
watch(() => store.refreshKey, load);

function goto(p) {
  page.value = p;
  load();
}
</script>

<template>
  <div class="panel">
    <div class="panel-hd">
      <h2>区块浏览</h2>
      <div class="hd-actions">
        <span class="hd-note">当前高度 {{ data.total }} · 单块最多 3 笔存证</span>
        <button class="btn ghost sm" @click="load">刷新</button>
      </div>
    </div>
    <div class="panel-bd tight">
      <div v-if="loading" class="skeleton">加载中…</div>
      <div v-else-if="error" class="empty">{{ error }}</div>
      <div v-else-if="!data.items || !data.items.length" class="empty">链上暂无区块</div>
      <template v-else>
        <div class="table-wrap">
          <table class="grid">
            <thead>
              <tr>
                <th>高度</th><th>区块哈希</th><th>交易数</th><th>Merkle 根</th>
                <th>出块节点</th><th>Nonce</th><th>时间戳</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="b in data.items" :key="b.index" class="clickable" @click="openDrawer('区块 #' + b.index + ' 详情', 'block', b.index)">
                <td class="mono">#{{ b.index }}</td>
                <td class="mono h-cell">{{ hh(b.hash, 16, 10) }}</td>
                <td class="mono">{{ b.txCount }}</td>
                <td class="mono">{{ hh(b.merkleRoot, 10, 8) }}</td>
                <td><span class="tag line tiny">{{ b.miner }}</span></td>
                <td class="mono">{{ b.nonce }}</td>
                <td class="mono">{{ fmtTime(b.timestamp) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <Pager :total="data.total" :page="data.page" :size="data.size" @goto="goto" />
      </template>
    </div>
  </div>

  <div class="notice">
    <b>说明：</b>区块哈希由区块高度、时间戳、父哈希、Merkle 根、Nonce 与出块节点六项拼接后做 SHA-256 计算，任一字段被修改都会导致哈希不再满足前导零难度要求，且与后继区块的父哈希断裂。
  </div>
</template>
