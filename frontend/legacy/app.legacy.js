'use strict';

/* 自贸港跨境商品溯源与存证平台 — 前端控制台 */

const state = {
  view: 'overview',
  meta: null,
  overview: null,
  trace: null,
  traceBatch: 'NZ-IF-2026-0417',
  ledgerPage: 1,
  ledgerQ: '',
  explorerPage: 1,
  logFilter: 'ALL',
  logCache: null,
  timer: null,
  submitting: false,
  registry: null,
  regEditing: null,
};

// 本页实例标识：用于区分「自己改的」和「别的窗口改的」推送
const CLIENT_ID = 'c' + Math.random().toString(36).slice(2, 10);
const OPERATOR = '监管员 · wanght';

/* ─────────────── 基础工具 ─────────────── */

const $ = (sel, root) => (root || document).querySelector(sel);

function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function hh(h, a, b) {
  if (!h) return '—';
  const head = a == null ? 10 : a;
  const tail = b == null ? 8 : b;
  if (h.length <= head + tail + 1) return h;
  return h.slice(0, head) + '…' + h.slice(-tail);
}

function fmtTime(iso, withSec) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  let s;
  try {
    s = d.toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' });
  } catch (e) {
    s = d.toISOString().slice(0, 19).replace('T', ' ');
  }
  return withSec === false ? s.slice(0, 16) : s;
}

function fmtClock(d) {
  const p = (n) => String(n).padStart(2, '0');
  return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}

function num(n) {
  return n == null ? '—' : Number(n).toLocaleString('en-US');
}

function ago(ms) {
  if (ms == null) return '—';
  if (ms < 1000) return ms + ' ms';
  if (ms < 60000) return (ms / 1000).toFixed(1) + ' s';
  const m = Math.floor(ms / 60000);
  if (m < 60) return m + ' 分钟';
  const h = Math.floor(m / 60);
  if (h < 24) return h + ' 小时';
  return Math.floor(h / 24) + ' 天';
}

async function api(path, opts) {
  const res = await fetch(path, opts);
  let body = null;
  try {
    body = await res.json();
  } catch (e) {
    body = null;
  }
  if (!res.ok) throw new Error((body && body.error) || '接口请求失败（' + res.status + '）');
  return body;
}

function toast(msg, type) {
  const box = $('#toasts');
  const el = document.createElement('div');
  el.className = 'toast' + (type ? ' ' + type : '');
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity .25s';
    setTimeout(() => el.remove(), 260);
  }, 3200);
}

function tagOf(text, kind) {
  return '<span class="tag ' + (kind || 'plain') + '">' + esc(text) + '</span>';
}

/* ─────────────── 顶部与侧栏 ─────────────── */

function applyChrome(ov) {
  if (!ov) return;
  const pill = $('#netPill');
  const net = ov.network || {};
  if (ov.online) {
    pill.classList.remove('bad');
    pill.innerHTML = '<i></i><span>网络 ' + net.nodesOnline + '/' + net.nodesTotal + '</span>';
  } else {
    pill.classList.add('bad');
    pill.innerHTML = '<i></i><span>网络不可用</span>';
  }
  $('#topHeight').textContent = '高度 #' + (net.height == null ? '—' : net.height);

  const mini = $('#nodeMini');
  if (ov.nodes && ov.nodes.length) {
    mini.innerHTML = ov.nodes
      .map((n) => {
        const lat = (n.peers || []).filter((p) => p.online).map((p) => p.latency);
        const avg = lat.length ? Math.round(lat.reduce((a, b) => a + b, 0) / lat.length) : null;
        return (
          '<div class="node-mini-row">' +
          '<span class="dot' + (n.online ? '' : ' off') + '"></span>' +
          '<span class="nm">' + esc(n.id + ' ' + n.name) + '</span>' +
          '<span class="ht">' + (n.online ? '#' + n.height : '离线') + '</span>' +
          '</div>'
        );
      })
      .join('');
  }
  if (ov.chainId) $('#sideChain').textContent = ov.chainId;

  // 顶部产品标识带的运行参数
  const mhVer = $('#mhVer');
  if (mhVer && ov.version) mhVer.textContent = 'v' + ov.version;
  const mhChain = $('#mhChain');
  if (mhChain && ov.chainId) mhChain.textContent = ov.chainId;
  const mhNodes = $('#mhNodes');
  if (mhNodes && net.nodesOnline != null) mhNodes.textContent = net.nodesOnline + ' / ' + net.nodesTotal;
  document.title = net.height != null
    ? '自贸港跨境商品溯源与存证系统 · 高度 #' + net.height
    : '自贸港跨境商品溯源与存证系统 · 监管端';

  // 资源树计数
  const setCnt = (k, v) => {
    const el = $('.nav-item .cnt[data-cnt="' + k + '"]');
    if (el) el.textContent = v == null ? '' : v;
  };
  setCnt('batches', Object.keys(ov.batches || {}).length);
  setCnt('tx', net.txCount == null ? '' : num(net.txCount));
  setCnt('blocks', net.height == null ? '' : '#' + net.height);
  setCnt('nodes', net.nodesOnline + '/' + net.nodesTotal);

  // 底部状态条
  const put = (sel, text) => {
    const el = $(sel);
    if (el) el.textContent = text;
  };
  const minedList = (ov.recentBlocks || []).map((b) => b.minedMs).filter((v) => v != null);
  const avgMined = minedList.length ? Math.round(minedList.reduce((a, b) => a + b, 0) / minedList.length) : null;
  put('#sbHeight', '#' + (net.height == null ? '—' : net.height));
  put('#sbTx', '存证 ' + (net.txCount == null ? '—' : num(net.txCount)));
  put('#sbNodes', '节点 ' + net.nodesOnline + '/' + net.nodesTotal);
  put('#sbMined', '出块 ' + (avgMined == null ? '—' : avgMined + ' ms'));
  put('#sbConsist', '一致性 ' + (net.consistent ? '通过' : '待同步'));
  if (ov.chainId) put('#sbChain', ov.chainId);
  const consistEl = $('#sbConsist');
  if (consistEl) consistEl.style.color = net.consistent ? 'var(--ok)' : 'var(--warn)';
  if (state.meta && state.meta.version) put('#sideVer', 'v' + state.meta.version);
}

/* ─────────────── 总览 ─────────────── */

