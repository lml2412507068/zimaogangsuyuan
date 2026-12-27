'use strict';

/**
 * 网关服务：对外提供统一 API 与前端静态资源，对内聚合 4 个链节点。
 * 监听 8080。不持有任何账本数据，所有读操作实时向节点取。
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const core = require('../contracts/core');
const seed = require('./seed');
const registry = require('./registry');

const PORT = Number(process.env.PORT || 8080);
const PUBLIC_DIR = path.join(__dirname, '..', 'frontend', 'dist');
const VERSION = '2.3.7';
const PRODUCT = '自贸港跨境商品溯源与存证系统';
const STARTED = Date.now();

// 批次档案初始化：首次运行从种子数据落盘，之后以 data/registry.json 为准
registry.load(seed.PRODUCTS);

/* ────────────────────────── 变更推送（SSE） ────────────────────────── */

const sseClients = new Set();

function broadcast(evt) {
  const line = 'data: ' + JSON.stringify(evt) + '\n\n';
  sseClients.forEach((client) => {
    try {
      client.write(line);
    } catch (e) {
      sseClients.delete(client);
    }
  });
}

registry.onChange((evt) => broadcast(Object.assign({ kind: 'registry', at: Date.now() }, evt)));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

/* ────────────────────────── 节点访问 ────────────────────────── */

function nodeGet(node, p, timeout) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port: node.port, path: p, method: 'GET', timeout: timeout || 1500 },
      (res) => {
        let raw = '';
        res.setEncoding('utf8');
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          try {
            resolve(JSON.parse(raw));
          } catch (e) {
            reject(new Error('bad json from ' + node.id));
          }
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end();
  });
}

