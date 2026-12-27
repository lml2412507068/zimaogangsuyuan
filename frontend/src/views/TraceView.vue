<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { api } from '../lib/api';
import { fmtTime, num, hh, spanDays } from '../lib/format';
import { nodeName, openDrawer, pushToast, store } from '../lib/store';

const input = ref('NZ-IF-2026-0417');
const data = ref(null);
const loading = ref(false);
const error = ref('');

const products = computed(() => (store.meta && store.meta.products) || []);

async function load(batchNo) {
  const q = (batchNo || '').trim();
  if (!q) {
    data.value = null;
    error.value = '';
    return;
  }
  input.value = q;
  loading.value = true;
  error.value = '';
  try {
    data.value = await api('/api/trace/' + encodeURIComponent(q));
  } catch (e) {
    error.value = e.message;
    data.value = null;
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  const target = store.traceTarget;
  store.traceTarget = null;
  load(target || input.value);
});

watch(
  () => store.traceTarget,
  (t) => {
    if (!t) return;
    store.traceTarget = null;
    load(t);
  }
);
watch(() => store.refreshKey, () => {
  if (data.value && data.value.found) load(input.value);
});

function doSearch() {
  if (!input.value.trim()) {
    pushToast('请输入批次号', 'bad');
    return;
  }
  load(input.value);
}

function clear() {
  input.value = '';
  data.value = null;
  error.value = '';
}

const p = computed(() => (data.value ? data.value.product : {}));
const evs = computed(() => (data.value && data.value.events) || []);

const allOk = computed(() => evs.value.every((e) => e.verified));
const minConf = computed(() => (evs.value.length ? Math.min.apply(null, evs.value.map((e) => e.confirmations.count)) : 0));
const blockRange = computed(() => {
  const blocks = (data.value && data.value.blocks) || [];
  return blocks.length ? { from: Math.min.apply(null, blocks), to: Math.max.apply(null, blocks) } : { from: '—', to: '—' };
});

const nodeStat = computed(() => {
  const ids = ['N1', 'N2', 'N3', 'N4'].filter((id) =>
    evs.value.some((e) => (e.confirmations.nodes || []).indexOf(id) >= 0)
  );
  return ids.map((id) => ({
    id: id,
    name: nodeName(id),
    hit: evs.value.filter((e) => (e.confirmations.nodes || []).indexOf(id) >= 0).length,
    total: evs.value.length,
  }));
});

function metaOf(e) {
  const out = [{ k: e.docType, v: e.docNo }];
  if (e.vessel) out.push({ k: '承运', v: e.vessel + (e.voyage ? ' / ' + e.voyage : '') });
  if (e.containerNo) out.push({ k: '箱号', v: e.containerNo });
  if (e.temp) out.push({ k: '温度', v: e.temp });
  return out;
}

function openTx(txid) {
  openDrawer('存证校验', 'tx', txid);
}
</script>