async function renderOverview(root) {
  const [ov, ev, logs] = await Promise.all([api('/api/overview'), api('/api/evidence?size=5'), api('/api/logs?limit=14')]);
  state.overview = ov;
  applyChrome(ov);
  if (state.view !== 'overview') return;

  if (!ov.online) {
    root.innerHTML = '<div class="panel"><div class="panel-bd"><div class="empty">四个共识节点均未响应，请检查 7001-7004 端口进程。</div></div></div>';
    return;
  }

  const net = ov.network;
  const recent = ov.recentBlocks || [];
  const minedList = recent.map((b) => b.minedMs).filter((v) => v != null);
  const avgMined = minedList.length ? Math.round(minedList.reduce((a, b) => a + b, 0) / minedList.length) : null;

  const stages = Object.keys(ov.stages || {});
  const stageMeta = (state.meta && state.meta.stages) || {};
  const maxStage = Math.max.apply(null, stages.map((s) => ov.stages[s]).concat([1]));

  const html = [];
  html.push(
    '<div class="stat-strip">' +
      statCell('链上区块高度', num(net.height), '最近出块 ' + fmtTime(net.lastBlockTime, false), '') +
      statCell('累计存证笔数', num(net.txCount), '覆盖 ' + Object.keys(ov.batches || {}).length + ' 个进口批次', '') +
      statCell('在网节点', net.nodesOnline + '<small>/ ' + net.nodesTotal + '</small>', net.nodesOnline === net.nodesTotal ? '心跳与对等连接正常' : '存在离线节点', net.nodesOnline === net.nodesTotal ? 'ok' : 'bad') +
      statCell('链数据一致性', net.consistent ? '一致' : '待同步', net.consistent ? '四个节点末块哈希相同' : '节点高度 ' + net.minHeight + '–' + net.height, net.consistent ? 'ok' : 'bad', true) +
      statCell('单块出块耗时', avgMined == null ? '—' : avgMined + '<small>ms</small>', 'PoW 难度 4 · 交易触发', '') +
      '</div>'
  );

  // 节点表
  const nodeRows = ov.nodes
    .map((n) => {
      const peers = (n.peers || []).filter((p) => p.online);
      const lat = peers.length ? Math.round(peers.reduce((a, p) => a + p.latency, 0) / peers.length) + ' ms' : '—';
      return (
        '<tr>' +
        '<td><span class="tag info tiny">' + n.id + '</span> <span style="margin-left:4px">' + esc(n.name) + '</span></td>' +
        '<td class="dim" style="max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(n.org) + '</td>' +
        '<td class="mono">' + (n.online ? n.height : '—') + '</td>' +
        '<td class="mono h-cell">' + hh(n.lastHash) + '</td>' +
        '<td class="mono">' + lat + '</td>' +
        '<td>' + (n.online ? (n.integrity ? tagOf('校验异常', 'bad') : tagOf('运行正常', 'ok')) : tagOf('离线', 'bad')) + '</td>' +
        '</tr>'
      );
    })
    .join('');

  html.push(
    '<div class="cols c-2">' +
      '<div class="panel" style="margin-bottom:0">' +
      '<div class="panel-hd"><h2>节点运行状态</h2><div class="hd-actions"><span class="hd-note">四节点对等组网 · 逐块校验</span></div></div>' +
      '<div class="panel-bd tight"><table class="grid"><thead><tr><th>节点</th><th>所属机构</th><th>高度</th><th>最新区块</th><th>对等延迟</th><th>状态</th></tr></thead><tbody>' +
      nodeRows +
      '</tbody></table>' +
      '<div style="padding:8px 13px;border-top:1px solid var(--line-2);font-size:11px;color:var(--txt-3)">' +
      (net.consistent ? '共识状态：四节点高度一致，末块哈希相同，账本互为副本。' : '共识状态：节点高度 ' + net.minHeight + '–' + net.height + '，存在待同步数据。') +
      '</div></div></div>' +
      '<div class="panel" style="margin-bottom:0"><div class="panel-hd"><h2>存证环节分布</h2><span class="hd-note">全部 ' + num(net.txCount) + ' 笔</span></div>' +
      '<div class="panel-bd">' +
      stageBars(stages, ov.stages, stageMeta, maxStage) +
      '<div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--line-2);font-size:11px;color:var(--txt-3);line-height:1.75">' +
      '环节按跨境商品实际流转顺序排列，单证原文不上链，仅上链要素哈希。' +
      '</div></div></div>' +
      '</div>'
  );

  const blockRows = recent
    .map(
      (b) =>
        '<tr class="clickable" data-act="block" data-i="' + b.index + '">' +
        '<td class="mono">#' + b.index + '</td>' +
        '<td class="mono h-cell">' + hh(b.hash) + '</td>' +
        '<td class="mono">' + b.txCount + '</td>' +
        '<td><span class="tag line tiny">' + esc(b.miner) + '</span></td>' +
        '<td class="mono">' + fmtTime(b.timestamp) + '</td>' +
        '<td class="mono">' + b.confirmations.count + '/' + b.confirmations.total + '</td>' +
        '</tr>'
    )
    .join('');

  const evRows = (ev.items || [])
    .map(
      (it) =>
        '<div style="padding:8px 0;border-bottom:1px solid var(--line-2)">' +
        '<div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline">' +
        '<span style="font-size:12px">' + esc(it.productName) + '</span>' +
        tagOf(it.stageLabel, 'plain') +
        '</div>' +
        '<div class="muted" style="font-size:11px;margin-top:3px;display:flex;justify-content:space-between">' +
        '<span class="mono">' + esc(it.ref) + '</span><span class="mono">' + fmtTime(it.occurredAt, false) + '</span>' +
        '</div></div>'
    )
    .join('');

  html.push(
    '<div class="cols c-2">' +
      '<div class="panel" style="margin-bottom:0">' +
      '<div class="panel-hd"><h2>最近区块</h2><div class="hd-actions"><a class="link-btn" href="#/explorer">查看全部</a></div></div>' +
      '<div class="panel-bd tight"><table class="grid"><thead><tr><th>高度</th><th>区块哈希</th><th>交易数</th><th>出块节点</th><th>时间戳</th><th>确认</th></tr></thead><tbody>' +
      blockRows +
      '</tbody></table></div></div>' +
      '<div class="panel" style="margin-bottom:0">' +
      '<div class="panel-hd"><h2>最新存证</h2><div class="hd-actions"><a class="link-btn" href="#/ledger">存证台账</a></div></div>' +
      '<div class="panel-bd" style="padding-top:4px;padding-bottom:6px">' + (evRows || '<div class="empty">暂无</div>') + '</div></div>' +
      '</div>'
  );

  html.push(
    '<div class="panel"><div class="panel-bd" style="display:flex;gap:26px;flex-wrap:wrap;align-items:center;padding:8px 11px">' +
      '<span style="font-size:10.5px;color:var(--txt-3);letter-spacing:.8px">链参数</span>' +
      param('共识机制', 'PoW（难度 4）+ 全网广播') +
      param('出块方式', '交易触发即时出块') +
      param('账本副本', net.nodesTotal + ' 份 · 各节点独立校验') +
      param('数据落盘', 'data/N1.json – N4.json') +
      '</div></div>'
  );

  html.push(
    '<div class="panel grow" style="margin-bottom:0">' +
      '<div class="panel-hd"><h2>链上事件流</h2>' +
      '<div class="hd-actions"><span class="hd-note">四节点日志合并 · 最近 14 条</span><a class="link-btn" href="#/nodes">节点监控</a></div></div>' +
      '<div class="panel-bd tight" style="display:flex;flex-direction:column"><div class="log-box fill" id="ovLog">' +
      logRows((logs && logs.items) || [], 'ALL') +
      '</div></div></div>'
  );

  root.innerHTML = html.join('');
}

function param(label, value, cls) {
  return '<span style="font-size:11.5px"><span style="color:var(--txt-3)">' + esc(label) + '</span> <span class="' + (cls || '') + '" style="color:var(--txt)">' + esc(value) + '</span></span>';
}

function statCell(label, value, foot, footKind, plain) {
  return (
    '<div class="stat-cell">' +
    '<div class="stat-label">' + esc(label) + '</div>' +
    '<div class="stat-value' + (plain ? ' t' : '') + '">' + value + '</div>' +
    '<div class="stat-foot ' + (footKind || '') + '">' + esc(foot) + '</div>' +
    '</div>'
  );
}

function stageBars(keys, counts, meta, max) {
  const order = keys.slice().sort((a, b) => {
    const oa = meta[a] ? meta[a].order : 99;
    const ob = meta[b] ? meta[b].order : 99;
    return oa - ob;
  });
  return order
    .map((k) => {
      const label = meta[k] ? meta[k].label : k;
      const v = counts[k] || 0;
      const w = Math.max(4, Math.round((v / max) * 100));
      return (
        '<div class="bar-row"><span class="lbl">' + esc(label) + '</span>' +
        '<span class="bar-track"><span class="bar-fill" style="width:' + w + '%"></span></span>' +
        '<span class="num">' + v + '</span></div>'
      );
    })
    .join('');
}

/* ─────────────── 溯源查询 ─────────────── */

async function renderTrace(root) {
  const products = (state.meta && state.meta.products) || [];
  const samples = products
    .map((p) => '<a data-act="trace" data-batch="' + esc(p.batchNo) + '">' + esc(p.batchNo) + '</a>')
    .join('');

  root.innerHTML =
    '<div class="panel"><div class="panel-hd"><h2>商品溯源查询</h2><span class="hd-note">支持批次号 / 提单号精确匹配，数据实时读取自四个节点</span></div>' +
    '<div class="panel-bd">' +
    '<div class="search-bar">' +
    '<input id="traceInput" type="text" placeholder="请输入批次号，例如 NZ-IF-2026-0417" value="' + esc(state.traceBatch) + '">' +
    '<button class="btn" data-act="doTrace">查询</button>' +
    '<button class="btn ghost" data-act="clearTrace">清空</button>' +
    '</div>' +
    '<div class="samples">常用批次：' + samples + '</div>' +
    '</div></div>' +
    '<div id="traceResult"><div class="skeleton">正在检索链上存证…</div></div>';

  await loadTrace(state.traceBatch);
}

