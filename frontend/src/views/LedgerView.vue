<script setup>
import { onMounted, ref, watch } from 'vue';
import { api } from '../lib/api';
import { fmtTime, hh } from '../lib/format';
import { openDrawer, store } from '../lib/store';
import Pager from '../components/Pager.vue';

const q = ref('');
const page = ref(1);
const data = ref({ items: [], total: 0, page: 1, size: 12 });
const loading = ref(true);
const error = ref('');

async function load() {
  loading.value = true;
  try {
    data.value = await api('/api/evidence?page=' + page.value + '&size=12&q=' + encodeURIComponent(q.value));
    error.value = '';
  } catch (e) {
    error.value = e.message;
  } finally {
    loading.value = false;
  }
}

onMounted(load);
watch(() => store.refreshKey, load);

function search() {
  page.value = 1;
  load();
}

function reset() {
  q.value = '';
  page.value = 1;
  load();
}

function goto(p) {
  page.value = p;
  load();
}
</script>

<template>
  <div class="panel">
    <div class="panel-hd">
      <h2>存证台账</h2>
      <div class="hd-actions">
        <input
          v-model="q"
          type="text"
          placeholder="存证编号 / 批次号 / 单证号 / 机构"
          style="width: 260px; height: 26px; font-size: 12px"
          @keyup.enter="search"
        />
        <button class="btn sm" @click="search">查询</button>
        <button class="btn ghost sm" @click="reset">重置</button>
      </div>
    </div>

    <div class="panel-bd tight">
      <div v-if="loading" class="skeleton">加载中…</div>
      <div v-else-if="error" class="empty">{{ error }}</div>
      <div v-else-if="!data.items || !data.items.length" class="empty">没有匹配的存证记录</div>
      <template v-else>
        <div class="table-wrap">
          <table class="grid">
            <thead>
              <tr>
                <th>存证编号</th><th>业务环节</th><th>批次号</th><th>商品名称</th><th>提交机构</th>
                <th>发生时间</th><th>区块</th><th>交易哈希</th><th>状态</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="it in data.items" :key="it.txid" class="clickable" @click="openDrawer('存证校验', 'tx', it.txid)">
                <td class="mono">{{ it.ref }}</td>
                <td><span class="tag line">{{ it.stageLabel || '—' }}</span></td>
                <td class="mono">{{ it.batchNo }}</td>
                <td style="max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{{ it.productName }}</td>
                <td class="dim" style="max-width: 190px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{{ it.org }}</td>
                <td class="mono">{{ fmtTime(it.occurredAt) }}</td>
                <td class="mono">#{{ it.blockIndex }}</td>
                <td class="mono">{{ hh(it.txid, 8, 6) }}</td>
                <td><span class="tag ok">已确认</span></td>
              </tr>
            </tbody>
          </table>
        </div>
        <Pager :total="data.total" :page="data.page" :size="data.size" @goto="goto" />
      </template>
    </div>
  </div>
</template>
