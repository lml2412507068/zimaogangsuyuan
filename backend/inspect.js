'use strict';

/**
 * 节点巡检：逐个请求四个节点自己的 /status，对比端口监听、区块高度、末块哈希与完整性校验。
 * 只读，不修改任何账本文件。
 *
 * 用法：
 *   node backend/inspect.js       四节点对比
 *   node backend/inspect.js N3    单节点详情（也可写端口 7003）
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { NODES } = require('./seed');

const TIMEOUT = Number(process.env.INSPECT_TIMEOUT || 1500);

/** core.validateChain 通过时返回 null，失败时返回原因字符串 */
function integrityOk(status) {
  return status.integrity == null;
}

/* ── 终端排版：按显示宽度补空格，中文算两列 ── */
function dw(s) {
  let n = 0;
  for (const ch of String(s)) {
    n += /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]/.test(ch) ? 2 : 1;
  }
  return n;
}
function padEnd(s, width) {
  const gap = width - dw(s);
  return gap > 0 ? s + ' '.repeat(gap) : String(s);
}
function padStart(s, width) {
  const gap = width - dw(s);
  return gap > 0 ? ' '.repeat(gap) + s : String(s);
}
function fmtTime(ts) {
  if (!ts) return '-';
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' +
    p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}
function short(hash, len) {
  if (!hash) return '-';
  return String(hash).slice(0, len || 12);
}

function request(port, urlPath) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const req = http.get({ host: '127.0.0.1', port: port, path: urlPath, timeout: TIMEOUT }, (res) => {
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', (d) => (buf += d));
      res.on('end', () => {
        try {
          resolve({ data: JSON.parse(buf), ms: Date.now() - t0 });
        } catch (e) {
          reject(new Error('返回内容不是 JSON'));
        }
      });
    });
    req.on('timeout', () => req.destroy(new Error('请求超时')));
    req.on('error', (e) => reject(e));
  });
}

async function probe(node) {
  try {
    const r = await request(node.port, '/status');
    return { node: node, online: true, ms: r.ms, status: r.data };
  } catch (e) {
    return { node: node, online: false, ms: null, error: e.message || String(e) };
  }
}

async function overview() {
  const rows = await Promise.all(NODES.map(probe));
  const online = rows.filter((r) => r.online);

  console.log('自贸港溯源存证系统 · 节点巡检');
  console.log('巡检时间  ' + fmtTime(Date.now()));
  console.log('');

  console.log(
    padEnd('节点', 5) + padEnd('机构', 26) + padStart('端口', 5) + '  ' +
    padEnd('状态', 6) + padStart('高度', 6) + padStart('存证', 6) + '  ' +
    padEnd('末块哈希', 15) + padEnd('完整性', 8) + padStart('耗时', 6)
  );
  console.log('-'.repeat(96));

  for (const r of rows) {
    const n = r.node;
    if (!r.online) {
      console.log(
        padEnd(n.id, 5) + padEnd(n.org, 26) + padStart(String(n.port), 5) + '  ' +
        padEnd('离线', 6) + padStart('-', 6) + padStart('-', 6) + '  ' +
        padEnd('-', 15) + padEnd('-', 8) + padStart('-', 6)
      );
      continue;
    }
    const s = r.status;
    console.log(
      padEnd(n.id, 5) + padEnd(n.org, 26) + padStart(String(n.port), 5) + '  ' +
      padEnd('在线', 6) + padStart('#' + s.height, 6) + padStart(String(s.txCount), 6) + '  ' +
      padEnd(short(s.lastHash, 12), 15) +
      padEnd(integrityOk(s) ? '通过' : '异常', 8) +
      padStart(r.ms + 'ms', 6)
    );
  }

  console.log('-'.repeat(96));
  console.log('');

  const heights = new Set(online.map((r) => r.status.height));
  const hashes = new Set(online.map((r) => r.status.lastHash));
  const heightOk = online.length === NODES.length && heights.size === 1;
  const hashOk = online.length === NODES.length && hashes.size === 1;
  const integrityBad = online.filter((r) => !integrityOk(r.status));

  console.log('结论');
  console.log('  端口监听  ' + online.length + '/' + NODES.length + (online.length === NODES.length ? ' 在线' : ' 在线，' + (NODES.length - online.length) + ' 个节点未响应'));
  if (heightOk) {
    console.log('  区块高度  一致（#' + online[0].status.height + '）');
  } else {
    console.log('  区块高度  不一致：' + rows.map((r) => r.node.id + '=' + (r.online ? '#' + r.status.height : '离线')).join('  '));
  }
  if (hashOk) {
    console.log('  末块哈希  一致（' + short(online[0].status.lastHash, 16) + '）');
  } else {
    console.log('  末块哈希  不一致：' + rows.map((r) => r.node.id + '=' + (r.online ? short(r.status.lastHash, 12) : '离线')).join('  '));
  }
  console.log('  完整性    ' + (integrityBad.length === 0 ? '4/4 通过（core.validateChain）' :
    '异常：' + integrityBad.map((r) => r.node.id + ' ' + r.status.integrity).join('；')));

  const pass = online.length === NODES.length && heightOk && hashOk && integrityBad.length === 0;
  console.log('');
  console.log('巡检结果：' + (pass ? '通过' : '未通过'));
  return pass;
}