async function loadTrace(batchNo) {
  const box = $('#traceResult');
  if (!box) return;
  if (!batchNo) {
    box.innerHTML = '<div class="panel"><div class="panel-bd"><div class="empty">请输入批次号后查询</div></div></div>';
    return;
  }
  state.traceBatch = batchNo;
  const data = await api('/api/trace/' + encodeURIComponent(batchNo));
  state.trace = data;
  if (state.view !== 'trace') return;
  const target = $('#traceResult');
  if (!target) return;

  if (!data.found) {
    target.innerHTML =
      '<div class="panel"><div class="panel-bd"><div class="empty">未在链上找到批次 ' + esc(batchNo) + ' 的存证记录。<br>请确认批次号是否准确，或该批次尚未完成上链登记。</div></div></div>';
    return;
  }

  const p = data.product;
  const evs = data.events;

  if (!evs.length) {
    target.innerHTML =
      '<div class="panel" style="margin-bottom:0">' +
      '<div class="panel-bd" style="display:flex;justify-content:space-between;align-items:flex-start;gap:20px">' +
      '<div><div style="font-size:15px;font-weight:600;letter-spacing:.2px">' + esc(p.name) + '</div>' +
      '<div class="dim" style="font-size:11.5px;margin-top:5px">批次 <span class="mono">' + esc(data.batchNo) + '</span>' +
      '<span class="sep" style="color:#4a515a;margin:0 7px">|</span>HS ' + esc(p.hsCode) +
      '<span class="sep" style="color:#4a515a;margin:0 7px">|</span>原产国 ' + esc(p.origin) + '</div></div>' +
      tagOf('尚无链上存证', 'warn') + '</div>' +
      '<div class="panel-bd" style="border-top:1px solid var(--line-2)"><div class="empty">该批次已在档案库登记，但还没有任何环节上链。<br>完成首次申报或入库登记后，这里会显示完整时间轴。</div></div>' +
      '</div>';
    return;
  }
  const allOk = evs.every((e) => e.verified);
  const minConf = Math.min.apply(null, evs.map((e) => e.confirmations.count));
  const nodeIds = ['N1', 'N2', 'N3', 'N4'].filter((id) => evs.some((e) => (e.confirmations.nodes || []).indexOf(id) >= 0));
  const nodeStat = nodeIds.map((id) => {
    const hit = evs.filter((e) => (e.confirmations.nodes || []).indexOf(id) >= 0).length;
    return { id: id, hit: hit, total: evs.length };
  });

  const head =
    '<div class="panel"><div class="panel-bd" style="display:flex;justify-content:space-between;gap:20px;align-items:flex-start">' +
    '<div><div style="font-size:15px;font-weight:600;letter-spacing:.2px">' + esc(p.name) + '</div>' +
    '<div class="dim" style="font-size:11.5px;margin-top:5px">' +
    '批次 <span class="mono">' + esc(data.batchNo) + '</span>' +
    '<span class="sep" style="color:#4a515a;margin:0 7px">|</span>HS ' + esc(p.hsCode) +
    '<span class="sep" style="color:#4a515a;margin:0 7px">|</span>原产国 ' + esc(p.origin) +
    '<span class="sep" style="color:#4a515a;margin:0 7px">|</span>' + esc(p.tradeMode) +
    '</div></div>' +
    '<div style="text-align:right">' +
    tagOf(allOk ? evs.length + ' 段存证校验通过' : '存在校验异常', allOk ? 'ok' : 'bad') +
    '<div class="muted" style="font-size:11px;margin-top:5px">区块 #' + Math.min.apply(null, data.blocks) + ' – #' + Math.max.apply(null, data.blocks) + ' · 最少确认 ' + minConf + '/4</div>' +
    '</div></div></div>';

  const tl = evs
    .map((e, i) => {
      const meta = [];
      meta.push('<span><b>' + esc(e.docType) + '</b>' + esc(e.docNo) + '</span>');
      if (e.vessel) meta.push('<span><b>承运</b>' + esc(e.vessel) + (e.voyage ? ' / ' + esc(e.voyage) : '') + '</span>');
      if (e.containerNo) meta.push('<span><b>箱号</b>' + esc(e.containerNo) + '</span>');
      if (e.temp) meta.push('<span><b>温度</b>' + esc(e.temp) + '</span>');
      return (
        '<div class="tl-item done">' +
        '<div class="tl-hd"><span class="tl-stage">' + esc(e.stageLabel) + '</span>' +
        '<span class="tl-time mono">' + fmtTime(e.occurredAt) + '</span>' +
        '<span class="tag line tiny">第 ' + (i + 1) + ' 环节</span></div>' +
        '<div class="tl-org">' + esc(e.org) + '<span class="muted"> · </span>' + esc(e.location) + '</div>' +
        '<div class="tl-meta">' + meta.join('') + '</div>' +
        (e.remark ? '<div style="font-size:11.5px;color:var(--txt-3);margin-top:4px">' + esc(e.remark) + '</div>' : '') +
        '<div class="tl-foot">' +
        '<span>TxID <a data-act="tx" data-id="' + esc(e.txid) + '">' + hh(e.txid, 8, 6) + '</a></span>' +
        '<span>区块 #' + e.blockIndex + '</span>' +
        '<span>' + e.confirmations.count + '/4 节点确认</span>' +
        (e.verified ? tagOf('哈希一致', 'ok tiny') : tagOf('哈希不一致', 'bad tiny')) +
        '</div></div>'
      );
    })
    .join('');

  const right =
    '<div class="panel" style="margin-bottom:12px"><div class="panel-hd"><h2>商品档案</h2></div><div class="panel-bd">' +
    '<dl class="kv">' +
    '<dt>品牌</dt><dd>' + esc(p.brand) + '</dd>' +
    '<dt>规格</dt><dd>' + esc(p.spec) + '</dd>' +
    '<dt>申报数量</dt><dd>' + num(p.qty) + ' ' + esc(p.unit) + '</dd>' +
    '<dt>境外供应商</dt><dd>' + esc(p.supplier) + '</dd>' +
    '<dt>境内收货人</dt><dd>' + esc(p.importer) + '</dd>' +
    '<dt>贸易方式</dt><dd>' + esc(p.tradeMode) + '</dd>' +
    '</dl></div></div>' +
    '<div class="panel" style="margin-bottom:12px"><div class="panel-hd"><h2>节点确认情况</h2><span class="hd-note">共 ' + evs.length + ' 条存证</span></div><div class="panel-bd" style="padding-top:8px">' +
    nodeStat
      .map(
        (n) =>
          '<div style="display:flex;justify-content:space-between;align-items:center;height:26px;font-size:12px">' +
          '<span><span class="dot" style="display:inline-block;margin-right:6px"></span>' + n.id + ' ' + esc(nodeName(n.id)) + '</span>' +
          '<span class="mono" style="font-size:11.5px;color:' + (n.hit === n.total ? 'var(--ok)' : 'var(--warn)') + '">' + n.hit + '/' + n.total + '</span>' +
          '</div>'
      )
      .join('') +
    '<div style="margin-top:10px;padding-top:9px;border-top:1px solid var(--line-2);font-size:11px;color:var(--txt-3);line-height:1.7">' +
    '每条存证记录均以交易哈希落块，四个节点各自持有完整账本副本，任一节点数据被篡改都会导致哈希校验失败。' +
    '</div></div></div>' +
    '<div class="panel" style="margin-bottom:12px"><div class="panel-hd"><h2>流转概览</h2></div><div class="panel-bd">' +
    '<div style="font-size:12px;color:var(--txt-2);line-height:2">' +
    '首条存证 <span class="mono">' + fmtTime(evs[0].occurredAt, false) + '</span><br>' +
    '末条存证 <span class="mono">' + fmtTime(evs[evs.length - 1].occurredAt, false) + '</span><br>' +
    '全程耗时 <span class="mono">' + spanDays(evs[0].occurredAt, evs[evs.length - 1].occurredAt) + '</span><br>' +
    '覆盖环节 <span class="mono">' + evs.length + ' / 7</span>' +
    '</div>' +
    '<div style="margin-top:9px">' + (evs.length >= 7 ? tagOf('全链路闭环', 'ok') : tagOf('流程未闭环（' + (7 - evs.length) + ' 个环节待上链）', 'warn')) + '</div>' +
    '</div></div>';

  target.innerHTML = head + '<div class="cols c-2"><div class="panel" style="margin-bottom:12px"><div class="panel-hd"><h2>全链路存证</h2><span class="hd-note">按业务发生时间排序</span></div><div class="panel-bd"><div class="timeline">' + tl + '</div></div></div><div>' + right + '</div></div>';
}

function spanDays(a, b) {
  const d1 = new Date(a).getTime();
  const d2 = new Date(b).getTime();
  if (isNaN(d1) || isNaN(d2)) return '—';
  const days = Math.round((d2 - d1) / 86400000);
  if (days >= 1) return days + ' 天';
  const hours = Math.max(1, Math.round((d2 - d1) / 3600000));
  return hours + ' 小时';
}

function nodeName(id) {
  const n = state.overview && (state.overview.nodes || []).find((x) => x.id === id);
  if (n) return n.name;
  const m = state.meta && (state.meta.nodes || []).find((x) => x.id === id);
  return m ? m.name : '';
}

/* ─────────────── 存证台账 ─────────────── */

async function renderLedger(root) {
  root.innerHTML =
    '<div class="panel"><div class="panel-hd"><h2>存证台账</h2><div class="hd-actions">' +
    '<input id="ledgerQ" type="text" placeholder="存证编号 / 批次号 / 单证号 / 机构" value="' + esc(state.ledgerQ) + '" style="width:260px;height:26px;font-size:12px">' +
    '<button class="btn sm" data-act="ledgerSearch">查询</button>' +
    '<button class="btn ghost sm" data-act="ledgerReset">重置</button>' +
    '</div></div><div class="panel-bd tight" id="ledgerBody"><div class="skeleton">加载中…</div></div></div>';
  await loadLedger();
}

