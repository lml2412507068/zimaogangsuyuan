<script setup>
import { computed, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api, postJson } from '../lib/api';
import { hh, nowLocal } from '../lib/format';
import { applyChrome, openDrawer, pushToast, store, CLIENT_ID } from '../lib/store';

const router = useRouter();

const stages = computed(() => {
  const obj = (store.meta && store.meta.stages) || {};
  return Object.keys(obj)
    .filter((k) => k !== 'ARCHIVE_AMEND')
    .map((k) => Object.assign({ key: k }, obj[k]));
});

const products = computed(() => (store.meta && store.meta.products) || []);

function blank() {
  return {
    batchNo: 'FR-WN-2026-0075',
    stage: 'BONDED_STORAGE',
    productName: '拉菲传奇波尔多干红 2019',
    org: '海南自贸港保税仓储服务有限公司',
    operator: '何俊',
    location: '洋浦综保区恒温库 D1',
    docType: '入库单',
    docNo: '',
    occurredAt: nowLocal(),
    remark: '',
  };
}

const form = reactive(blank());
const submitting = ref(false);
const result = ref(null);

const docType = computed(() => {
  const info = ((store.meta && store.meta.stages) || {})[form.stage];
  return info ? info.docType : '';
});

const payload = computed(() => ({
  batchNo: form.batchNo.trim(),
  productName: form.productName.trim(),
  stage: form.stage,
  docType: docType.value,
  docNo: form.docNo.trim(),
  org: form.org.trim(),
  operator: form.operator.trim(),
  location: form.location.trim(),
  occurredAt: form.occurredAt ? form.occurredAt + ':00+08:00' : '',
  remark: form.remark.trim(),
}));

const preview = computed(() => {
  const p = payload.value;
  const info = ((store.meta && store.meta.stages) || {})[p.stage];
  return [
    '{"batchNo": "' + p.batchNo + '",',
    ' "productName": "' + p.productName + '",',
    ' "stage": "' + p.stage + '",  // ' + (info ? info.label : ''),
    ' "docType": "' + p.docType + '",',
    ' "docNo": "' + p.docNo + '",',
    ' "org": "' + p.org + '",',
    ' "operator": "' + p.operator + '",',
    ' "location": "' + p.location + '",',
    ' "occurredAt": "' + p.occurredAt + '",',
    ' "remark": "' + p.remark + '"}',
  ].join('\n');
});

function onBatchChange() {
  const hit = products.value.find((x) => x.batchNo === form.batchNo.trim());
  if (hit) form.productName = hit.name;
}

function resetForm() {
  Object.assign(form, blank());
  result.value = null;
}

async function submit() {
  if (submitting.value) return;
  const p = payload.value;
  if (!p.batchNo || !p.productName || !p.docNo) {
    pushToast('批次号、商品名称、单证编号不能为空', 'bad');
    return;
  }
  submitting.value = true;
  try {
    const res = await postJson('/api/submit', { payload: p, submitter: p.org, clientId: CLIENT_ID });
    result.value = res;
    pushToast('存证上链成功，已获得 ' + res.confirmations.count + ' 个节点确认', 'ok');
    if (store.overview) {
      store.overview.network.txCount += 1;
      store.overview.network.height = res.blockIndex;
    }
    store.refreshKey += 1;
    api('/api/overview').then(applyChrome).catch(() => {});
  } catch (e) {
    pushToast(e.message, 'bad');
  } finally {
    submitting.value = false;
  }
}

function gotoTrace(batchNo) {
  store.traceTarget = batchNo;
  router.push('/trace');
}
</script>

