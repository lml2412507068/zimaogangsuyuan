import { reactive } from 'vue';

/* 本页实例标识：区分「自己改的」和「别的窗口改的」推送 */
export const CLIENT_ID = 'c' + Math.random().toString(36).slice(2, 10);
export const OPERATOR = '监管员 · wanght';

export const store = reactive({
  meta: null,
  overview: null,
  registry: [],
  registryCount: null,
  traceTarget: null,
  toasts: [],
  refreshKey: 0,
  drawer: {
    open: false,
    title: '',
    kind: '',      // block | tx | registry
    key: null,
    loading: true,
    error: '',
    data: null,
  },
});

let toastSeq = 0;

export function pushToast(msg, type) {
  const id = ++toastSeq;
  store.toasts.push({ id: id, msg: msg, type: type || '' });
  setTimeout(() => {
    const i = store.toasts.findIndex((t) => t.id === id);
    if (i >= 0) store.toasts.splice(i, 1);
  }, 3400);
}

/** 汇总总览接口的返回，驱动标题栏、侧栏和状态条 */
export function applyChrome(ov) {
  if (!ov) return;
  store.overview = ov;
  const net = ov.network || {};
  document.title =
    net.height != null
      ? '自贸港跨境商品溯源与存证系统 · 高度 #' + net.height
      : '自贸港跨境商品溯源与存证系统 · 监管端';
}

export function openDrawer(title, kind, key) {
  store.drawer.open = true;
  store.drawer.title = title;
  store.drawer.kind = kind;
  store.drawer.key = key == null ? null : String(key);
  store.drawer.loading = kind !== 'registry'; // 档案表单直接渲染，不需要等待接口
  store.drawer.error = '';
  store.drawer.data = null;
}

export function closeDrawer() {
  store.drawer.open = false;
}

export function nodeName(id) {
  const ov = store.overview;
  const n = ov && (ov.nodes || []).find((x) => x.id === id);
  if (n) return n.name;
  const m = store.meta && (store.meta.nodes || []).find((x) => x.id === id);
  return m ? m.name : '';
}
