'use strict';

/**
 * 链核心：交易构造、Merkle 根、PoW 出块、链校验。
 * 仅使用 Node 内置 crypto，节点之间通过同一份规则各自独立校验。
 */

const crypto = require('crypto');

const DIFFICULTY = 4;
const ZERO_HASH = '0'.repeat(64);
const CHAIN_ID = 'HNFTP-TRACE-1';

function sha256(input) {
  return crypto.createHash('sha256').update(String(input), 'utf8').digest('hex');
}

/** 稳定序列化：键名排序，保证不同进程算出的哈希完全一致 */
function canonical(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
}

function merkleRoot(hashes) {
  if (!hashes || hashes.length === 0) return sha256('EMPTY');
  let layer = hashes.slice();
  while (layer.length > 1) {
    const next = [];
    for (let i = 0; i < layer.length; i += 2) {
      const left = layer[i];
      const right = i + 1 < layer.length ? layer[i + 1] : left;
      next.push(sha256(left + right));
    }
    layer = next;
  }
  return layer[0];
}

function merkleLayers(hashes) {
  const layers = [hashes.slice()];
  let layer = hashes.slice();
  while (layer.length > 1) {
    const next = [];
    for (let i = 0; i < layer.length; i += 2) {
      const left = layer[i];
      const right = i + 1 < layer.length ? layer[i + 1] : left;
      next.push(sha256(left + right));
    }
    layers.push(next);
    layer = next;
  }
  return layers;
}

/** 区块头哈希：不含 meta，meta 只作本节点出块遥测 */
function headerHash(h) {
  return sha256([h.index, h.timestamp, h.prevHash, h.merkleRoot, h.nonce, h.miner].join('|'));
}

function mine(header) {
  const started = Date.now();
  const target = '0'.repeat(header.difficulty);
  let nonce = 0;
  let hash = '';
  for (;;) {
    hash = headerHash(Object.assign({}, header, { nonce }));
    if (hash.startsWith(target)) break;
    nonce += 1;
  }
  return { nonce, hash, minedMs: Date.now() - started };
}

function createTx(payload, submitter, timestamp, type) {
  const body = {
    type: type || 'EVIDENCE',
    submitter: submitter,
    timestamp: timestamp,
    payload: payload,
  };
  const txid = sha256(canonical(body));
  return Object.assign({ txid: txid }, body);
}

function createBlock(index, prevHash, txs, timestamp, miner, difficulty) {
  const diff = difficulty || DIFFICULTY;
  const root = merkleRoot(txs.map((t) => t.txid));
  const header = {
    index: index,
    timestamp: timestamp,
    prevHash: prevHash,
    merkleRoot: root,
    difficulty: diff,
    miner: miner || 'N1',
  };
  const out = mine(header);
  return {
    index: header.index,
    timestamp: header.timestamp,
    prevHash: header.prevHash,
    merkleRoot: header.merkleRoot,
    difficulty: diff,
    miner: header.miner,
    nonce: out.nonce,
    hash: out.hash,
    txCount: txs.length,
    txs: txs,
    meta: { minedMs: out.minedMs, minedAt: new Date().toISOString() },
  };
}

/** 返回 null 表示通过，否则返回失败原因 */
function validateBlock(block, prev) {
  if (!block || typeof block !== 'object') return 'block malformed';
  if (!Array.isArray(block.txs)) return 'txs malformed';
  if (prev) {
    if (block.index !== prev.index + 1) return 'index mismatch';
    if (block.prevHash !== prev.hash) return 'prevHash mismatch';
  } else if (block.index !== 0 || block.prevHash !== ZERO_HASH) {
    return 'genesis invalid';
  }
  const diff = block.difficulty || DIFFICULTY;
  if (!block.hash || !block.hash.startsWith('0'.repeat(diff))) return 'pow target not met';
  if (headerHash(block) !== block.hash) return 'header hash mismatch';
  if (merkleRoot(block.txs.map((t) => t.txid)) !== block.merkleRoot) return 'merkle mismatch';
  for (const tx of block.txs) {
    const expect = sha256(canonical({ type: tx.type, submitter: tx.submitter, timestamp: tx.timestamp, payload: tx.payload }));
    if (expect !== tx.txid) return 'tx ' + tx.txid.slice(0, 8) + ' tampered';
  }
  return null;
}

function validateChain(blocks) {
  if (!Array.isArray(blocks) || blocks.length === 0) return 'empty chain';
  let prev = null;
  for (const block of blocks) {
    const err = validateBlock(block, prev);
    if (err) return 'block #' + (block && block.index) + ': ' + err;
    prev = block;
  }
  return null;
}

class Chain {
  constructor(nodeId) {
    this.nodeId = nodeId;
    this.blocks = [];
    this.txIndex = new Map();
    this.startedAt = Date.now();
  }

  get height() {
    return this.blocks.length - 1;
  }

  get last() {
    return this.blocks[this.blocks.length - 1];
  }

  reindex() {
    this.txIndex.clear();
    this.blocks.forEach((b) => b.txs.forEach((t) => this.txIndex.set(t.txid, b.index)));
  }

  appendSeed(blocks) {
    this.blocks = blocks.map((b) => JSON.parse(JSON.stringify(b)));
    this.reindex();
  }

  /** 追加单块，返回 null 或失败原因 */
  append(block) {
    const err = validateBlock(block, this.last);
    if (err) return err;
    this.blocks.push(block);
    block.txs.forEach((t) => this.txIndex.set(t.txid, block.index));
    return null;
  }

  replace(blocks) {
    const err = validateChain(blocks);
    if (err) return err;
    this.blocks = blocks;
    this.reindex();
    return null;
  }

  hasTx(txid) {
    return this.txIndex.has(txid);
  }

  allTxs() {
    const out = [];
    for (let i = this.blocks.length - 1; i >= 0; i -= 1) {
      const b = this.blocks[i];
      for (const tx of b.txs) {
        out.push({ tx: tx, blockIndex: b.index, blockHash: b.hash, blockTime: b.timestamp, miner: b.miner });
      }
    }
    return out;
  }
}

module.exports = {
  DIFFICULTY,
  ZERO_HASH,
  CHAIN_ID,
  sha256,
  canonical,
  merkleRoot,
  merkleLayers,
  headerHash,
  createTx,
  createBlock,
  validateBlock,
  validateChain,
  Chain,
};
