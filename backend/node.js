'use strict';

/**
 * 链节点进程。四个节点各自独立运行、独立校验，通过 /sync 广播新区块。
 * 启动：node chain/node.js N1
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const core = require('../contracts/core');
const seed = require('./seed');

const ID = process.argv[2] || 'N1';
const SELF = seed.NODES.find((n) => n.id === ID);
if (!SELF) {
  console.error('[boot] 未知节点编号: ' + ID);
  process.exit(1);
}
const PEERS = seed.NODES.filter((n) => n.id !== ID);
const VERSION = '2.3.7';
const STARTED = Date.now();

const chain = new core.Chain(ID);
chain.appendSeed(seed.seedBlocks());

const logs = [];
function log(level, msg) {
  const entry = { t: Date.now(), level: level, msg: msg, node: ID };
  logs.push(entry);
  if (logs.length > 400) logs.shift();
  const ts = new Date(entry.t).toISOString().slice(11, 19);
  console.log('[' + ts + '][' + ID + '][' + level + '] ' + msg);
}

/* ── 本地账本持久化 ── */
const DATA_DIR = path.join(__dirname, 'data');
const LEDGER_FILE = path.join(DATA_DIR, ID + '.json');
let saveTimer = null;

function loadLedger() {
  try {
    const raw = fs.readFileSync(LEDGER_FILE, 'utf8');
    const blocks = JSON.parse(raw).blocks;
    const err = core.validateChain(blocks);
    if (err) {
      log('WARN', '本地账本未通过校验（' + err + '），改用初始账本重新同步');
      return false;
    }
    chain.replace(blocks);
    return true;
  } catch (e) {
    return false;
  }
}

function persist() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = LEDGER_FILE + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify({ id: ID, savedAt: new Date().toISOString(), blocks: chain.blocks }), 'utf8');
      fs.renameSync(tmp, LEDGER_FILE);
    } catch (e) {
      log('ERROR', '账本落盘失败：' + e.message);
    }
  }, 120);
}

const restored = loadLedger();
log('INFO', restored
  ? '读取本地账本，当前高度 #' + chain.height + '，完整性校验通过'
  : '初始化账本，高度 #' + chain.height + '，创世块校验：' + (core.validateChain(chain.blocks) || '通过'));

/* ────────────────────────── HTTP 工具 ────────────────────────── */

function json(res, code, body) {
  const data = JSON.stringify(body);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(data),
    'Cache-Control': 'no-store',
  });
  res.end(data);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 2 * 1024 * 1024) {
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      raw += chunk;
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (e) {
        reject(new Error('invalid json'));
      }
    });
    req.on('error', reject);
  });
}