function nodePost(node, p, body, timeout) {
  return new Promise((resolve, reject) => {
    const payload = Buffer.from(JSON.stringify(body), 'utf8');
    const req = http.request(
      {
        host: '127.0.0.1',
        port: node.port,
        path: p,
        method: 'POST',
        timeout: timeout || 3000,
        headers: { 'Content-Type': 'application/json', 'Content-Length': payload.length },
      },
      (res) => {
        let raw = '';
        res.setEncoding('utf8');
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          try {
            const parsed = JSON.parse(raw);
            if (res.statusCode >= 400) reject(new Error(parsed.error || 'node error'));
            else resolve(parsed);
          } catch (e) {
            reject(new Error('bad json from ' + node.id));
          }
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

async function collectStatus() {
  const rows = await Promise.all(
    seed.NODES.map(async (n) => {
      try {
        const s = await nodeGet(n, '/status?peers=1', 1500);
        return { config: n, status: s, online: true };
      } catch (e) {
        return { config: n, status: null, online: false };
      }
    })
  );
  return rows;
}

function onlineNodes(rows) {
  return rows.filter((r) => r.online);
}

function referenceNode(rows) {
  const online = onlineNodes(rows);
  if (online.length === 0) return null;
  return online.reduce((a, b) => ((b.status.height || 0) > (a.status.height || 0) ? b : a));
}

/* ────────────────────────── 缓存 ────────────────────────── */

const cache = new Map();
function cached(key, ttl, producer) {
  const hit = cache.get(key);
  const now = Date.now();
  if (hit && now - hit.at < ttl) return hit.value;
  const value = producer();
  cache.set(key, { at: now, value: value });
  value.catch(() => cache.delete(key));
  return value;
}

/* ────────────────────────── 业务聚合 ────────────────────────── */

const confirmCache = new Map();

async function confirmationsFor(rows, index, hash) {
  const key = index + ':' + hash;
  const hit = confirmCache.get(key);
  if (hit && Date.now() - hit.at < 4000) return hit.value;
  const results = await Promise.all(
    rows.map(async (r) => {
      if (!r.online) return null;
      try {
        const b = await nodeGet(r.config, '/block/' + index, 1000);
        return b && b.hash === hash ? r.config.id : null;
      } catch (e) {
        return null;
      }
    })
  );
  const ids = results.filter(Boolean);
  const value = { count: ids.length, nodes: ids, total: rows.length };
  confirmCache.set(key, { at: Date.now(), value: value });
  return value;
}

async function fetchTxs(rows) {
  const ref = referenceNode(rows);
  if (!ref) throw new Error('no node available');
  const data = await nodeGet(ref.config, '/txs', 3000);
  return data.items || [];
}

function summarizeTxs(items) {
  const byStage = {};
  const byBatch = {};
  const evidence = items.filter((it) => it.tx.type === 'EVIDENCE');
  evidence.forEach((it) => {
    const p = it.tx.payload || {};
    if (p.stage) byStage[p.stage] = (byStage[p.stage] || 0) + 1;
    if (p.batchNo) byBatch[p.batchNo] = (byBatch[p.batchNo] || 0) + 1;
  });
  return { byStage: byStage, byBatch: byBatch, total: evidence.length };
}

/* ────────────────────────── 路由处理 ────────────────────────── */

async function apiOverview() {
  const rows = await collectStatus();
  const ref = referenceNode(rows);
  if (!ref) return { online: false, nodes: rows.map((r) => ({ id: r.config.id, online: false })) };

  const heights = onlineNodes(rows).map((r) => r.status.height);
  const hashes = onlineNodes(rows).map((r) => r.status.lastHash);
  const consistent = new Set(hashes).size === 1;

  const items = await fetchTxs(rows);
  const summary = summarizeTxs(items);

  const from = Math.max(1, ref.status.height - 5);
  const blockData = await nodeGet(ref.config, '/blocks?from=' + from + '&limit=6', 2000);
  const recent = await Promise.all(
    (blockData.blocks || []).map(async (b) => ({
      index: b.index,
      hash: b.hash,
      timestamp: b.timestamp,
      txCount: b.txCount,
      miner: b.miner,
      minedMs: b.meta ? b.meta.minedMs : null,
      confirmations: await confirmationsFor(rows, b.index, b.hash),
    }))
  );

  const recentSorted = recent.slice().reverse();
  const last = recentSorted[0];

  return {
    online: true,
    chainId: seed.CHAIN_ID,
    version: VERSION,
    gatewayUptime: Math.floor((Date.now() - STARTED) / 1000),
    network: {
      height: Math.max.apply(null, heights),
      minHeight: Math.min.apply(null, heights),
      nodesOnline: onlineNodes(rows).length,
      nodesTotal: rows.length,
      consistent: consistent,
      lastBlockTime: ref.status.lastBlockTime,
      lastMinedMs: last ? last.minedMs : null,
      txCount: summary.total,
    },
    nodes: rows.map((r) => ({
      id: r.config.id,
      name: r.config.name,
      org: r.config.org,
      role: r.config.role,
      region: r.config.region,
      port: r.config.port,
      online: r.online,
      height: r.online ? r.status.height : null,
      lastHash: r.online ? r.status.lastHash : null,
      uptime: r.online ? r.status.uptime : null,
      integrity: r.online ? r.status.integrity : null,
      peers: r.online ? r.status.peerDetail : [],
    })),
    recentBlocks: recentSorted,
    stages: summary.byStage,
    batches: summary.byBatch,
  };
}

async function apiBlocks(query) {
  const rows = await collectStatus();
  const ref = referenceNode(rows);
  if (!ref) throw new Error('no node available');
  const page = Math.max(1, parseInt(query.page || '1', 10));
  const size = Math.min(50, Math.max(5, parseInt(query.size || '12', 10)));
  const height = ref.status.height;
  const end = Math.max(0, height - (page - 1) * size);
  const start = Math.max(1, end - size + 1);
  if (end < 1) return { total: height, page: page, size: size, items: [] };
  const data = await nodeGet(ref.config, '/blocks?from=' + start + '&limit=' + (end - start + 1), 2000);
  const items = (data.blocks || [])
    .slice()
    .reverse()
    .map((b) => ({
      index: b.index,
      hash: b.hash,
      prevHash: b.prevHash,
      merkleRoot: b.merkleRoot,
      timestamp: b.timestamp,
      txCount: b.txCount,
      miner: b.miner,
      nonce: b.nonce,
      minedMs: b.meta ? b.meta.minedMs : null,
    }));
  return { total: height, page: page, size: size, items: items };
}

async function apiBlock(index) {
  const rows = await collectStatus();
  const ref = referenceNode(rows);
  if (!ref) throw new Error('no node available');
  const b = await nodeGet(ref.config, '/block/' + index, 2000);
  if (!b || b.error) return null;
  const conf = await confirmationsFor(rows, b.index, b.hash);
  const layers = core.merkleLayers(b.txs.map((t) => t.txid));
  return Object.assign({}, b, { confirmations: conf, merkleLayers: layers });
}

async function apiTrace(batchNo) {
  const rows = await collectStatus();
  const ref = referenceNode(rows);
  if (!ref) throw new Error('no node available');
  const items = await fetchTxs(rows);
  const needle = String(batchNo || '').trim().toUpperCase();
  const matched = items
    .filter((it) => {
      const p = it.tx.payload || {};
      return String(p.batchNo || '').toUpperCase() === needle;
    })
    .sort((a, b) => (a.tx.payload.occurredAt < b.tx.payload.occurredAt ? -1 : 1));

  const reg = registry.get(batchNo);
  if (matched.length === 0) {
    if (!reg) return { found: false, batchNo: batchNo };
    // 档案已建但还没有任何链上存证
    return {
      found: true,
      batchNo: reg.batchNo,
      product: productOf(reg, null),
      events: [],
      blocks: [],
      stagesCovered: [],
      complete: false,
      archived: true,
    };
  }

  const first = matched[0].tx.payload;
  const blocks = Array.from(new Set(matched.map((m) => m.blockIndex)));
  const confs = await Promise.all(
    matched.map(async (m) => {
      const block = await nodeGet(ref.config, '/block/' + m.blockIndex, 1500);
      return confirmationsFor(rows, m.blockIndex, block.hash);
    })
  );

  const events = matched.map((m, i) => {
    const p = m.tx.payload;
    return {
      ref: p.ref,
      stage: p.stage,
      stageLabel: p.stageLabel,
      stageOrder: p.stageOrder,
      occurredAt: p.occurredAt,
      org: p.org,
      operator: p.operator,
      location: p.location,
      docType: p.docType,
      docNo: p.docNo,
      docHash: p.docHash,
      temp: p.temp || null,
      vessel: p.vessel || null,
      voyage: p.voyage || null,
      containerNo: p.containerNo || null,
      remark: p.remark || null,
      txid: m.tx.txid,
      blockIndex: m.blockIndex,
      blockHash: m.blockHash,
      blockTime: m.blockTime,
      confirmations: confs[i],
      verified: core.sha256(core.canonical({ type: m.tx.type, submitter: m.tx.submitter, timestamp: m.tx.timestamp, payload: m.tx.payload })) === m.tx.txid,
    };
  });

  return {
    found: true,
    batchNo: first.batchNo,
    product: productOf(reg, first),
    events: events,
    blocks: blocks,
    stagesCovered: Array.from(new Set(events.map((e) => e.stage))),
    complete: events.length > 0,
  };
}

// 档案字段优先于链上快照：链上存证记的是当时的值，档案是可维护的当前值
function productOf(reg, first) {
  const f = first || {};
  const pick = (k, alt) => (reg && reg[k] != null && reg[k] !== '' ? reg[k] : alt);
  return {
    name: pick('name', f.productName),
    brand: pick('brand', f.brand),
    hsCode: pick('hsCode', f.hsCode),
    origin: pick('origin', f.origin),
    spec: pick('spec', f.spec),
    qty: pick('qty', f.qty),
    unit: pick('unit', f.unit),
    importer: pick('importer', f.importer),
    supplier: pick('supplier', f.supplier),
    tradeMode: pick('tradeMode', f.tradeMode),
    revision: reg ? reg.revision : null,
    updatedAt: reg ? reg.updatedAt : null,
    updatedBy: reg ? reg.updatedBy : null,
    archived: !!reg,
  };
}

async function apiEvidence(query) {
  const rows = await collectStatus();
  const items = await fetchTxs(rows);
  const q = String(query.q || '').trim().toLowerCase();
  let list = items.filter((it) => it.tx.type === 'EVIDENCE');
  if (q) {
    list = items.filter((it) => {
      const p = it.tx.payload || {};
      return [p.ref, p.batchNo, p.productName, p.docNo, p.org, p.stageLabel]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().indexOf(q) >= 0);
    });
  }
  list = list.slice().sort((a, b) => (a.tx.timestamp < b.tx.timestamp ? 1 : -1));
  const page = Math.max(1, parseInt(query.page || '1', 10));
  const size = Math.min(50, Math.max(5, parseInt(query.size || '12', 10)));
  const total = list.length;
  const slice = list.slice((page - 1) * size, page * size);
  const detail = slice.map((it) => {
    const p = it.tx.payload || {};
    return {
      ref: p.ref,
      stage: p.stage,
      stageLabel: p.stageLabel,
      batchNo: p.batchNo,
      productName: p.productName,
      org: p.org,
      docType: p.docType,
      docNo: p.docNo,
      occurredAt: p.occurredAt,
      remark: p.remark || '',
      stageOrder: p.stageOrder || 0,
      txid: it.tx.txid,
      blockIndex: it.blockIndex,
      blockTime: it.blockTime,
      submitter: it.tx.submitter,
    };
  });
  return { total: total, page: page, size: size, items: detail };
}

async function apiVerify(txid) {
  const rows = await collectStatus();
  const ref = referenceNode(rows);
  if (!ref) throw new Error('no node available');
  const items = await fetchTxs(rows);
  const hit = items.find((it) => it.tx.txid === txid);
  if (!hit) return { found: false, txid: txid };
  const recomputed = core.sha256(
    core.canonical({ type: hit.tx.type, submitter: hit.tx.submitter, timestamp: hit.tx.timestamp, payload: hit.tx.payload })
  );
  const block = await nodeGet(ref.config, '/block/' + hit.blockIndex, 1500);
  const conf = await confirmationsFor(rows, hit.blockIndex, block.hash);
  const txsInBlock = block.txs.map((t) => t.txid);
  const layers = core.merkleLayers(txsInBlock);
  const idx = txsInBlock.indexOf(txid);
  const proof = [];
  let pos = idx;
  for (let l = 0; l < layers.length - 1; l += 1) {
    const layer = layers[l];
    const pairIdx = pos % 2 === 0 ? pos + 1 : pos - 1;
    const sibling = pairIdx < layer.length ? layer[pairIdx] : layer[pos];
    proof.push({ level: l, position: pos % 2 === 0 ? 'right' : 'left', hash: sibling });
    pos = Math.floor(pos / 2);
  }
  return {
    found: true,
    txid: txid,
    recomputed: recomputed,
    matches: recomputed === txid,
    submitter: hit.tx.submitter,
    timestamp: hit.tx.timestamp,
    blockIndex: hit.blockIndex,
    blockHash: block.hash,
    merkleRoot: block.merkleRoot,
    merkleProof: proof,
    confirmations: conf,
    payload: hit.tx.payload,
  };
}

async function apiSubmit(body) {
  const rows = await collectStatus();
  const online = onlineNodes(rows);
  if (online.length === 0) throw new Error('链上暂无可用节点');

  const payload = body.payload || {};
  const required = ['batchNo', 'productName', 'stage', 'org', 'location', 'docNo', 'occurredAt'];
  const missing = required.filter((k) => !String(payload[k] || '').trim());
  if (missing.length) throw new Error('缺少必填字段：' + missing.join('、'));

  const stageInfo = seed.STAGES[payload.stage];
  if (!stageInfo) throw new Error('未知的业务环节');
  payload.stageLabel = stageInfo.label;
  payload.stageOrder = stageInfo.order;
  payload.docType = payload.docType || stageInfo.docType;
  payload.docHash = payload.docHash || core.sha256([payload.docNo, payload.org, payload.occurredAt].join('|'));

  const prefer = payload.stage === 'CUSTOMS_RELEASE' || payload.stage === 'INSPECTION' ? 'N2' : payload.stage === 'BONDED_STORAGE' ? 'N3' : 'N1';
  const target =
    online.find((r) => r.config.id === prefer) ||
    online.reduce((a, b) => ((b.status.height || 0) > (a.status.height || 0) ? b : a));

  const res = await nodePost(target.config, '/tx', {
    payload: payload,
    submitter: body.submitter || payload.org,
    timestamp: body.timestamp || new Date().toISOString(),
  });

  await new Promise((r) => setTimeout(r, 450));
  const conf = await confirmationsFor(rows, res.blockIndex, res.blockHash);
  const out = {
    txid: res.txid,
    blockIndex: res.blockIndex,
    blockHash: res.blockHash,
    nonce: res.nonce,
    minedMs: res.minedMs,
    node: target.config.id,
    nodeName: target.config.name,
    confirmations: conf,
    payload: payload,
  };
  if (!body.silent) {
    broadcast({
      kind: 'ledger',
      action: 'submit',
      batchNo: payload.batchNo,
      blockIndex: out.blockIndex,
      txid: out.txid,
      clientId: body.clientId || null,
      at: Date.now(),
    });
  }
  return out;
}

async function apiLogs(limit) {
  const rows = await collectStatus();
  const all = [];
  await Promise.all(
    rows.map(async (r) => {
      if (!r.online) {
        all.push({ t: Date.now(), level: 'ERROR', msg: '节点未响应心跳，已标记为离线', node: r.config.id });
        return;
      }
      try {
        const data = await nodeGet(r.config, '/logs?limit=40', 1200);
        (data.logs || []).forEach((l) => all.push(l));
      } catch (e) {
        all.push({ t: Date.now(), level: 'WARN', msg: '日志拉取超时', node: r.config.id });
      }
    })
  );
  all.sort((a, b) => b.t - a.t);
  return { items: all.slice(0, limit || 60) };
}

/* ────────────────────────── 批次档案（可写业务库） ────────────────────────── */

async function apiRegistryList() {
  const rows = await collectStatus();
  let items = [];
  try {
    items = await fetchTxs(rows);
  } catch (e) {
    items = [];
  }

  const stats = {};
  items.forEach((it) => {
    const p = it.tx.payload || {};
    if (!p.batchNo) return;
    const s = stats[p.batchNo] || (stats[p.batchNo] = { count: 0, amend: 0, lastAt: null, lastStageLabel: null });
    s.count += 1;
    if (p.stage === 'ARCHIVE_AMEND') s.amend += 1;
    if (!s.lastAt || String(p.occurredAt) > s.lastAt) {
      s.lastAt = p.occurredAt;
      s.lastStageLabel = p.stageLabel;
    }
  });

  const list = registry.list().map((r) => {
    const s = stats[r.batchNo] || { count: 0, amend: 0, lastAt: null, lastStageLabel: null };
    return Object.assign({}, r, {
      evidenceCount: s.count,
      amendCount: s.amend,
      lastAt: s.lastAt,
      lastStageLabel: s.lastStageLabel,
    });
  });

  return { total: list.length, items: list, savedAt: new Date().toISOString() };
}

// 把一次档案改动写成一条链上存证（stage=ARCHIVE_AMEND），四个节点同步留痕
async function submitAmend(action, batchNo, changes, operator) {
  const seq = String(Date.now()).slice(-8);
  const reg = registry.get(batchNo) || {};
  const label = action === 'create' ? '新建批次档案' : action === 'delete' ? '删除批次档案' : '档案变更：' + changes.map((c) => c.label).join('、');
  const payload = {
    ref: 'AM-' + seq,
    batchNo: batchNo,
    productName: reg.name || batchNo,
    hsCode: reg.hsCode || '',
    origin: reg.origin || '',
    spec: reg.spec || '',
    qty: reg.qty == null ? '' : reg.qty,
    unit: reg.unit || '',
    importer: reg.importer || '',
    supplier: reg.supplier || '',
    tradeMode: reg.tradeMode || '',
    stage: 'ARCHIVE_AMEND',
    org: '海口海关科技发展处',
    operator: operator || '监管员 · wanght',
    location: '线上 · 监管端控制台',
    docNo: 'BD-' + batchNo + '-' + seq,
    occurredAt: new Date().toISOString(),
    remark: label,
    changeAction: action,
    changes: changes.map((c) => ({ field: c.field, label: c.label, from: String(c.from == null ? '' : c.from), to: String(c.to == null ? '' : c.to) })),
  };

  try {
    const tx = await apiSubmit({ payload: payload, submitter: '海口海关科技发展处', silent: true });
    broadcast({ kind: 'ledger', action: 'amend', batchNo: batchNo, blockIndex: tx.blockIndex, at: Date.now() });
    return tx;
  } catch (e) {
    return { error: e.message };
  }
}

async function apiRegistryUpdate(batchNo, body) {
  const res = registry.update(batchNo, body.patch || body, body.operator, body.clientId);
  if (res.unchanged) return { row: res.row, changes: [], unchanged: true };
  const tx = await submitAmend('update', res.row.batchNo, res.changes, body.operator);
  return { row: res.row, changes: res.changes, tx: tx };
}

async function apiRegistryCreate(body) {
  const res = registry.create(body.row || body, body.operator, body.clientId);
  const tx = await submitAmend('create', res.row.batchNo, [], body.operator);
  return { row: res.row, changes: [], tx: tx };
}

async function apiRegistryDelete(batchNo, body) {
  const res = registry.remove(batchNo, body && body.operator, body && body.clientId);
  const changes = Object.keys(res.row)
    .filter((k) => registry.FIELDS.indexOf(k) >= 0)
    .map((k) => ({ field: k, label: registry.LABELS[k] || k, from: res.row[k], to: '' }));
  const tx = await submitAmend('delete', res.row.batchNo, changes, body && body.operator);
  return { row: res.row, tx: tx };
}

/* ────────────────────────── 静态资源 ────────────────────────── */

function readJson(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 512 * 1024) reject(new Error('请求体过大'));
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch (e) {
        reject(new Error('请求体不是合法 JSON'));
      }
    });
    req.on('error', reject);
  });
}


