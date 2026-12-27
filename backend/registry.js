'use strict';

/**
 * 批次档案：可维护的业务主数据（商品名称、HS 编码、规格、进口商等）。
 *
 * 账本本身只追加不可改，所以档案维护单独存一份可写的业务库 data/registry.json；
 * 每次改动由网关额外提交一条「档案变更」存证上链，形成可追溯的修改留痕。
 */

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const FILE = path.join(DATA_DIR, 'registry.json');

// 允许通过接口修改的字段
const FIELDS = ['name', 'brand', 'hsCode', 'origin', 'spec', 'qty', 'unit', 'importer', 'supplier', 'tradeMode'];

const LABELS = {
  name: '品名',
  brand: '品牌',
  hsCode: 'HS 编码',
  origin: '原产地',
  spec: '规格',
  qty: '数量',
  unit: '单位',
  importer: '进口商',
  supplier: '境外供应商',
  tradeMode: '贸易方式',
};

let rows = null;
const listeners = new Set();

function nowIso() {
  return new Date().toISOString();
}

function fromSeed(p) {
  return {
    batchNo: p.batchNo,
    name: p.name,
    brand: p.brand || '',
    hsCode: p.hsCode || '',
    origin: p.origin || '',
    spec: p.spec || '',
    qty: Number(p.qty || 0),
    unit: p.unit || '箱',
    importer: p.importer || '',
    supplier: p.supplier || '',
    tradeMode: p.tradeMode || '',
    createdAt: nowIso(),
    updatedAt: nowIso(),
    updatedBy: '系统初始化',
    revision: 1,
  };
}

function persist() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ savedAt: nowIso(), items: rows }, null, 2), 'utf8');
    fs.renameSync(tmp, FILE);
  } catch (e) {
    console.error('[registry] 写入失败：' + e.message);
  }
}

function load(seedProducts) {
  if (rows) return rows;
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (Array.isArray(raw.items) && raw.items.length) {
      rows = raw.items.filter((r) => r && r.batchNo);
      return rows;
    }
  } catch (e) {
    /* 首次运行或文件损坏，回落到种子数据 */
  }
  rows = (seedProducts || []).map(fromSeed);
  persist();
  return rows;
}

function list() {
  return rows.map((r) => Object.assign({}, r));
}

function get(batchNo) {
  const key = String(batchNo || '').toUpperCase();
  const hit = rows.find((r) => r.batchNo === key);
  return hit ? Object.assign({}, hit) : null;
}

function normalize(field, value) {
  if (field === 'qty') {
    const n = Number(String(value).replace(/[^\d.]/g, ''));
    if (!isFinite(n) || n < 0) throw new Error('数量必须是大于等于 0 的数字');
    return Math.round(n);
  }
  return String(value == null ? '' : value).trim();
}

function validate(row, isNew) {
  if (isNew) {
    if (!/^[A-Z0-9][A-Z0-9-]{5,23}$/.test(String(row.batchNo || ''))) {
      throw new Error('批次号需为 6–24 位大写字母、数字或短横线，例如 FR-WN-2026-0099');
    }
    if (rows.some((r) => r.batchNo === row.batchNo)) {
      throw new Error('批次号 ' + row.batchNo + ' 已存在');
    }
  }
  if (!String(row.name || '').trim()) throw new Error('品名不能为空');
  if (String(row.name).length > 60) throw new Error('品名不超过 60 个字符');
  if (row.qty != null && Number(row.qty) < 0) throw new Error('数量不能为负数');
}

function diff(before, after) {
  const changes = [];
  FIELDS.forEach((f) => {
    if (before[f] === after[f]) return;
    if (f === 'qty' && Number(before[f]) === Number(after[f])) return;
    changes.push({ field: f, label: LABELS[f] || f, from: before[f], to: after[f] });
  });
  return changes;
}

function emit(evt) {
  listeners.forEach((fn) => {
    try {
      fn(evt);
    } catch (e) {
      /* 单个订阅者异常不影响其它 */
    }
  });
}

function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function create(input, operator, clientId) {
  const batchNo = String(input.batchNo || '').trim().toUpperCase();
  const row = { batchNo: batchNo };
  FIELDS.forEach((f) => {
    row[f] = normalize(f, input[f]);
  });
  if (!row.unit) row.unit = '箱';
  validate(row, true);
  const full = Object.assign(row, {
    createdAt: nowIso(),
    updatedAt: nowIso(),
    updatedBy: operator || '监管端',
    revision: 1,
  });
  rows.push(full);
  persist();
  emit({ type: 'registry', action: 'create', batchNo: batchNo, changes: [], clientId: clientId });
  return { row: Object.assign({}, full), changes: [] };
}

function update(batchNo, patch, operator, clientId) {
  const key = String(batchNo || '').toUpperCase();
  const hit = rows.find((r) => r.batchNo === key);
  if (!hit) throw new Error('批次 ' + key + ' 不存在');

  const before = Object.assign({}, hit);
  const next = Object.assign({}, hit);
  FIELDS.forEach((f) => {
    if (patch[f] === undefined) return;
    next[f] = normalize(f, patch[f]);
  });
  validate(next, false);

  const changes = diff(before, next);
  if (!changes.length) {
    return { row: Object.assign({}, hit), changes: [], unchanged: true };
  }

  Object.assign(hit, next, {
    updatedAt: nowIso(),
    updatedBy: operator || '监管端',
    revision: (hit.revision || 1) + 1,
  });
  persist();
  emit({ type: 'registry', action: 'update', batchNo: key, changes: changes, clientId: clientId });
  return { row: Object.assign({}, hit), changes: changes };
}

function remove(batchNo, operator, clientId) {
  const key = String(batchNo || '').toUpperCase();
  const idx = rows.findIndex((r) => r.batchNo === key);
  if (idx < 0) throw new Error('批次 ' + key + ' 不存在');
  const [gone] = rows.splice(idx, 1);
  persist();
  emit({ type: 'registry', action: 'delete', batchNo: key, changes: [], clientId: clientId });
  return { row: gone };
}

module.exports = {
  FIELDS: FIELDS,
  LABELS: LABELS,
  load: load,
  list: list,
  get: get,
  create: create,
  update: update,
  remove: remove,
  onChange: onChange,
  file: FILE,
};