<template>
  <div class="panel">
    <div class="panel-hd">
      <h2>商品溯源查询</h2>
      <span class="hd-note">支持批次号 / 提单号精确匹配，数据实时读取自四个节点</span>
    </div>
    <div class="panel-bd">
      <div class="search-bar">
        <input v-model="input" type="text" placeholder="请输入批次号，例如 NZ-IF-2026-0417" @keyup.enter="doSearch" />
        <button class="btn" @click="doSearch">查询</button>
        <button class="btn ghost" @click="clear">清空</button>
      </div>
      <div class="samples">
        常用批次：
        <a v-for="x in products" :key="x.batchNo" @click="load(x.batchNo)">{{ x.batchNo }}</a>
      </div>
    </div>
  </div>

  <div v-if="loading" class="skeleton">正在检索链上存证…</div>

  <div v-else-if="error" class="panel">
    <div class="panel-bd"><div class="empty">{{ error }}</div></div>
  </div>

  <div v-else-if="!data" class="panel">
    <div class="panel-bd"><div class="empty">请输入批次号后查询</div></div>
  </div>

  <div v-else-if="!data.found" class="panel">
    <div class="panel-bd">
      <div class="empty">
        未在链上找到批次 {{ data.batchNo }} 的存证记录。<br />请确认批次号是否准确，或该批次尚未完成上链登记。
      </div>
    </div>
  </div>

  <!-- 档案已登记但还没有存证 -->
  <div v-else-if="!evs.length" class="panel" style="margin-bottom: 0">
    <div class="panel-bd" style="display: flex; justify-content: space-between; align-items: flex-start; gap: 20px">
      <div>
        <div style="font-size: 15px; font-weight: 600; letter-spacing: 0.2px">{{ p.name }}</div>
        <div class="dim" style="font-size: 11.5px; margin-top: 5px">
          批次 <span class="mono">{{ data.batchNo }}</span>
          <span class="sep" style="color: #4a515a; margin: 0 7px">|</span>HS {{ p.hsCode }}
          <span class="sep" style="color: #4a515a; margin: 0 7px">|</span>原产国 {{ p.origin }}
        </div>
      </div>
      <span class="tag warn">尚无链上存证</span>
    </div>
    <div class="panel-bd" style="border-top: 1px solid var(--line-2)">
      <div class="empty">该批次已在档案库登记，但还没有任何环节上链。<br />完成首次申报或入库登记后，这里会显示完整时间轴。</div>
    </div>
  </div>

  <template v-else>
    <div class="panel">
      <div class="panel-bd" style="display: flex; justify-content: space-between; gap: 20px; align-items: flex-start">
        <div>
          <div style="font-size: 15px; font-weight: 600; letter-spacing: 0.2px">{{ p.name }}</div>
          <div class="dim" style="font-size: 11.5px; margin-top: 5px">
            批次 <span class="mono">{{ data.batchNo }}</span>
            <span class="sep" style="color: #4a515a; margin: 0 7px">|</span>HS {{ p.hsCode }}
            <span class="sep" style="color: #4a515a; margin: 0 7px">|</span>原产国 {{ p.origin }}
            <span class="sep" style="color: #4a515a; margin: 0 7px">|</span>{{ p.tradeMode }}
          </div>
        </div>
        <div style="text-align: right">
          <span class="tag" :class="allOk ? 'ok' : 'bad'">
            {{ allOk ? evs.length + ' 段存证校验通过' : '存在校验异常' }}
          </span>
          <div class="muted" style="font-size: 11px; margin-top: 5px">
            区块 #{{ blockRange.from }} – #{{ blockRange.to }} · 最少确认 {{ minConf }}/4
          </div>
        </div>
      </div>
    </div>

    <div class="cols c-2">
      <div class="panel" style="margin-bottom: 12px">
        <div class="panel-hd"><h2>全链路存证</h2><span class="hd-note">按业务发生时间排序</span></div>
        <div class="panel-bd">
          <div class="timeline">
            <div class="tl-item done" v-for="(e, i) in evs" :key="i">
              <div class="tl-hd">
                <span class="tl-stage">{{ e.stageLabel }}</span>
                <span class="tl-time mono">{{ fmtTime(e.occurredAt) }}</span>
                <span class="tag line tiny">第 {{ i + 1 }} 环节</span>
              </div>
              <div class="tl-org">{{ e.org }}<span class="muted"> · </span>{{ e.location }}</div>
              <div class="tl-meta">
                <span v-for="(m, j) in metaOf(e)" :key="j"><b>{{ m.k }}</b>{{ m.v }}</span>
              </div>
              <div v-if="e.remark" style="font-size: 11.5px; color: var(--txt-3); margin-top: 4px">{{ e.remark }}</div>
              <div class="tl-foot">
                <span>TxID <a @click="openTx(e.txid)">{{ hh(e.txid, 8, 6) }}</a></span>
                <span>区块 #{{ e.blockIndex }}</span>
                <span>{{ e.confirmations.count }}/4 节点确认</span>
                <span class="tag tiny" :class="e.verified ? 'ok' : 'bad'">{{ e.verified ? '哈希一致' : '哈希不一致' }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div>
        <div class="panel" style="margin-bottom: 12px">
          <div class="panel-hd"><h2>商品档案</h2></div>
          <div class="panel-bd">
            <dl class="kv">
              <dt>品牌</dt><dd>{{ p.brand }}</dd>
              <dt>规格</dt><dd>{{ p.spec }}</dd>
              <dt>申报数量</dt><dd>{{ num(p.qty) }} {{ p.unit }}</dd>
              <dt>境外供应商</dt><dd>{{ p.supplier }}</dd>
              <dt>境内收货人</dt><dd>{{ p.importer }}</dd>
              <dt>贸易方式</dt><dd>{{ p.tradeMode }}</dd>
            </dl>
          </div>
        </div>

        <div class="panel" style="margin-bottom: 12px">
          <div class="panel-hd"><h2>节点确认情况</h2><span class="hd-note">共 {{ evs.length }} 条存证</span></div>
          <div class="panel-bd" style="padding-top: 8px">
            <div
              v-for="n in nodeStat"
              :key="n.id"
              style="display: flex; justify-content: space-between; align-items: center; height: 26px; font-size: 12px"
            >
              <span><span class="dot" style="display: inline-block; margin-right: 6px"></span>{{ n.id }} {{ n.name }}</span>
              <span class="mono" :style="{ fontSize: '11.5px', color: n.hit === n.total ? 'var(--ok)' : 'var(--warn)' }">{{ n.hit }}/{{ n.total }}</span>
            </div>
            <div style="margin-top: 10px; padding-top: 9px; border-top: 1px solid var(--line-2); font-size: 11px; color: var(--txt-3); line-height: 1.7">
              每条存证记录均以交易哈希落块，四个节点各自持有完整账本副本，任一节点数据被篡改都会导致哈希校验失败。
            </div>
          </div>
        </div>

        <div class="panel" style="margin-bottom: 12px">
          <div class="panel-hd"><h2>流转概览</h2></div>
          <div class="panel-bd">
            <div style="font-size: 12px; color: var(--txt-2); line-height: 2">
              首条存证 <span class="mono">{{ fmtTime(evs[0].occurredAt, false) }}</span><br />
              末条存证 <span class="mono">{{ fmtTime(evs[evs.length - 1].occurredAt, false) }}</span><br />
              全程耗时 <span class="mono">{{ spanDays(evs[0].occurredAt, evs[evs.length - 1].occurredAt) }}</span><br />
              覆盖环节 <span class="mono">{{ evs.length }} / 7</span>
            </div>
            <div style="margin-top: 9px">
              <span v-if="evs.length >= 7" class="tag ok">全链路闭环</span>
              <span v-else class="tag warn">流程未闭环（{{ 7 - evs.length }} 个环节待上链）</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </template>
</template>