async function detail(arg) {
  const key = String(arg || '').toUpperCase();
  const node = NODES.find((n) => n.id.toUpperCase() === key || String(n.port) === String(arg));
  if (!node) {
    console.log('未找到节点：' + arg + '（可用：' + NODES.map((n) => n.id + '/' + n.port).join('、') + '）');
    return false;
  }

  console.log('自贸港溯源存证系统 · 节点巡检（单节点详情）');
  console.log('巡检时间  ' + fmtTime(Date.now()));
  console.log('');
  console.log(node.id + ' ' + node.name + ' · ' + node.org + '（' + node.role + '）');
  console.log('  端口      ' + node.port);
  const ledger = path.join(__dirname, 'data', node.id + '.json');
  console.log('  账本      ' + (fs.existsSync(ledger) ? ledger : path.join('backend', 'data', node.id + '.json') + '（初始来自 seed.js，首次写入落盘）'));

  const r = await probe(node);
  if (!r.online) {
    console.log('  状态      离线（' + r.error + '）');
    console.log('');
    console.log('巡检结果：未通过');
    return false;
  }

  const s = r.status;
  console.log('  状态      在线，耗时 ' + r.ms + 'ms');
  console.log('  链标识    ' + s.chainId + '，PoW 难度 ' + s.difficulty);
  console.log('  区块高度  #' + s.height + '，存证笔数 ' + s.txCount);
  console.log('  末块时间  ' + fmtTime(s.lastBlockTime));
  console.log('  末块哈希  ' + (s.lastHash || '-'));
  console.log('  完整性    ' + (integrityOk(s) ? '通过（core.validateChain）' : '未通过：' + s.integrity));

  try {
    const from = Math.max(0, (s.height || 0) - 4);
    const list = await request(node.port, '/blocks?from=' + from + '&limit=5');
    const blocks = (list.data && list.data.blocks) || [];
    if (blocks.length) {
      console.log('');
      console.log('  最近区块（该节点本地账本）');
      for (const b of blocks) {
        console.log(
          '    #' + padEnd(String(b.index), 3) +
          ' ' + fmtTime(b.timestamp) +
          '  hash ' + short(b.hash, 12) +
          '  merkle ' + short(b.merkleRoot, 12) +
          '  nonce ' + b.nonce +
          '  tx ' + (b.txCount != null ? b.txCount : (b.txs ? b.txs.length : 0))
        );
      }
    }
  } catch (e) {
    console.log('  （区块列表读取失败：' + e.message + '）');
  }

  console.log('');
  console.log('巡检结果：' + (integrityOk(s) ? '通过' : '未通过'));
  return integrityOk(s);
}

const arg = process.argv[2];
(arg ? detail(arg) : overview())
  .then((ok) => {
    process.exitCode = ok ? 0 : 1;
  })
  .catch((e) => {
    console.error('巡检异常：' + (e && e.message ? e.message : e));
    process.exitCode = 1;
  });
