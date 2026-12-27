import { createRouter, createWebHashHistory } from 'vue-router';

import OverviewView from './views/OverviewView.vue';
import TraceView from './views/TraceView.vue';
import RegistryView from './views/RegistryView.vue';
import LedgerView from './views/LedgerView.vue';
import SubmitView from './views/SubmitView.vue';
import ExplorerView from './views/ExplorerView.vue';
import NodesView from './views/NodesView.vue';

/* 面包屑与侧栏计数都以 meta 为准，视图只负责内容 */
const routes = [
  { path: '/', redirect: '/overview' },
  { path: '/overview', component: OverviewView, meta: { view: 'overview', crumb: ['监管业务', '运行总览'] } },
  { path: '/trace', component: TraceView, meta: { view: 'trace', crumb: ['监管业务', '商品溯源查询'] } },
  { path: '/registry', component: RegistryView, meta: { view: 'registry', crumb: ['监管业务', '批次档案'] } },
  { path: '/ledger', component: LedgerView, meta: { view: 'ledger', crumb: ['监管业务', '存证台账'] } },
  { path: '/submit', component: SubmitView, meta: { view: 'submit', crumb: ['监管业务', '存证上链登记'] } },
  { path: '/explorer', component: ExplorerView, meta: { view: 'explorer', crumb: ['链网运维', '区块浏览'] } },
  { path: '/nodes', component: NodesView, meta: { view: 'nodes', crumb: ['链网运维', '节点监控'] } },
  { path: '/:pathMatch(.*)*', redirect: '/overview' },
];

export default createRouter({
  history: createWebHashHistory(),
  routes,
});