<template>
  <div class="cols c-2">
    <div class="panel" style="margin-bottom: 12px">
      <div class="panel-hd">
        <h2>存证上链登记</h2>
        <span class="hd-note">提交后由共识节点即时出块</span>
      </div>
      <div class="panel-bd">
        <div class="form-grid">
          <div class="field">
            <label>批次号<span class="req">*</span></label>
            <input v-model="form.batchNo" type="text" list="batchList" placeholder="如 FR-WN-2026-0075" @change="onBatchChange" />
            <datalist id="batchList">
              <option v-for="p in products" :key="p.batchNo" :value="p.batchNo">{{ p.name }}</option>
            </datalist>
          </div>
          <div class="field">
            <label>业务环节<span class="req">*</span></label>
            <select v-model="form.stage">
              <option v-for="s in stages" :key="s.key" :value="s.key">{{ s.label }}</option>
            </select>
          </div>
          <div class="field">
            <label>商品名称<span class="req">*</span></label>
            <input v-model="form.productName" type="text" placeholder="与批次档案保持一致" />
          </div>
          <div class="field">
            <label>提交机构<span class="req">*</span></label>
            <input v-model="form.org" type="text" />
          </div>
          <div class="field">
            <label>操作人</label>
            <input v-model="form.operator" type="text" placeholder="经办人姓名" />
          </div>
          <div class="field">
            <label>发生地点<span class="req">*</span></label>
            <input v-model="form.location" type="text" placeholder="口岸 / 仓库 / 场站" />
          </div>
          <div class="field">
            <label>单证类型</label>
            <input :value="docType" type="text" readonly style="background: var(--bg-3); color: var(--txt-2)" />
          </div>
          <div class="field">
            <label>单证编号<span class="req">*</span></label>
            <input v-model="form.docNo" type="text" placeholder="如 RK-2026-21188" />
          </div>
          <div class="field">
            <label>发生时间<span class="req">*</span></label>
            <input v-model="form.occurredAt" type="datetime-local" />
          </div>
          <div class="field">
            <label>备注</label>
            <input v-model="form.remark" type="text" placeholder="非必填，随存证一并上链" />
          </div>
        </div>

        <div style="display: flex; gap: 8px; align-items: center; margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--line-2)">
          <button class="btn" :disabled="submitting" @click="submit">{{ submitting ? '正在出块…' : '提交并上链' }}</button>
          <button class="btn ghost" :disabled="submitting" @click="resetForm">重置</button>
          <span style="font-size: 11.5px; color: var(--txt-3); margin-left: 4px">上链后不可修改，请核对单证编号</span>
        </div>

        <div v-if="result" class="notice" style="margin-top: 12px; border-left-color: var(--ok); background: var(--ok-bg)">
          <div style="width: 100%">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px">
              <b>存证已上链</b>
              <span class="tag ok">{{ result.confirmations.count }}/4 节点确认</span>
            </div>
            <div class="mono" style="font-size: 11px; color: var(--txt-2); line-height: 1.9">
              TxID&nbsp;&nbsp; {{ result.txid }}<br />
              区块&nbsp;&nbsp; #{{ result.blockIndex }} · {{ hh(result.blockHash, 14, 10) }}<br />
              出块&nbsp;&nbsp; {{ result.node }} {{ result.nodeName }} · nonce {{ result.nonce }} · {{ result.minedMs }} ms
            </div>
            <div style="margin-top: 8px">
              <a class="link-btn" @click="openDrawer('区块 #' + result.blockIndex + ' 详情', 'block', result.blockIndex)">查看区块</a>
              <span style="margin: 0 8px; color: var(--line)">|</span>
              <a class="link-btn" @click="gotoTrace(payload.batchNo)">查看该批次溯源</a>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div>
      <div class="panel" style="margin-bottom: 12px">
        <div class="panel-hd"><h2>待上链数据预览</h2></div>
        <div class="panel-bd">
          <div class="hash-block" style="max-height: 290px; overflow: auto; white-space: pre-wrap">
            <div style="color: var(--txt-3); margin-bottom: 5px; font-size: 10.5px">payload · application/json</div>{{ preview }}
          </div>
        </div>
      </div>

      <div class="panel" style="margin-bottom: 12px">
        <div class="panel-hd"><h2>上链规则</h2></div>
        <div class="panel-bd">
          <div style="font-size: 11.5px; color: var(--txt-2); line-height: 1.9">
            1. 存证内容序列化后计算 SHA-256，作为交易哈希 TxID；<br />
            2. 交易即时打包出块，四个节点各自校验后写入本地账本；<br />
            3. 单证原文不上链，仅上链哈希与业务要素，原文留存于业务系统；<br />
            4. 跨境商品需按环节顺序登记，前置环节未上链不影响提交，但溯源时会提示流程未闭环。
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
