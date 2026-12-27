<script setup>
import { onMounted, onBeforeUnmount, ref } from 'vue';
import { api } from './lib/api';
import { applyChrome, closeDrawer, pushToast, store, CLIENT_ID } from './lib/store';

import TitleBar from './components/TitleBar.vue';
import SideBar from './components/SideBar.vue';
import MastHead from './components/MastHead.vue';
import StatusBar from './components/StatusBar.vue';
import DataDrawer from './components/DataDrawer.vue';
import ToastHost from './components/ToastHost.vue';

let es = null;

async function refreshChrome() {
  try {
    applyChrome(await api('/api/overview'));
  } catch (e) {
    /* 顶部状态取不到时保持原样，页面自己会报错 */
  }
}

/* SSE：别的窗口改了档案 / 链上新增存证，当前页自动刷新 */
function connectEvents() {
  if (new URLSearchParams(location.search).get('nosse') === '1') return;
  if (!window.EventSource) return;
  try {
    es = new EventSource('/api/events');
  } catch (e) {
    return;
  }
  es.onmessage = (msg) => {
    let evt;
    try {
      evt = JSON.parse(msg.data);
    } catch (e) {
      return;
    }
    if (!evt || evt.kind === 'hello') return;
    const mine = Boolean(evt.clientId) && evt.clientId === CLIENT_ID;

    if (evt.kind === 'registry') {
      if (!mine) {
        const act = evt.action === 'delete' ? '删除' : evt.action === 'create' ? '新增' : '修改';
        pushToast('批次 ' + evt.batchNo + ' 已被其他窗口' + act + '，正在同步', 'ok');
      }
      store.refreshKey += 1;
      refreshChrome();
    } else if (evt.kind === 'ledger') {
      if (!mine) pushToast('链上新增存证，区块 #' + evt.blockIndex, 'ok');
      store.refreshKey += 1;
      refreshChrome();
    }
  };
  es.onerror = () => {
    /* 断线后浏览器按 retry 自动重连 */
  };
}

onMounted(async () => {
  try {
    store.meta = await api('/api/meta');
  } catch (e) {
    pushToast('初始化失败：' + e.message, 'bad');
  }
  await refreshChrome();
  connectEvents();
});

onBeforeUnmount(() => {
  if (es) es.close();
});
</script>

<template>
  <div class="shell">
    <TitleBar />
    <div class="work">
      <SideBar />
      <main class="main">
        <MastHead />
        <div class="content">
          <router-view v-slot="{ Component }">
            <component :is="Component" />
          </router-view>
        </div>
      </main>
    </div>
    <StatusBar />
  </div>

  <div class="mask" :class="{ on: store.drawer.open }" @click="closeDrawer"></div>
  <DataDrawer />
  <ToastHost />
</template>