async function loadLedger() {
  const body = $('#ledgerBody');
  if (!body) return;
  const data = await api('/api/evidence?page=' + state.ledgerPage + '&size=12&q=' + encodeURIComponent(state.ledgerQ));
  if (state.view !== 'ledger') return;
  const items = data.items || [];
  if (items.length === 0) {
    body.innerHTML = '<div class="empty">没有匹配的存证记录</div>';
    return;
  }
  const rows = items
    .map(
      (it) =>
        '<tr class="clickable" data-act="tx" data-id="' + esc(it.txid) + '">' +
        '<td class="mono">' + esc(it.ref) + '</td>' +
        '<td>' + tagOf(it.stageLabel || '—', 'line') + '</td>' +
        '<td class="mono">' + esc(it.batchNo) + '</td>' +
        '<td style="max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(it.productName) + '</td>' +
        '<td class="dim" style="max-width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(it.org) + '</td>' +
        '<td class="mono">' + fmtTime(it.occurredAt) + '</td>' +
        '<td class="mono">#' + it.blockIndex + '</td>' +
        '<td class="mono">' + hh(it.txid, 8, 6) + '</td>' +
        '<td>' + tagOf('已确认', 'ok') + '</td>' +
        '</tr>'
    )
    .join('');

  body.innerHTML =
    '<div class="table-wrap"><table class="grid"><thead><tr><th>存证编号</th><th>业务环节</th><th>批次号</th><th>商品名称</th><th>提交机构</th><th>发生时间</th><th>区块</th><th>交易哈希</th><th>状态</th></tr></thead><tbody>' +
    rows +
    '</tbody></table></div>' +
    pager(data.total, data.page, data.size, 'ledger');
}

function pager(total, page, size, kind) {
  const pages = Math.max(1, Math.ceil(total / size));
  const from = total === 0 ? 0 : (page - 1) * size + 1;
  const to = Math.min(total, page * size);
  const nums = [];
  for (let i = 1; i <= pages; i += 1) {
    if (pages <= 7 || i === 1 || i === pages || Math.abs(i - page) <= 1) nums.push(i);
    else if (nums[nums.length - 1] !== '…') nums.push('…');
  }
  return (
    '<div class="pager"><span>共 ' + total + ' 条，当前显示 ' + from + '–' + to + '</span>' +
    '<div class="pg-btns">' +
    '<button class="pg" data-act="' + kind + 'Page" data-p="' + (page - 1) + '"' + (page <= 1 ? ' disabled' : '') + '>上一页</button>' +
    nums
      .map((n) =>
        n === '…'
          ? '<span style="color:var(--txt-3);padding:0 2px">…</span>'
          : '<button class="pg' + (n === page ? ' on' : '') + '" data-act="' + kind + 'Page" data-p="' + n + '">' + n + '</button>'
      )
      .join('') +
    '<button class="pg" data-act="' + kind + 'Page" data-p="' + (page + 1) + '"' + (page >= pages ? ' disabled' : '') + '>下一页</button>' +
    '</div></div>'
  );
}

/* ─────────────── 区块浏览 ─────────────── */

async function renderExplorer(root) {
  const data = await api('/api/blocks?page=' + state.explorerPage + '&size=12');
  if (state.view !== 'explorer') return;
  const rows = (data.items || [])
    .map(
      (b) =>
        '<tr class="clickable" data-act="block" data-i="' + b.index + '">' +
        '<td class="mono">#' + b.index + '</td>' +
        '<td class="mono h-cell">' + hh(b.hash, 16, 10) + '</td>' +
        '<td class="mono">' + b.txCount + '</td>' +
        '<td class="mono">' + hh(b.merkleRoot, 10, 8) + '</td>' +
        '<td><span class="tag line tiny">' + esc(b.miner) + '</span></td>' +
        '<td class="mono">' + b.nonce + '</td>' +
        '<td class="mono">' + fmtTime(b.timestamp) + '</td>' +
        '</tr>'
    )
    .join('');

  root.innerHTML =
    '<div class="panel"><div class="panel-hd"><h2>区块浏览</h2><div class="hd-actions"><span class="hd-note">当前高度 ' + data.total + ' · 单块最多 3 笔存证</span>' +
    '<button class="btn ghost sm" data-act="reloadExplorer">刷新</button></div></div>' +
    '<div class="panel-bd tight">' +
    (rows
      ? '<div class="table-wrap"><table class="grid"><thead><tr><th>高度</th><th>区块哈希</th><th>交易数</th><th>Merkle 根</th><th>出块节点</th><th>Nonce</th><th>时间戳</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
      : '<div class="empty">链上暂无区块</div>') +
    pager(data.total, data.page, data.size, 'explorer') +
    '</div></div>' +
    '<div class="notice"><b>说明：</b>区块哈希由区块高度、时间戳、父哈希、Merkle 根、Nonce 与出块节点六项拼接后做 SHA-256 计算，任一字段被修改都会导致哈希不再满足前导零难度要求，且与后继区块的父哈希断裂。</div>';
}

/* ─────────────── 节点监控 ─────────────── */

async function renderNodes(root) {
  const [ov, logs] = await Promise.all([api('/api/overview'), api('/api/logs?limit=80')]);
  state.overview = ov;
  state.logCache = logs.items || [];
  applyChrome(ov);
  if (state.view !== 'nodes') return;

  const cards = (ov.nodes || [])
    .map((n) => {
      const peers = n.peers || [];
      const online = peers.filter((p) => p.online).length;
      const lat = peers.filter((p) => p.online).map((p) => p.latency);
      const avg = lat.length ? Math.round(lat.reduce((a, b) => a + b, 0) / lat.length) : null;
      return (
        '<div class="node-card">' +
        '<div class="nc-hd"><span class="nc-id">' + n.id + '</span>' +
        (n.online ? tagOf('在线', 'ok tiny') : tagOf('离线', 'bad tiny')) + '</div>' +
        '<div class="nc-name">' + esc(n.name) + '</div>' +
        '<div class="nc-org">' + esc(n.org) + '</div>' +
        '<div class="nc-stats">' +
        '<div>区块高度<b>' + (n.online ? n.height : '—') + '</b></div>' +
        '<div>存证总量<b>' + (n.online ? num(ov.network.txCount) : '—') + '</b></div>' +
        '<div>对等连接<b>' + (n.online ? online + '/3' : '—') + '</b></div>' +
        '<div>平均延迟<b>' + (avg == null ? '—' : avg + ' ms') + '</b></div>' +
        '<div>运行时长<b>' + (n.online ? ago(n.uptime * 1000) : '—') + '</b></div>' +
        '<div>数据校验<b style="color:' + (n.integrity ? 'var(--bad)' : 'var(--ok)') + '">' + (n.integrity ? '异常' : '通过') + '</b></div>' +
        '</div></div>'
      );
    })
    .join('');

  const peerIds = ['N1', 'N2', 'N3', 'N4'];
  const peerRows = (ov.nodes || [])
    .map((n) => {
      const cells = peerIds
        .map((pid) => {
          if (pid === n.id) return '<td class="muted" style="color:var(--line)">—</td>';
          const p = (n.peers || []).find((x) => x.id === pid);
          if (!p) return '<td class="muted">—</td>';
          return '<td class="mono">' + (p.online ? p.latency + ' ms · #' + p.height : '<span style="color:var(--bad)">不可达</span>') + '</td>';
        })
        .join('');
      return '<tr><td><span class="tag info tiny">' + n.id + '</span></td>' + cells + '</tr>';
    })
    .join('');

  const peerHead = peerIds.map((id) => '<th>' + id + '</th>').join('');

  root.innerHTML =
    '<div class="node-cards">' + cards + '</div>' +
    '<div class="cols c-2">' +
    '<div class="panel" style="margin-bottom:12px"><div class="panel-hd"><h2>运行日志</h2><div class="hd-actions">' +
    ['ALL', 'N1', 'N2', 'N3', 'N4']
      .map((f) => '<button class="pg' + (state.logFilter === f ? ' on' : '') + '" data-act="logFilter" data-f="' + f + '">' + (f === 'ALL' ? '全部' : f) + '</button>')
      .join('') +
    '</div></div><div class="panel-bd tight"><div class="log-box" id="logBox">' + logRows(state.logCache, state.logFilter) + '</div></div></div>' +
    '<div class="panel" style="margin-bottom:12px"><div class="panel-hd"><h2>节点间可达性</h2><span class="hd-note">行节点发起 / 列节点响应</span></div>' +
    '<div class="panel-bd tight"><table class="grid"><thead><tr><th>节点</th>' + peerHead + '</tr></thead><tbody>' + peerRows + '</tbody></table></div>' +
    '<div class="panel-bd" style="padding-top:10px"><div style="font-size:11.5px;color:var(--txt-3);line-height:1.8">' +
    '节点每 5 秒互相探活一次，高度落后的节点会自动向对等节点拉取缺失区块并逐块校验，校验不通过的数据不会写入本地账本。' +
    '</div></div></div>' +
    '</div>';
}