function peerRequest(peer, method, path, body, timeout) {
  return new Promise((resolve, reject) => {
    const payload = body ? Buffer.from(JSON.stringify(body), 'utf8') : null;
    const req = http.request(
      {
        host: '127.0.0.1',
        port: peer.port,
        path: path,
        method: method,
        headers: payload
          ? { 'Content-Type': 'application/json', 'Content-Length': payload.length }
          : {},
        timeout: timeout || 1200,
      },
      (res) => {
        let raw = '';
        res.setEncoding('utf8');
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          try {
            resolve(res.statusCode >= 400 ? null : JSON.parse(raw));
          } catch (e) {
            resolve(null);
          }
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('timeout'));
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

/* ────────────────────────── 共识 / 广播 ────────────────────────── */

function broadcastBlock(block) {
  PEERS.forEach((peer) => {
    peerRequest(peer, 'POST', '/sync', { block: block, fromId: ID })
      .then((r) => {
        if (r && r.status === 'appended') log('SYNC', '区块 #' + block.index + ' 已同步至 ' + peer.id + '（' + peer.name + '）');
        else if (r && r.status === 'duplicate') log('SYNC', '区块 #' + block.index + ' 在 ' + peer.id + ' 已存在，跳过');
        else if (r && r.status === 'fork') log('WARN', peer.id + ' 检测到分叉，已发起链同步');
      })
      .catch(() => {
        log('WARN', '节点 ' + peer.id + ' 广播失败，等待下一轮补同步');
      });
  });
}

async function syncFromPeer(peer) {
  try {
    const data = await peerRequest(peer, 'GET', '/blocks?from=1&limit=5000', null, 2500);
    if (!data || !Array.isArray(data.blocks) || data.blocks.length === 0) return false;
    if (data.blocks.length <= chain.height) return false;
    const candidate = [chain.blocks[0]].concat(data.blocks);
    const err = chain.replace(candidate);
    if (err) {
      log('ERROR', '来自 ' + peer.id + ' 的链未通过校验：' + err);
      return false;
    }
    persist();
    log('SYNC', '从 ' + peer.id + ' 拉取链数据，本地高度更新至 #' + chain.height);
    return true;
  } catch (e) {
    return false;
  }
}

async function catchUp() {
  for (const peer of PEERS) {
    try {
      const ping = await peerRequest(peer, 'GET', '/ping', null, 800);
      if (ping && ping.height > chain.height) {
        await syncFromPeer(peer);
      }
    } catch (e) {
      /* 节点离线，忽略 */
    }
  }
}

/* ────────────────────────── 路由 ────────────────────────── */

function statusPayload() {
  const uptime = Math.floor((Date.now() - STARTED) / 1000);
  return {
    id: SELF.id,
    name: SELF.name,
    org: SELF.org,
    role: SELF.role,
    region: SELF.region,
    port: SELF.port,
    version: VERSION,
    chainId: seed.CHAIN_ID,
    difficulty: core.DIFFICULTY,
    height: chain.height,
    lastHash: chain.last ? chain.last.hash : null,
    lastBlockTime: chain.last ? chain.last.timestamp : null,
    txCount: chain.txIndex.size,
    uptime: uptime,
    integrity: core.validateChain(chain.blocks),
    peers: PEERS.length,
  };
}

async function peerStatus() {
  const started = Date.now();
  const list = await Promise.all(
    PEERS.map(async (peer) => {
      const t0 = Date.now();
      try {
        const ping = await peerRequest(peer, 'GET', '/ping', null, 700);
        if (!ping) throw new Error('no response');
        return {
          id: peer.id,
          name: peer.name,
          org: peer.org,
          port: peer.port,
          online: true,
          height: ping.height,
          lastHash: ping.lastHash,
          latency: Date.now() - t0,
        };
      } catch (e) {
        return { id: peer.id, name: peer.name, org: peer.org, port: peer.port, online: false, height: null, lastHash: null, latency: null };
      }
    })
  );
  return { peers: list, measuredAt: started };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const path = url.pathname;
  const method = req.method;

  try {
    if (path === '/ping' && method === 'GET') {
      return json(res, 200, {
        id: SELF.id,
        height: chain.height,
        lastHash: chain.last ? chain.last.hash : null,
        uptime: Math.floor((Date.now() - STARTED) / 1000),
      });
    }

    if (path === '/status' && method === 'GET') {
      const body = statusPayload();
      if (url.searchParams.get('peers') === '1') {
        body.peerDetail = (await peerStatus()).peers;
      }
      return json(res, 200, body);
    }

    if (path === '/blocks' && method === 'GET') {
      const from = parseInt(url.searchParams.get('from') || '1', 10);
      const limit = Math.min(parseInt(url.searchParams.get('limit') || '50', 10) || 50, 5000);
      const blocks = chain.blocks.filter((b) => b.index >= from).slice(0, limit);
      return json(res, 200, { from: from, total: chain.blocks.length, height: chain.height, blocks: blocks });
    }

    if (path.startsWith('/block/') && method === 'GET') {
      const idx = parseInt(path.slice(7), 10);
      const block = chain.blocks[idx];
      if (!block) return json(res, 404, { error: 'block not found' });
      return json(res, 200, block);
    }

    if (path === '/txs' && method === 'GET') {
      return json(res, 200, { total: chain.txIndex.size, items: chain.allTxs() });
    }

    if (path.startsWith('/tx/') && method === 'GET') {
      const txid = path.slice(4);
      if (!chain.hasTx(txid)) return json(res, 404, { error: 'tx not found' });
      const idx = chain.txIndex.get(txid);
      const block = chain.blocks[idx];
      const tx = block.txs.find((t) => t.txid === txid);
      return json(res, 200, { tx: tx, blockIndex: block.index, blockHash: block.hash, blockTime: block.timestamp });
    }

    if (path === '/logs' && method === 'GET') {
      const limit = Math.min(parseInt(url.searchParams.get('limit') || '60', 10) || 60, 400);
      return json(res, 200, { node: ID, logs: logs.slice(-limit) });
    }

    if (path === '/tx' && method === 'POST') {
      const body = await readBody(req);
      if (!body || !body.payload || typeof body.payload !== 'object') {
        return json(res, 400, { error: 'payload 不能为空' });
      }
      const submitter = body.submitter || SELF.org;
      const timestamp = body.timestamp || new Date().toISOString();
      const tx = core.createTx(body.payload, submitter, timestamp, 'EVIDENCE');
      if (chain.hasTx(tx.txid)) {
        return json(res, 200, { txid: tx.txid, blockIndex: chain.txIndex.get(tx.txid), status: 'duplicate' });
      }
      const block = core.createBlock(chain.height + 1, chain.last.hash, [tx], new Date().toISOString(), ID);
      const err = chain.append(block);
      if (err) {
        log('ERROR', '本地出块失败：' + err);
        return json(res, 500, { error: err });
      }
      persist();
      log('MINE', '出块 #' + block.index + '，nonce=' + block.nonce + '，耗时 ' + block.meta.minedMs + 'ms，含 1 笔存证');
      broadcastBlock(block);
      return json(res, 200, {
        txid: tx.txid,
        blockIndex: block.index,
        blockHash: block.hash,
        nonce: block.nonce,
        minedMs: block.meta.minedMs,
        status: 'mined',
      });
    }

    if (path === '/sync' && method === 'POST') {
      const body = await readBody(req);
      const block = body && body.block;
      if (!block) return json(res, 400, { error: 'block required' });
      const fromId = body.fromId;

      if (block.index <= chain.height) {
        const local = chain.blocks[block.index];
        if (local && local.hash === block.hash) return json(res, 200, { status: 'duplicate' });
        log('WARN', '区块 #' + block.index + ' 与本地不一致，触发链同步');
        const peer = PEERS.find((p) => p.id === fromId);
        if (peer) await syncFromPeer(peer);
        return json(res, 200, { status: 'fork', height: chain.height });
      }

      if (block.index === chain.height + 1) {
        const err = chain.append(block);
        if (err) {
          log('WARN', '收到非法区块 #' + block.index + '：' + err);
          return json(res, 200, { status: 'rejected', reason: err, height: chain.height });
        }
        persist();
        log('SYNC', '接收来自 ' + (fromId || '?') + ' 的区块 #' + block.index + '，高度 #' + chain.height);
        return json(res, 200, { status: 'appended', height: chain.height });
      }

      // 中间有空隙，向来源节点补齐
      const peer = PEERS.find((p) => p.id === fromId);
      if (peer) await syncFromPeer(peer);
      return json(res, 200, { status: 'gap', height: chain.height });
    }

    if (path === '/chain' && method === 'GET') {
      return json(res, 200, { blocks: chain.blocks });
    }

    return json(res, 404, { error: 'not found' });
  } catch (e) {
    log('ERROR', '请求处理异常 ' + path + '：' + e.message);
    return json(res, 500, { error: e.message });
  }
});

server.listen(SELF.port, '127.0.0.1', () => {
  log('INFO', SELF.name + ' 监听 127.0.0.1:' + SELF.port + '，对等节点 ' + PEERS.map((p) => p.id).join('/'));
});

setInterval(catchUp, 5000);

process.on('SIGINT', () => {
  log('INFO', '节点 ' + ID + ' 停止');
  process.exit(0);
});
