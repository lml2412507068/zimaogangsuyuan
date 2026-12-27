<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { api, postJson } from '../lib/api';
import { fmtTime, hh } from '../lib/format';
import { applyChrome, closeDrawer, OPERATOR, CLIENT_ID, pushToast, store } from '../lib/store';

const d = store.drawer;
const reg = reactive({
  batchNo: '', name: '', brand: '', hsCode: '', origin: '',
  spec: '', qty: '', unit: '箱', importer: '', supplier: '', tradeMode: '',
});
const regRow = ref(null);
const saving = ref(false);

const isNew = computed(() => d.kind === 'registry' && !regRow.value);

/* 抽屉打开 / 切换内容时拉取数据 */
watch(
  () => [d.open, d.kind, d.key],
  async ([open, kind, key]) => {
    if (!open || !kind) return;
    if (kind === 'registry') {
      initRegistry(key);
      return;
    }
    d.loading = true;
    d.error = '';
    d.data = null;
    try {
      d.data = kind === 'block' ? await api('/api/block/' + key) : await api('/api/verify/' + key);
    } catch (e) {
      d.error = e.message;
    } finally {
      d.loading = false;
    }
  },
  { immediate: true }
);

function fill(row) {
  reg.batchNo = row ? row.batchNo || '' : '';
  reg.name = row ? row.name || '' : '';
  reg.brand = row ? row.brand || '' : '';
  reg.hsCode = row ? row.hsCode || '' : '';
  reg.origin = row ? row.origin || '' : '';
  reg.spec = row ? row.spec || '' : '';
  reg.qty = row ? (row.qty == null ? '' : String(row.qty)) : '';
  reg.unit = row ? row.unit || '箱' : '箱';
  reg.importer = row ? row.importer || '' : '';
  reg.supplier = row ? row.supplier || '' : '';
  reg.tradeMode = row ? row.tradeMode || '' : '';
}

async function initRegistry(key) {
  if (!key) {
    regRow.value = null;
    fill(null);
    return;
  }
  if (!store.registry.length) {
    try {
      await loadRegistry();
    } catch (e) {
      pushToast(e.message, 'bad');
    }
  }
  regRow.value = store.registry.find((r) => r.batchNo === key) || null;
  if (!regRow.value) {
    pushToast('未找到该批次档案', 'bad');
    closeDrawer();
    return;
  }
  fill(regRow.value);
}

async function loadRegistry() {
  const data = await api('/api/registry');
  store.registry = data.items || [];
  store.registryCount = store.registry.length;
  return data;
}

function onBatchInput() {
  if (!isNew.value) return;
  const hit = store.registry.find((r) => r.batchNo === reg.batchNo.trim().toUpperCase());
  if (hit && hit.name) reg.name = hit.name;
}

async function save() {
  if (saving.value) return;
  const batchNo = (isNew.value ? reg.batchNo : regRow.value.batchNo).trim().toUpperCase();
  if (!batchNo || !reg.name.trim()) {
    pushToast('批次号与品名不能为空', 'bad');
    return;
  }
  const patch = {
    name: reg.name.trim(),
    brand: reg.brand.trim(),
    hsCode: reg.hsCode.trim(),
    origin: reg.origin.trim(),
    spec: reg.spec.trim(),
    qty: reg.qty.trim(),
    unit: reg.unit.trim(),
    importer: reg.importer.trim(),
    supplier: reg.supplier.trim(),
    tradeMode: reg.tradeMode.trim(),
  };
  saving.value = true;
  try {
    const res = isNew.value
      ? await postJson('/api/registry', { row: Object.assign({ batchNo: batchNo }, patch), operator: OPERATOR, clientId: CLIENT_ID })
      : await postJson('/api/registry/' + encodeURIComponent(batchNo), { patch: patch, operator: OPERATOR, clientId: CLIENT_ID }, 'PUT');

    if (res.unchanged) {
      pushToast('内容没有变化，未提交存证');
      closeDrawer();
      return;
    }
    const n = (res.changes || []).length;
    const blk = res.tx && res.tx.blockIndex != null ? '，变更存证 #' + res.tx.blockIndex : '';
    const fail = res.tx && res.tx.error ? '（上链失败：' + res.tx.error + '，档案已保存）' : '';
    pushToast(
      (isNew.value ? '已新增 ' + batchNo : '已保存 ' + (n ? n + ' 项修改' : '档案')) + blk + fail,
      fail ? 'bad' : 'ok'
    );
    closeDrawer();
    api('/api/overview').then(applyChrome).catch(() => {});
    store.refreshKey += 1;
  } catch (e) {
    pushToast(e.message, 'bad');
  } finally {
    saving.value = false;
  }
}