function logRows(list, filter) {
  const rows = (list || []).filter((l) => filter === 'ALL' || l.node === filter);
  if (!rows.length) return '<div class="empty">暂无日志</div>';
  return rows
    .map(
      (l) =>
        '<div class="log-row"><span class="lt">' + fmtClock(new Date(l.t)) + '</span>' +
        '<span class="ln">' + esc(l.node) + '</span>' +
        '<span class="lv ' + esc(l.level) + '">' + esc(l.level) + '</span>' +
        '<span class="lm">' + esc(l.msg) + '</span></div>'
    )
    .join('');
}

/* ─────────────── 上链登记 ─────────────── */

async function renderSubmit(root) {
  const stagesObj = (state.meta && state.meta.stages) || {};
  const stages = Object.keys(stagesObj)
    .filter((k) => k !== 'ARCHIVE_AMEND')
    .map((k) => Object.assign({ key: k }, stagesObj[k]));
  const products = state.meta.products || [];
  const nowLocal = (() => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
  })();

  root.innerHTML =
    '<div class="cols c-2">' +
    '<div class="panel" style="margin-bottom:12px"><div class="panel-hd"><h2>存证上链登记</h2><span class="hd-note">提交后由共识节点即时出块</span></div>' +
    '<div class="panel-bd">' +
    '<div class="form-grid">' +
    field('批次号', '<input id="f-batchNo" type="text" list="batchList" value="FR-WN-2026-0075" placeholder="如 FR-WN-2026-0075">' +
      '<datalist id="batchList">' + products.map((p) => '<option value="' + esc(p.batchNo) + '">' + esc(p.name) + '</option>').join('') + '</datalist>', true) +
    field('业务环节', '<select id="f-stage">' + stages.map((s) => '<option value="' + s.key + '"' + (s.key === 'BONDED_STORAGE' ? ' selected' : '') + '>' + esc(s.label) + '</option>').join('') + '</select>', true) +
    field('商品名称', '<input id="f-productName" type="text" value="拉菲传奇波尔多干红 2019" placeholder="与批次档案保持一致">', true) +
    field('提交机构', '<input id="f-org" type="text" value="海南自贸港保税仓储服务有限公司">', true) +
    field('操作人', '<input id="f-operator" type="text" value="何俊" placeholder="经办人姓名">', false) +
    field('发生地点', '<input id="f-location" type="text" value="洋浦综保区恒温库 D1" placeholder="口岸 / 仓库 / 场站">', true) +
    field('单证类型', '<input id="f-docType" type="text" value="入库单" readonly style="background:var(--bg-3);color:var(--txt-2)">', false) +
    field('单证编号', '<input id="f-docNo" type="text" value="" placeholder="如 RK-2026-21188">', true) +
    field('发生时间', '<input id="f-occurredAt" type="datetime-local" value="' + nowLocal + '">', true) +
    field('备注', '<input id="f-remark" type="text" value="" placeholder="非必填，随存证一并上链">', false) +
    '</div>' +
    '<div style="display:flex;gap:8px;align-items:center;margin-top:14px;padding-top:12px;border-top:1px solid var(--line-2)">' +
    '<button class="btn" data-act="doSubmit">提交并上链</button>' +
    '<button class="btn ghost" data-act="resetForm">重置</button>' +
    '<span style="font-size:11.5px;color:var(--txt-3);margin-left:4px">上链后不可修改，请核对单证编号</span>' +
    '</div>' +
    '<div id="submitResult"></div>' +
    '</div></div>' +
    '<div>' +
    '<div class="panel" style="margin-bottom:12px"><div class="panel-hd"><h2>待上链数据预览</h2></div><div class="panel-bd">' +
    '<div class="hash-block" id="payloadPreview" style="max-height:290px;overflow:auto"></div></div></div>' +
    '<div class="panel" style="margin-bottom:12px"><div class="panel-hd"><h2>上链规则</h2></div><div class="panel-bd">' +
    '<div style="font-size:11.5px;color:var(--txt-2);line-height:1.9">' +
    '1. 存证内容序列化后计算 SHA-256，作为交易哈希 TxID；<br>' +
    '2. 交易即时打包出块，四个节点各自校验后写入本地账本；<br>' +
    '3. 单证原文不上链，仅上链哈希与业务要素，原文留存于业务系统；<br>' +
    '4. 跨境商品需按环节顺序登记，前置环节未上链不影响提交，但溯源时会提示流程未闭环。' +
    '</div></div></div>' +
    '</div></div>';

  const stageSel = $('#f-stage');
  const syncStage = () => {
    const info = state.meta.stages[stageSel.value];
    $('#f-docType').value = info ? info.docType : '';
    updatePreview();
  };
  stageSel.addEventListener('change', syncStage);

  const batchInput = $('#f-batchNo');
  batchInput.addEventListener('change', () => {
    const p = (state.meta.products || []).find((x) => x.batchNo === batchInput.value.trim());
    if (p) $('#f-productName').value = p.name;
    updatePreview();
  });

  ['f-batchNo', 'f-productName', 'f-org', 'f-operator', 'f-location', 'f-docNo', 'f-remark', 'f-occurredAt'].forEach((id) => {
    const el = $('#' + id);
    if (el) el.addEventListener('input', updatePreview);
  });

  syncStage();
}

function field(label, control, required) {
  return '<div class="field"><label>' + esc(label) + (required ? '<span class="req">*</span>' : '') + '</label>' + control + '</div>';
}

function collectPayload() {
  const g = (id) => {
    const el = $('#' + id);
    return el ? el.value.trim() : '';
  };
  const meta = (state.meta.products || []).find((p) => p.batchNo === g('f-batchNo')) || {};
  const occurred = g('f-occurredAt');
  return {
    batchNo: g('f-batchNo'),
    productName: g('f-productName') || meta.name || '',
    stage: $('#f-stage') ? $('#f-stage').value : '',
    org: g('f-org'),
    operator: g('f-operator'),
    location: g('f-location'),
    docType: g('f-docType'),
    docNo: g('f-docNo'),
    occurredAt: occurred ? occurred + ':00+08:00' : '',
    remark: g('f-remark'),
  };
}

function updatePreview() {
  const box = $('#payloadPreview');
  if (!box) return;
  const p = collectPayload();
  const info = (state.meta.stages || {})[p.stage];
  const lines = [];
  lines.push('{"batchNo": "' + p.batchNo + '",');
  lines.push(' "productName": "' + p.productName + '",');
  lines.push(' "stage": "' + p.stage + '",  // ' + (info ? info.label : ''));
  lines.push(' "docType": "' + p.docType + '",');
  lines.push(' "docNo": "' + p.docNo + '",');
  lines.push(' "org": "' + p.org + '",');
  lines.push(' "operator": "' + p.operator + '",');
  lines.push(' "location": "' + p.location + '",');
  lines.push(' "occurredAt": "' + p.occurredAt + '",');
  lines.push(' "remark": "' + p.remark + '"}');
  box.innerHTML = '<div style="color:var(--txt-3);margin-bottom:5px;font-size:10.5px">payload · application/json</div>' + esc(lines.join('\n')).replace(/\n/g, '<br>');
}

async function doSubmit() {
  if (state.submitting) return;
  const payload = collectPayload();
  if (!payload.batchNo || !payload.productName || !payload.docNo) {
    toast('批次号、商品名称、单证编号不能为空', 'bad');
    return;
  }
  state.submitting = true;
  const btn = $('[data-act="doSubmit"]');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '正在出块…';
  }
  try {
    const res = await api('/api/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload: payload, submitter: payload.org }),
    });
    const box = $('#submitResult');
    if (box) {
      box.innerHTML =
        '<div class="notice" style="margin-top:12px;border-left-color:var(--ok);background:var(--ok-bg)"><div style="width:100%">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">' +
        '<b>存证已上链</b>' + tagOf(res.confirmations.count + '/4 节点确认', 'ok') + '</div>' +
        '<div class="mono" style="font-size:11px;color:var(--txt-2);line-height:1.9">' +
        'TxID&nbsp;&nbsp; ' + esc(res.txid) + '<br>' +
        '区块&nbsp;&nbsp; #' + res.blockIndex + ' · ' + esc(hh(res.blockHash, 14, 10)) + '<br>' +
        '出块&nbsp;&nbsp; ' + esc(res.node) + ' ' + esc(res.nodeName) + ' · nonce ' + res.nonce + ' · ' + res.minedMs + ' ms' +
        '</div>' +
        '<div style="margin-top:8px"><a class="link-btn" data-act="block" data-i="' + res.blockIndex + '">查看区块</a>' +
        '<span style="margin:0 8px;color:var(--line)">|</span>' +
        '<a class="link-btn" data-act="trace" data-batch="' + esc(payload.batchNo) + '">查看该批次溯源</a></div>' +
        '</div></div>';
    }
    toast('存证上链成功，已获得 ' + res.confirmations.count + ' 个节点确认', 'ok');
    if (state.overview) {
      state.overview.network.txCount += 1;
      state.overview.network.height = res.blockIndex;
    }
  } catch (e) {
    toast(e.message, 'bad');
  } finally {
    state.submitting = false;
    if (btn) {
      btn.disabled = false;
      btn.textContent = '提交并上链';
    }
  }
}