function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  const file = path.join(PUBLIC_DIR, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('forbidden');
  }
  fs.readFile(file, (err, buf) => {
    if (err) {
      // 无扩展名的路径回落到前端入口，便于直接粘贴深链接
      if (!path.extname(file)) {
        return fs.readFile(path.join(PUBLIC_DIR, 'index.html'), (e2, html) => {
          if (e2) {
            res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
            return res.end('前端尚未构建：请先执行 npm run build');
          }
          res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
          res.end(html);
        });
      }
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('404');
    }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(buf);
  });
}

/* ────────────────────────── 主服务 ────────────────────────── */

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const pathname = url.pathname;
  const query = Object.fromEntries(url.searchParams.entries());

  const send = (code, body) => {
    const data = JSON.stringify(body);
    res.writeHead(code, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(data);
  };

  if (!pathname.startsWith('/api/')) {
    if (pathname === '/favicon.ico') {
      res.writeHead(204);
      return res.end();
    }
    return serveStatic(req, res, pathname);
  }

  try {
    if (pathname === '/api/meta') {
      return send(200, {
        chainId: seed.CHAIN_ID,
        version: VERSION,
        nodes: seed.NODES,
        stages: seed.STAGES,
        products: registry.list().map((p) => ({ batchNo: p.batchNo, name: p.name, origin: p.origin })),
        serverTime: new Date().toISOString(),
      });
    }
    if (pathname === '/api/overview') {
      return send(200, await cached('overview', 1500, apiOverview));
    }
    if (pathname === '/api/nodes') {
      const rows = await collectStatus();
      return send(200, {
        nodes: rows.map((r) => ({
          id: r.config.id,
          name: r.config.name,
          org: r.config.org,
          role: r.config.role,
          region: r.config.region,
          port: r.config.port,
          online: r.online,
          status: r.status,
        })),
      });
    }
    if (pathname === '/api/blocks') {
      return send(200, await apiBlocks(query));
    }
    if (pathname.startsWith('/api/block/')) {
      const idx = parseInt(pathname.split('/').pop(), 10);
      const block = await apiBlock(idx);
      if (!block) return send(404, { error: '区块不存在' });
      return send(200, block);
    }
    if (pathname.startsWith('/api/trace/')) {
      const batchNo = decodeURIComponent(pathname.slice('/api/trace/'.length));
      return send(200, await apiTrace(batchNo));
    }
    if (pathname === '/api/evidence') {
      return send(200, await apiEvidence(query));
    }
    if (pathname === '/api/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'Access-Control-Allow-Origin': '*',
      });
      res.write('retry: 3000\n\n');
      res.write('data: ' + JSON.stringify({ kind: 'hello', at: Date.now() }) + '\n\n');
      sseClients.add(res);
      const ping = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch (e) {
          /* 连接已断，close 回调会清理 */
        }
      }, 25000);
      req.on('close', () => {
        clearInterval(ping);
        sseClients.delete(res);
      });
      return;
    }
    if (pathname === '/api/registry') {
      if (req.method === 'POST') {
        const body = await readJson(req);
        return send(200, await apiRegistryCreate(body));
      }
      return send(200, await apiRegistryList());
    }
    if (pathname.startsWith('/api/registry/')) {
      const batchNo = decodeURIComponent(pathname.slice('/api/registry/'.length));
      if (req.method === 'PUT' || req.method === 'PATCH') {
        const body = await readJson(req);
        return send(200, await apiRegistryUpdate(batchNo, body));
      }
      if (req.method === 'DELETE') {
        const body = await readJson(req).catch(() => ({}));
        return send(200, await apiRegistryDelete(batchNo, body));
      }
      const row = registry.get(batchNo);
      if (!row) return send(404, { error: '批次不存在' });
      return send(200, { row: row });
    }
    if (pathname.startsWith('/api/verify/')) {
      const txid = pathname.slice('/api/verify/'.length);
      return send(200, await apiVerify(txid));
    }
    if (pathname === '/api/submit' && req.method === 'POST') {
      const raw = await new Promise((resolve) => {
        let data = '';
        req.on('data', (c) => (data += c));
        req.on('end', () => resolve(data));
      });
      const body = raw ? JSON.parse(raw) : {};
      return send(200, await apiSubmit(body));
    }
    if (pathname === '/api/logs') {
      return send(200, await apiLogs(Number(query.limit || 60)));
    }
    return send(404, { error: '接口不存在' });
  } catch (e) {
    return send(502, { error: e.message || '网关处理失败' });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('[gateway] ' + PRODUCT + ' 网关已启动 http://127.0.0.1:' + PORT);
  console.log('[gateway] 聚合节点 ' + seed.NODES.map((n) => n.id + ':' + n.port).join('  '));
});

/* 单独运行 gateway 时的端口占用提示（由 start.js 拉起时交给它处理） */
if (require.main === module) {
  server.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE') {
      console.error('[gateway] 端口 ' + PORT + ' 已被占用 —— 已经有一套服务在运行，不必重复启动。');
      console.error('          直接访问   http://127.0.0.1:' + PORT);
      console.error('          要重启先结束旧进程：netstat -ano | findstr :' + PORT);
    } else {
      console.error('[gateway] 网关启动失败：' + ((err && err.message) || err));
    }
    process.exit(1);
  });
}

module.exports = server;
