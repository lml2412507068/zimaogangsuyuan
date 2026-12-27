<script setup>
import { computed, reactive } from 'vue';
import { useRoute } from 'vue-router';
import { num } from '../lib/format';
import { store } from '../lib/store';

const route = useRoute();

/* 七个菜单各用一套图标：
   dash 仪表盘 · search 放大镜 · archive 档案盒 · list 台账清单
   plus 登记 · block 区块 · node 节点服务器 */
const ICON = {
  dash: [
    'M2.6 2.6h4.5v4.5H2.6z',
    'M8.9 2.6h4.5v4.5H8.9z',
    'M2.6 8.9h4.5v4.5H2.6z',
    'M8.9 8.9h4.5v4.5H8.9z',
  ],
  search: [
    'M7 2.4a4.4 4.4 0 0 1 4.4 4.4 4.4 4.4 0 0 1-4.4 4.4 4.4 4.4 0 0 1-4.4-4.4 4.4 4.4 0 0 1 4.4-4.4z',
    'M10.6 10.6l3.3 3.3',
  ],
  archive: [
    'M2.4 4.4h11.2v2.3H2.4z',
    'M3.2 6.7v7.1h9.6V6.7',
    'M6.4 9.1h3.2',
  ],
  list: [
    'M2.6 2.4h10.8v11.2H2.6z',
    'M5.2 5.4h5.6',
    'M5.2 8h5.6',
    'M5.2 10.6h3.2',
  ],
  plus: [
    'M8 2.4a5.6 5.6 0 0 1 5.6 5.6 5.6 5.6 0 0 1-5.6 5.6 5.6 5.6 0 0 1-5.6-5.6 5.6 5.6 0 0 1 5.6-5.6z',
    'M8 5.6v4.8',
    'M5.6 8h4.8',
  ],
  block: ['M8 1.7l5.1 2.9v6.8L8 14.3 2.9 11.4V4.6z', 'M2.9 4.6L8 7.5l5.1-2.9', 'M8 7.5v6.8'],
  node: ['M2.6 3.4h10.8v3.6H2.6z', 'M2.6 9h10.8v3.6H2.6z', 'M4.4 5.2h1.4', 'M4.4 10.8h1.4'],
};

const groups = reactive([
  {
    key: 'biz',
    label: '监管业务',
    en: 'REGULATORY',
    open: true,
    items: [
      { view: 'overview', label: '运行总览', icon: ICON.dash },
      { view: 'trace', label: '商品溯源查询', icon: ICON.search },
      { view: 'registry', label: '批次档案', icon: ICON.archive },
      { view: 'ledger', label: '存证台账', icon: ICON.list },
      { view: 'submit', label: '存证上链登记', icon: ICON.plus },
    ],
  },
  {
    key: 'ops',
    label: '链网运维',
    en: 'NETWORK',
    open: true,
    items: [
      { view: 'explorer', label: '区块浏览', icon: ICON.block },
      { view: 'nodes', label: '节点监控', icon: ICON.node },
    ],
  },
]);

const net = computed(() => (store.overview && store.overview.network) || {});

function countOf(view) {
  if (!store.overview) return '';
  if (view === 'trace') return Object.keys(store.overview.batches || {}).length || '';
  if (view === 'registry') return store.registryCount == null ? '' : store.registryCount;
  if (view === 'ledger') return net.value.txCount == null ? '' : num(net.value.txCount);
  if (view === 'explorer') return net.value.height == null ? '' : '#' + net.value.height;
  if (view === 'nodes') return net.value.nodesOnline == null ? '' : net.value.nodesOnline + '/' + net.value.nodesTotal;
  return '';
}

const active = computed(() => (route.meta && route.meta.view) || 'overview');
const nodes = computed(() => (store.overview && store.overview.nodes) || []);
const version = computed(() => (store.meta && store.meta.version ? 'v' + store.meta.version : 'v—'));
const chainId = computed(() => (store.overview && store.overview.chainId) || (store.meta && store.meta.chainId) || '—');
const onlineText = computed(() => {
  if (net.value.nodesOnline == null) return '—';
  return net.value.nodesOnline + '/' + (net.value.nodesTotal || 4);
});
</script>

<template>
  <aside class="sidebar">
    <div class="side-hd">
      <span class="side-hd-t">导航</span>
      <span class="side-hd-e">NAVIGATION</span>
    </div>

    <div class="side-repo">
      <svg class="ico dir" viewBox="0 0 16 16"><path d="M1.7 4h4.2l1.2 1.5h7.2v7H1.7z" /></svg>
      <span class="repo-nm">zimaogangsuyuan</span>
      <em class="repo-tag">联盟链</em>
    </div>

    <nav class="nav" id="nav">
      <section class="nav-sec" v-for="g in groups" :key="g.key">
        <button type="button" class="nav-group" :class="{ closed: !g.open }" @click="g.open = !g.open">
          <span class="caret">▾</span>
          <span class="ng-label">{{ g.label }}</span>
          <span class="ng-en">{{ g.en }}</span>
        </button>

        <div class="nav-list" v-show="g.open">
          <router-link
            v-for="item in g.items"
            :key="item.view"
            class="nav-item"
            :class="{ on: active === item.view }"
            :to="'/' + item.view"
          >
            <svg class="ico" viewBox="0 0 16 16">
              <path v-for="(d, i) in item.icon" :key="i" :d="d" />
            </svg>
            <span class="ni-label">{{ item.label }}</span>
            <em v-if="countOf(item.view) !== ''" class="cnt">{{ countOf(item.view) }}</em>
          </router-link>
        </div>
      </section>
    </nav>

    <div class="side-foot">
      <div class="side-foot-hd">
        <span>联盟节点</span>
        <span class="ft-cnt">{{ onlineText }}</span>
      </div>
      <div class="node-mini" id="nodeMini">
        <div class="node-mini-row" v-for="n in nodes" :key="n.id">
          <span class="dot" :class="{ off: !n.online }"></span>
          <span class="nm">{{ n.id }} {{ n.name }}</span>
          <span class="ht">{{ n.online ? '#' + n.height : '离线' }}</span>
        </div>
      </div>
      <div class="side-ver">
        <span id="sideVer">{{ version }}</span>
        <span id="sideChain" class="mono">{{ chainId }}</span>
      </div>
    </div>
  </aside>
</template>