/* ─────────────── 抽屉：区块 / 存证 ─────────────── */

async function openBlockDrawer(index) {
  openDrawer('区块 #' + index + ' 详情', '<div class="skeleton">读取区块数据…</div>');
  try {
    const b = await api('/api/block/' + index);
    const body = $('.drawer-bd');
    if (!body) return;
    const txRows = b.txs
      .map(
        (t) =>
          '<tr class="clickable" data-act="tx" data-id="' + esc(t.txid) + '">' +
          '<td class="mono">' + esc(t.payload.ref || '—') + '</td>' +
          '<td>' + esc(t.payload.stageLabel || t.type) + '</td>' +
          '<td style="max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(t.payload.productName || '—') + '</td>' +
          '<td class="mono">' + hh(t.txid, 6, 4) + '</td>' +
          '</tr>'
      )
      .join('');

    const layers = b.merkleLayers || [];
    const merkleHtml = layers
      .map(
        (layer, i) =>
          '<div style="margin-bottom:4px"><div style="font-size:10.5px;color:var(--txt-3);font-family:var(--mono);margin-bottom:1px">' +
          (i === layers.length - 1 ? 'root' : 'L' + i) + '</div>' +
          layer
            .map((h) => '<div class="merkle-row"><span class="lv"></span><span class="hx">' + esc(h) + '</span></div>')
            .join('') +
          '</div>'
      )
      .join('');

    body.innerHTML =
      '<div class="d-sec"><div class="d-sec-t">区块头</div>' +
      '<dl class="kv kv-2">' +
      '<dt>高度</dt><dd class="mono">#' + b.index + '</dd>' +
      '<dt>出块节点</dt><dd>' + esc(b.miner) + '</dd>' +
      '<dt>时间戳</dt><dd class="mono">' + fmtTime(b.timestamp) + '</dd>' +
      '<dt>Nonce</dt><dd class="mono">' + b.nonce + '</dd>' +
      '<dt>交易数</dt><dd class="mono">' + b.txCount + '</dd>' +
      '<dt>目标难度</dt><dd class="mono">' + '0'.repeat(b.difficulty || 4) + '<span class="muted" style="font-family:inherit"> · 前导 ' + (b.difficulty || 4) + ' 位</span></dd>' +
      '</dl>' +
      '<div style="margin-top:9px"><div style="font-size:10.5px;color:var(--txt-3);margin-bottom:3px">区块哈希</div>' +
      '<div class="hash-block">' + esc(b.hash) + '</div></div>' +
      '<div style="margin-top:7px"><div style="font-size:10.5px;color:var(--txt-3);margin-bottom:3px">父哈希</div>' +
      '<div class="hash-block">' + esc(b.prevHash) + '</div></div>' +
      '</div>' +
      '<div class="d-sec"><div class="d-sec-t">共识状态</div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">' +
      tagOf(b.confirmations.count + ' / ' + b.confirmations.total + ' 节点确认', b.confirmations.count === b.confirmations.total ? 'ok' : 'warn') +
      '<span class="mono muted" style="font-size:11px">' + (b.confirmations.nodes || []).join(' · ') + '</span>' +
      '</div>' +
      (b.meta && b.meta.minedMs != null ? '<div class="muted" style="font-size:11px;margin-top:6px">本块出块耗时 ' + b.meta.minedMs + ' ms</div>' : '') +
      '</div>' +
      '<div class="d-sec"><div class="d-sec-t">Merkle 树（' + layers.length + ' 层）</div>' + merkleHtml + '</div>' +
      '<div class="d-sec"><div class="d-sec-t">区块内交易</div>' +
      '<div class="table-wrap"><table class="grid"><thead><tr><th>存证编号</th><th>环节</th><th>商品</th><th>TxID</th></tr></thead><tbody>' + txRows + '</tbody></table></div>';
  } catch (e) {
    const body = $('.drawer-bd');
    if (body) body.innerHTML = '<div class="empty">' + esc(e.message) + '</div>';
  }
}

async function openTxDrawer(txid) {
  openDrawer('存证校验', '<div class="skeleton">校验中…</div>');
  try {
    const d = await api('/api/verify/' + txid);
    const body = $('.drawer-bd');
    if (!body) return;
    if (!d.found) {
      body.innerHTML = '<div class="empty">链上未找到该交易</div>';
      return;
    }
    const p = d.payload;
    body.innerHTML =
      '<div class="d-sec"><div style="display:flex;gap:8px;align-items:center;margin-bottom:8px">' +
      (d.matches ? tagOf('哈希校验通过', 'ok') : tagOf('哈希校验失败', 'bad')) +
      tagOf(d.confirmations.count + '/' + d.confirmations.total + ' 节点确认', d.confirmations.count === d.confirmations.total ? 'ok' : 'warn') +
      '</div>' +
      '<div style="font-size:13px;font-weight:600">' + esc(p.productName) + '</div>' +
      '<div class="muted" style="font-size:11.5px;margin-top:3px">' + esc(p.stageLabel) + ' · ' + esc(p.org) + '</div>' +
      '</div>' +
      '<div class="d-sec"><div class="d-sec-t">存证要素</div>' +
      '<dl class="kv kv-2">' +
      '<dt>存证编号</dt><dd class="mono">' + esc(p.ref) + '</dd>' +
      '<dt>批次号</dt><dd class="mono">' + esc(p.batchNo) + '</dd>' +
      '<dt>单证类型</dt><dd>' + esc(p.docType) + '</dd>' +
      '<dt>单证编号</dt><dd class="mono">' + esc(p.docNo) + '</dd>' +
      '<dt>发生时间</dt><dd class="mono">' + fmtTime(p.occurredAt) + '</dd>' +
      '<dt>发生地点</dt><dd>' + esc(p.location) + '</dd>' +
      '<dt>操作人</dt><dd>' + esc(p.operator || '—') + '</dd>' +
      '<dt>提交机构</dt><dd>' + esc(d.submitter) + '</dd>' +
      '</dl>' +
      (p.remark ? '<div style="margin-top:8px;font-size:11.5px;color:var(--txt-2)">备注：' + esc(p.remark) + '</div>' : '') +
      '</div>' +
      '<div class="d-sec"><div class="d-sec-t">哈希核对</div>' +
      '<div style="font-size:10.5px;color:var(--txt-3);margin-bottom:3px">链上 TxID</div>' +
      '<div class="hash-block">' + esc(d.txid) + '</div>' +
      '<div style="font-size:10.5px;color:var(--txt-3);margin:7px 0 3px">按存证内容重新计算</div>' +
      '<div class="hash-block" style="border-color:' + (d.matches ? 'var(--ok-line)' : 'var(--bad-line)') + ';background:' + (d.matches ? 'var(--ok-bg)' : 'var(--bad-bg)') + '">' + esc(d.recomputed) + '</div>' +
      '</div>' +
      '<div class="d-sec"><div class="d-sec-t">所在区块</div>' +
      '<dl class="kv"><dt>区块高度</dt><dd class="mono">#' + d.blockIndex + '</dd>' +
      '<dt>区块哈希</dt><dd class="mono" style="font-size:10.5px">' + esc(d.blockHash) + '</dd>' +
      '<dt>Merkle 根</dt><dd class="mono" style="font-size:10.5px">' + esc(d.merkleRoot) + '</dd>' +
      '<dt>Merkle 路径</dt><dd class="mono">' + (d.merkleProof.length ? d.merkleProof.length + ' 层' : '叶子节点（单笔交易块）') + '</dd>' +
      '</dl></div>' +
      '<div class="d-sec"><div class="d-sec-t">原始存证内容</div>' +
      '<div class="hash-block" style="white-space:pre-wrap">' + esc(JSON.stringify(p, null, 2)) + '</div></div>';
  } catch (e) {
    const body = $('.drawer-bd');
    if (body) body.innerHTML = '<div class="empty">' + esc(e.message) + '</div>';
  }
}

function openDrawer(title, html, foot) {
  const d = $('#drawer');
  d.innerHTML =
    '<div class="drawer-hd"><h3>' + esc(title) + '</h3><button class="drawer-close" data-act="closeDrawer" aria-label="关闭">×</button></div>' +
    '<div class="drawer-bd">' + html + '</div>' +
    (foot ? '<div class="drawer-ft">' + foot + '</div>' : '');
  d.classList.add('on');
  d.setAttribute('aria-hidden', 'false');
  $('#mask').classList.add('on');
}