async function remove() {
  const batchNo = regRow.value.batchNo;
  if (!window.confirm('确认删除批次「' + batchNo + '」的档案？\n\n档案会从可写库里移除，同时写一条删除存证，链上历史仍可查。')) return;
  saving.value = true;
  try {
    const res = await postJson('/api/registry/' + encodeURIComponent(batchNo), { operator: OPERATOR, clientId: CLIENT_ID }, 'DELETE');
    pushToast('已删除 ' + batchNo + (res.tx && res.tx.blockIndex != null ? '，删除存证 #' + res.tx.blockIndex : ''), 'ok');
    closeDrawer();
    api('/api/overview').then(applyChrome).catch(() => {});
    store.refreshKey += 1;
  } catch (e) {
    pushToast(e.message, 'bad');
  } finally {
    saving.value = false;
  }
}

const b = computed(() => (d.kind === 'block' ? d.data : null));
const v = computed(() => (d.kind === 'tx' ? d.data : null));
</script>

<template>
  <aside class="drawer" id="drawer" :class="{ on: d.open }" :aria-hidden="String(!d.open)">
    <div class="drawer-hd">
      <h3>{{ d.title }}</h3>
      <button class="drawer-close" aria-label="关闭" @click="closeDrawer">×</button>
    </div>

    <div class="drawer-bd">
      <div v-if="d.loading" class="skeleton">{{ d.kind === 'block' ? '读取区块数据…' : '校验中…' }}</div>
      <div v-else-if="d.error" class="empty">{{ d.error }}</div>

      <!-- 区块详情 -->
      <template v-else-if="b">
        <div class="d-sec">
          <div class="d-sec-t">区块头</div>
          <dl class="kv kv-2">
            <dt>高度</dt><dd class="mono">#{{ b.index }}</dd>
            <dt>出块节点</dt><dd>{{ b.miner }}</dd>
            <dt>时间戳</dt><dd class="mono">{{ fmtTime(b.timestamp) }}</dd>
            <dt>Nonce</dt><dd class="mono">{{ b.nonce }}</dd>
            <dt>交易数</dt><dd class="mono">{{ b.txCount }}</dd>
            <dt>目标难度</dt>
            <dd class="mono">
              {{ '0'.repeat(b.difficulty || 4) }}<span class="muted" style="font-family: inherit"> · 前导 {{ b.difficulty || 4 }} 位</span>
            </dd>
          </dl>
          <div style="margin-top: 9px">
            <div style="font-size: 10.5px; color: var(--txt-3); margin-bottom: 3px">区块哈希</div>
            <div class="hash-block">{{ b.hash }}</div>
          </div>
          <div style="margin-top: 7px">
            <div style="font-size: 10.5px; color: var(--txt-3); margin-bottom: 3px">父哈希</div>
            <div class="hash-block">{{ b.prevHash }}</div>
          </div>
        </div>

        <div class="d-sec">
          <div class="d-sec-t">共识状态</div>
          <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center">
            <span class="tag" :class="b.confirmations.count === b.confirmations.total ? 'ok' : 'warn'">
              {{ b.confirmations.count }} / {{ b.confirmations.total }} 节点确认
            </span>
            <span class="mono muted" style="font-size: 11px">{{ (b.confirmations.nodes || []).join(' · ') }}</span>
          </div>
          <div v-if="b.meta && b.meta.minedMs != null" class="muted" style="font-size: 11px; margin-top: 6px">
            本块出块耗时 {{ b.meta.minedMs }} ms
          </div>
        </div>

        <div class="d-sec">
          <div class="d-sec-t">Merkle 树（{{ (b.merkleLayers || []).length }} 层）</div>
          <div v-for="(layer, i) in b.merkleLayers || []" :key="i" style="margin-bottom: 4px">
            <div style="font-size: 10.5px; color: var(--txt-3); font-family: var(--mono); margin-bottom: 1px">
              {{ i === (b.merkleLayers || []).length - 1 ? 'root' : 'L' + i }}
            </div>
            <div class="merkle-row" v-for="(h, j) in layer" :key="j">
              <span class="lv"></span><span class="hx">{{ h }}</span>
            </div>
          </div>
        </div>

        <div class="d-sec">
          <div class="d-sec-t">区块内交易</div>
          <div class="table-wrap">
            <table class="grid">
              <thead><tr><th>存证编号</th><th>环节</th><th>商品</th><th>TxID</th></tr></thead>
              <tbody>
                <tr v-for="t in b.txs" :key="t.txid" class="clickable" @click="store.drawer.kind = 'tx'; store.drawer.key = t.txid; store.drawer.title = '存证校验'">
                  <td class="mono">{{ t.payload.ref || '—' }}</td>
                  <td>{{ t.payload.stageLabel || t.type }}</td>
                  <td style="max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{{ t.payload.productName || '—' }}</td>
                  <td class="mono">{{ hh(t.txid, 6, 4) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </template>

      <!-- 存证校验 -->
      <template v-else-if="v">
        <template v-if="!v.found">
          <div class="empty">链上未找到该交易</div>
        </template>
        <template v-else>
          <div class="d-sec">
            <div style="display: flex; gap: 8px; align-items: center; margin-bottom: 8px">
              <span class="tag" :class="v.matches ? 'ok' : 'bad'">{{ v.matches ? '哈希校验通过' : '哈希校验失败' }}</span>
              <span class="tag" :class="v.confirmations.count === v.confirmations.total ? 'ok' : 'warn'">
                {{ v.confirmations.count }}/{{ v.confirmations.total }} 节点确认
              </span>
            </div>
            <div style="font-size: 13px; font-weight: 600">{{ v.payload.productName }}</div>
            <div class="muted" style="font-size: 11.5px; margin-top: 3px">{{ v.payload.stageLabel }} · {{ v.payload.org }}</div>
          </div>

          <div class="d-sec">
            <div class="d-sec-t">存证要素</div>
            <dl class="kv kv-2">
              <dt>存证编号</dt><dd class="mono">{{ v.payload.ref }}</dd>
              <dt>批次号</dt><dd class="mono">{{ v.payload.batchNo }}</dd>
              <dt>单证类型</dt><dd>{{ v.payload.docType }}</dd>
              <dt>单证编号</dt><dd class="mono">{{ v.payload.docNo }}</dd>
              <dt>发生时间</dt><dd class="mono">{{ fmtTime(v.payload.occurredAt) }}</dd>
              <dt>发生地点</dt><dd>{{ v.payload.location }}</dd>
              <dt>操作人</dt><dd>{{ v.payload.operator || '—' }}</dd>
              <dt>提交机构</dt><dd>{{ v.submitter }}</dd>
            </dl>
            <div v-if="v.payload.remark" style="margin-top: 8px; font-size: 11.5px; color: var(--txt-2)">
              备注：{{ v.payload.remark }}
            </div>
          </div>

          <div class="d-sec">
            <div class="d-sec-t">哈希核对</div>
            <div style="font-size: 10.5px; color: var(--txt-3); margin-bottom: 3px">链上 TxID</div>
            <div class="hash-block">{{ v.txid }}</div>
            <div style="font-size: 10.5px; color: var(--txt-3); margin: 7px 0 3px">按存证内容重新计算</div>
            <div
              class="hash-block"
              :style="{
                borderColor: v.matches ? 'var(--ok-line)' : 'var(--bad-line)',
                background: v.matches ? 'var(--ok-bg)' : 'var(--bad-bg)',
              }"
            >{{ v.recomputed }}</div>
          </div>

          <div class="d-sec">
            <div class="d-sec-t">所在区块</div>
            <dl class="kv">
              <dt>区块高度</dt><dd class="mono">#{{ v.blockIndex }}</dd>
              <dt>区块哈希</dt><dd class="mono" style="font-size: 10.5px">{{ v.blockHash }}</dd>
              <dt>Merkle 根</dt><dd class="mono" style="font-size: 10.5px">{{ v.merkleRoot }}</dd>
              <dt>Merkle 路径</dt>
              <dd class="mono">{{ (v.merkleProof || []).length ? v.merkleProof.length + ' 层' : '叶子节点（单笔交易块）' }}</dd>
            </dl>
          </div>

          <div class="d-sec">
            <div class="d-sec-t">原始存证内容</div>
            <div class="hash-block" style="white-space: pre-wrap">{{ JSON.stringify(v.payload, null, 2) }}</div>
          </div>
        </template>
      </template>

      <!-- 批次档案编辑 -->
      <template v-else-if="d.kind === 'registry'">
        <div class="d-sec">
          <div class="d-sec-t">档案状态</div>
          <div class="reg-meta">
            <template v-if="isNew">新建批次档案，保存后立即生效</template>
            <template v-else>
              修订 r{{ regRow.revision || 1 }} · 最后修改 {{ fmtTime(regRow.updatedAt) }} · {{ regRow.updatedBy || '—' }}
              <template v-if="regRow.amendCount"> · 变更存证 {{ regRow.amendCount }} 条</template>
            </template>
          </div>
        </div>

        <div class="d-sec">
          <div class="d-sec-t">批次与品名</div>
          <div class="form-grid">
            <div class="field">
              <label>批次号<span class="req">*</span></label>
              <input v-model="reg.batchNo" type="text" class="mono" :readonly="!isNew" placeholder="FR-WN-2026-0099" @input="onBatchInput" />
            </div>
            <div class="field">
              <label>品名<span class="req">*</span></label>
              <input v-model="reg.name" type="text" />
            </div>
            <div class="field">
              <label>品牌</label>
              <input v-model="reg.brand" type="text" />
            </div>
            <div class="field">
              <label>HS 编码</label>
              <input v-model="reg.hsCode" type="text" class="mono" placeholder="10 位海关商品编码" />
            </div>
          </div>
        </div>

        <div class="d-sec">
          <div class="d-sec-t">规格与产地</div>
          <div class="form-grid">
            <div class="field"><label>原产地</label><input v-model="reg.origin" type="text" /></div>
            <div class="field"><label>规格</label><input v-model="reg.spec" type="text" /></div>
            <div class="field"><label>数量</label><input v-model="reg.qty" type="text" class="mono" /></div>
            <div class="field"><label>单位</label><input v-model="reg.unit" type="text" /></div>
          </div>
        </div>

        <div class="d-sec">
          <div class="d-sec-t">贸易信息</div>
          <div class="form-grid">
            <div class="field span-2"><label>进口商</label><input v-model="reg.importer" type="text" /></div>
            <div class="field span-2"><label>境外供应商</label><input v-model="reg.supplier" type="text" /></div>
            <div class="field span-2">
              <label>贸易方式</label>
              <input v-model="reg.tradeMode" type="text" placeholder="1210 保税电商 / 0110 一般贸易" />
            </div>
          </div>
        </div>

        <div class="reg-hint">
          保存后系统会以「档案变更」存证把本次修改写入四个节点，链上只增不改；批次号是主键，建好之后不能再改。
        </div>
      </template>
    </div>

    <div v-if="d.kind === 'registry'" class="drawer-ft">
      <button class="btn" :disabled="saving" @click="save">{{ saving ? '写入中…' : '保存并上链' }}</button>
      <button class="btn ghost" @click="closeDrawer">取消</button>
      <button v-if="!isNew" class="btn danger" :disabled="saving" @click="remove">删除批次</button>
    </div>
  </aside>
</template>