function closeDrawer() {
  $('#drawer').classList.remove('on');
  $('#drawer').setAttribute('aria-hidden', 'true');
  $('#mask').classList.remove('on');
}

/* ─────────────── 批次档案（可写） ─────────────── */

async function renderRegistry(root) {
  const [data, amend] = await Promise.all([api('/api/registry'), api('/api/evidence?q=AM-&size=12')]);
  state.registry = data.items || [];
  const cnt = $('.nav-item[data-view="registry"] .cnt');
  if (cnt) cnt.textContent = state.registry.length;

  const ell = (w) => 'max-width:' + w + 'px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';

  const rows = state.registry
    .map(
      (r) =>
        '<tr class="clickable" data-act="regEdit" data-batch="' + esc(r.batchNo) + '">' +
        '<td class="mono">' + esc(r.batchNo) + '</td>' +
        '<td style="' + ell(260) + '">' + esc(r.name || '—') + '</td>' +
        '<td>' + esc(r.origin || '—') + '</td>' +
        '<td style="' + ell(190) + '">' + esc(r.spec || '—') + '</td>' +
        '<td class="mono right">' + num(r.qty) + '<span class="muted"> ' + esc(r.unit || '') + '</span></td>' +
        '<td class="dim" style="' + ell(200) + '">' + esc(r.importer || '—') + '</td>' +
        '<td class="mono center">' + (r.evidenceCount || 0) + '</td>' +
        '<td class="mono dim">' + fmtTime(r.updatedAt) + '</td>' +
        '<td class="center"><span class="link-btn" data-act="regEdit" data-batch="' + esc(r.batchNo) + '">编辑</span></td>' +
        '</tr>'
    )
    .join('');

  const amendRows = ((amend && amend.items) || [])
    .filter((it) => it.stage === 'ARCHIVE_AMEND')
    .map(
      (it) =>
        '<tr class="clickable" data-act="tx" data-id="' + esc(it.txid) + '">' +
        '<td class="mono dim">' + fmtTime(it.occurredAt) + '</td>' +
        '<td class="mono">' + esc(it.batchNo) + '</td>' +
        '<td style="' + ell(300) + '">' + esc(it.remark || '—') + '</td>' +
        '<td class="mono dim">' + esc(it.org || '—') + '</td>' +
        '<td class="mono">#' + it.blockIndex + '</td>' +
        '<td class="mono dim">' + hh(it.txid, 6, 4) + '</td>' +
        '</tr>'
    )
    .join('');

  root.innerHTML =
    '<div class="panel">' +
    '<div class="panel-hd"><h2>批次档案</h2>' +
    '<div class="hd-actions"><span class="hd-note">共 ' + state.registry.length + ' 个批次 · 点击行修改</span>' +
    '<button class="btn sm" data-act="regNew">新增批次</button></div></div>' +
    '<div class="panel-bd tight"><div class="table-wrap"><table class="grid">' +
    '<thead><tr><th>批次号</th><th>品名</th><th>原产地</th><th>规格</th><th class="right">数量</th><th>进口商</th><th class="center">存证</th><th>更新时间</th><th></th></tr></thead>' +
    '<tbody>' + (rows || '<tr><td colspan="9"><div class="empty">暂无批次档案</div></td></tr>') + '</tbody>' +
    '</table></div></div>' +
    '<div class="reg-bar">保存后由网关追加一条「档案变更」存证写入四个节点，链上只增不改，原值仍可在存证台账里逐条核对。' +
    '<span class="mono">' + esc(data.savedAt ? fmtTime(data.savedAt) : '') + '</span></div>' +
    '</div>' +
    '<div class="panel" style="margin-bottom:0"><div class="panel-hd"><h2>档案变更留痕</h2>' +
    '<span class="hd-note">链上变更存证 · 点击查看校验详情</span></div>' +
    '<div class="panel-bd tight"><div class="table-wrap"><table class="grid">' +
    '<thead><tr><th>时间</th><th>批次号</th><th>变更内容</th><th>提交机构</th><th>区块</th><th>TxID</th></tr></thead>' +
    '<tbody>' + (amendRows || '<tr><td colspan="6"><div class="empty">还没有档案变更记录</div></td></tr>') + '</tbody>' +
    '</table></div></div></div>';
}

function openRegistryDrawer(batchNo) {
  const isNew = !batchNo;
  const row = (isNew ? null : (state.registry || []).find((r) => r.batchNo === batchNo));
  if (!isNew && !row) {
    toast('未找到该批次档案', 'bad');
    return;
  }
  state.regEditing = isNew ? null : batchNo;
  const v = (k) => (row && row[k] != null ? row[k] : '');

  const field = (id, label, value, opts) => {
    const o = opts || {};
    return (
      '<div class="field' + (o.span ? ' span-2' : '') + '"><label>' + label + (o.req ? '<span class="req">*</span>' : '') + '</label>' +
      '<input id="' + id + '" type="text" class="' + (o.mono ? 'mono' : '') + '" value="' + esc(value) + '"' +
      (o.readonly ? ' readonly' : '') + (o.placeholder ? ' placeholder="' + esc(o.placeholder) + '"' : '') + '></div>'
    );
  };

  const body =
    '<div class="d-sec">' +
    '<div class="d-sec-t">档案状态</div>' +
    '<div class="reg-meta">' +
    (isNew
      ? '新建批次档案，保存后立即生效'
      : '修订 r' + (row.revision || 1) + ' · 最后修改 ' + fmtTime(row.updatedAt) + ' · ' + esc(row.updatedBy || '—') +
        (row.amendCount ? ' · 变更存证 ' + row.amendCount + ' 条' : '')) +
    '</div></div>' +
    '<div class="d-sec"><div class="d-sec-t">批次与品名</div><div class="form-grid">' +
    field('r-batchNo', '批次号', isNew ? '' : row.batchNo, { req: true, mono: true, readonly: !isNew, placeholder: 'FR-WN-2026-0099' }) +
    field('r-name', '品名', v('name'), { req: true }) +
    field('r-brand', '品牌', v('brand')) +
    field('r-hsCode', 'HS 编码', v('hsCode'), { mono: true, placeholder: '10 位海关商品编码' }) +
    '</div></div>' +
    '<div class="d-sec"><div class="d-sec-t">规格与产地</div><div class="form-grid">' +
    field('r-origin', '原产地', v('origin')) +
    field('r-spec', '规格', v('spec')) +
    field('r-qty', '数量', v('qty'), { mono: true }) +
    field('r-unit', '单位', v('unit') || '箱') +
    '</div></div>' +
    '<div class="d-sec"><div class="d-sec-t">贸易信息</div><div class="form-grid">' +
    field('r-importer', '进口商', v('importer'), { span: true }) +
    field('r-supplier', '境外供应商', v('supplier'), { span: true }) +
    field('r-tradeMode', '贸易方式', v('tradeMode'), { span: true, placeholder: '1210 保税电商 / 0110 一般贸易' }) +
    '</div></div>' +
    '<div class="reg-hint">保存后系统会以「档案变更」存证把本次修改写入四个节点，链上只增不改；批次号是主键，建好之后不能再改。</div>';

  const foot =
    '<button class="btn" data-act="regSave">保存并上链</button>' +
    '<button class="btn ghost" data-act="closeDrawer">取消</button>' +
    (isNew ? '' : '<button class="btn danger" data-act="regDelete" data-batch="' + esc(row.batchNo) + '">删除批次</button>');

  openDrawer(isNew ? '新增批次档案' : '批次档案 · ' + row.batchNo, body, foot);
}

async function saveRegistry() {
  const val = (id) => (($('#' + id) || {}).value || '').trim();
  const isNew = !state.regEditing;
  const batchNo = (isNew ? val('r-batchNo') : state.regEditing).toUpperCase();
  const patch = {
    name: val('r-name'),
    brand: val('r-brand'),
    hsCode: val('r-hsCode'),
    origin: val('r-origin'),
    spec: val('r-spec'),
    qty: val('r-qty'),
    unit: val('r-unit'),
    importer: val('r-importer'),
    supplier: val('r-supplier'),
    tradeMode: val('r-tradeMode'),
  };

  const btn = $('[data-act="regSave"]');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '写入中…';
  }

  try {
    const res = isNew
      ? await api('/api/registry', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ row: Object.assign({ batchNo: batchNo }, patch), operator: OPERATOR, clientId: CLIENT_ID }),
        })
      : await api('/api/registry/' + encodeURIComponent(batchNo), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ patch: patch, operator: OPERATOR, clientId: CLIENT_ID }),
        });

    if (res.unchanged) {
      toast('内容没有变化，未提交存证');
      closeDrawer();
      return;
    }

    const n = (res.changes || []).length;
    const blk = res.tx && res.tx.blockIndex != null ? '，变更存证 #' + res.tx.blockIndex : '';
    const fail = res.tx && res.tx.error ? '（上链失败：' + res.tx.error + '，档案已保存）' : '';
    toast((isNew ? '已新增 ' + batchNo : '已保存 ' + (n ? n + ' 项修改' : '档案')) + blk + fail, fail ? 'bad' : 'ok');

    closeDrawer();
    api('/api/overview').then(applyChrome).catch(function () {});
    if (state.view === 'registry') await renderRegistry($('#view'));
  } catch (e) {
    toast(e.message, 'bad');
    if (btn) {
      btn.disabled = false;
      btn.textContent = '保存并上链';
    }
  }
}

async function deleteRegistry(batchNo) {
  const ok = window.confirm('确认删除批次「' + batchNo + '」的档案？\n\n档案会从可写库里移除，同时写一条删除存证，链上历史仍可查。');
  if (!ok) return;
  try {
    const res = await api('/api/registry/' + encodeURIComponent(batchNo), {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operator: OPERATOR, clientId: CLIENT_ID }),
    });
    toast('已删除 ' + batchNo + (res.tx && res.tx.blockIndex != null ? '，删除存证 #' + res.tx.blockIndex : ''), 'ok');
    closeDrawer();
    api('/api/overview').then(applyChrome).catch(function () {});
    if (state.view === 'registry') await renderRegistry($('#view'));
  } catch (e) {
    toast(e.message, 'bad');
  }
}

/* ─────────────── 前后端实时同步（SSE） ─────────────── */

function softRefresh(views) {
  if (views.indexOf(state.view) < 0) return;
  // 正在编辑表单时不要覆盖用户输入
  if (state.view === 'registry' && $('#drawer').classList.contains('on')) return;
  const el = $('#view');
  const scroll = el.scrollTop;
  api('/api/overview').then(applyChrome).catch(function () {});
  Promise.resolve(routes[state.view](el))
    .then(function () {
      el.scrollTop = scroll;
    })
    .catch(function () {});
}

function connectEvents() {
  if (!window.EventSource) return;
  let es;
  try {
    es = new EventSource('/api/events');
  } catch (e) {
    return;
  }
  es.onmessage = function (msg) {
    let evt;
    try {
      evt = JSON.parse(msg.data);
    } catch (e) {
      return;
    }
    if (!evt || evt.kind === 'hello') return;
    const mine = evt.clientId && evt.clientId === CLIENT_ID;

    if (evt.kind === 'registry') {
      if (!mine) {
        const act = evt.action === 'delete' ? '删除' : evt.action === 'create' ? '新增' : '修改';
        toast('批次 ' + evt.batchNo + ' 已被其他窗口' + act + '，正在同步', 'ok');
      }
      softRefresh(['registry', 'trace', 'overview']);
    } else if (evt.kind === 'ledger') {
      if (!mine) toast('链上新增存证，区块 #' + evt.blockIndex, 'ok');
      softRefresh(['ledger', 'explorer', 'overview', 'nodes']);
    }
  };
  es.onerror = function () {
    /* 断线后浏览器会按 retry 自动重连 */
  };
}

/* ─────────────── 路由与事件 ─────────────── */


const CRUMBS = {
  overview: ['监管业务', '运行总览'],
  trace: ['监管业务', '商品溯源查询'],
  registry: ['监管业务', '批次档案'],
  ledger: ['监管业务', '存证台账'],
  submit: ['监管业务', '存证上链登记'],
  explorer: ['链网运维', '区块浏览'],
  nodes: ['链网运维', '节点监控'],
};

const routes = {
  overview: renderOverview,
  trace: renderTrace,
  registry: renderRegistry,
  ledger: renderLedger,
  submit: renderSubmit,
  explorer: renderExplorer,
  nodes: renderNodes,
};

async function route() {
  const name = (location.hash || '').replace(/^#\/?/, '') || 'overview';
  const view = routes[name] ? name : 'overview';
  state.view = view;

  document.querySelectorAll('.nav-item').forEach((a) => a.classList.toggle('on', a.dataset.view === view));
  const crumb = CRUMBS[view];
  $('#crumb').innerHTML = '<span class="muted">' + esc(crumb[0]) + '</span><span class="sep">/</span><strong>' + esc(crumb[1]) + '</strong>';

  api('/api/overview').then(applyChrome).catch(function () {});
  const el = $('#view');
  el.innerHTML = '<div class="skeleton">正在读取链上数据…</div>';
  try {
    await routes[view](el);
  } catch (e) {
    el.innerHTML = '<div class="panel"><div class="panel-bd"><div class="empty">' + esc(e.message) + '<br><span style="font-size:11.5px">请确认四个节点进程与网关是否正常运行</span></div></div></div>';
  }
  startPolling();
}

function startPolling() {
  clearInterval(state.timer);
  state.timer = setInterval(async () => {
    try {
      if (state.view === 'overview') {
        const ov = await api('/api/overview');
        if (state.view !== 'overview') return;
        applyChrome(ov);
        const scroll = $('#view').scrollTop;
        await renderOverview($('#view'));
        $('#view').scrollTop = scroll;
      } else if (state.view === 'nodes') {
        const scroll = $('#view').scrollTop;
        await renderNodes($('#view'));
        $('#view').scrollTop = scroll;
      }
    } catch (e) {
      /* 轮询失败静默处理，下次再试 */
    }
  }, 5000);
}

document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;

  if (act === 'block') {
    openBlockDrawer(el.dataset.i);
  } else if (act === 'tx') {
    e.stopPropagation();
    openTxDrawer(el.dataset.id);
  } else if (act === 'closeDrawer') {
    closeDrawer();
  } else if (act === 'trace') {
    const batch = el.dataset.batch;
    state.traceBatch = batch;
    if (location.hash !== '#/trace') {
      location.hash = '#/trace';
    } else {
      const input = $('#traceInput');
      if (input) input.value = batch;
      await loadTrace(batch);
    }
  } else if (act === 'doTrace') {
    const v = ($('#traceInput') || {}).value || '';
    if (!v.trim()) {
      toast('请输入批次号', 'bad');
      return;
    }
    await loadTrace(v.trim());
  } else if (act === 'clearTrace') {
    const input = $('#traceInput');
    if (input) input.value = '';
    $('#traceResult').innerHTML = '<div class="panel"><div class="panel-bd"><div class="empty">请输入批次号后查询</div></div></div>';
  } else if (act === 'ledgerSearch' || act === 'ledgerPage') {
    if (act === 'ledgerSearch') {
      state.ledgerQ = (($('#ledgerQ') || {}).value || '').trim();
      state.ledgerPage = 1;
    } else {
      state.ledgerPage = Number(el.dataset.p);
    }
    await loadLedger();
  } else if (act === 'ledgerReset') {
    state.ledgerQ = '';
    state.ledgerPage = 1;
    await renderLedger($('#view'));
  } else if (act === 'explorerPage') {
    state.explorerPage = Number(el.dataset.p);
    await renderExplorer($('#view'));
  } else if (act === 'reloadExplorer') {
    await renderExplorer($('#view'));
  } else if (act === 'logFilter') {
    state.logFilter = el.dataset.f;
    document.querySelectorAll('[data-act="logFilter"]').forEach((b) => b.classList.toggle('on', b.dataset.f === state.logFilter));
    const box = $('#logBox');
    if (box) box.innerHTML = logRows(state.logCache, state.logFilter);
  } else if (act === 'regEdit') {
    const batch = el.dataset.batch;
    if (!state.registry) {
      await renderRegistry($('#view')).catch(function () {});
    }
    openRegistryDrawer(batch);
  } else if (act === 'regNew') {
    openRegistryDrawer(null);
  } else if (act === 'regSave') {
    await saveRegistry();
  } else if (act === 'regDelete') {
    await deleteRegistry(el.dataset.batch);
  } else if (act === 'doSubmit') {
    await doSubmit();
  } else if (act === 'resetForm') {
    await renderSubmit($('#view'));
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeDrawer();
  if (e.key === 'Enter' && (e.target.id === 'traceInput' || e.target.id === 'ledgerQ')) {
    if (e.target.id === 'traceInput') $('[data-act="doTrace"]').click();
    else $('[data-act="ledgerSearch"]').click();
  }
});

$('#mask').addEventListener('click', closeDrawer);
window.addEventListener('hashchange', route);

function tickClock() {
  const el = $('#topClock');
  if (el) el.textContent = fmtClock(new Date());
}

(async function boot() {
  tickClock();
  setInterval(tickClock, 1000);
  try {
    state.meta = await api('/api/meta');
    if (state.meta.version) $('#sideChain').textContent = state.meta.chainId;
    document.title = '自贸港跨境商品溯源与存证平台 v' + state.meta.version;
  } catch (e) {
    toast('初始化失败：' + e.message, 'bad');
  }
  connectEvents();
  await route();
})();
