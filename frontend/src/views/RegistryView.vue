<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { api } from '../lib/api';
import { fmtTime, hh, num } from '../lib/format';
import { openDrawer, store } from '../lib/store';

const amend = ref([]);
const savedAt = ref('');
const loading = ref(true);
const error = ref('');

async function load() {
  loading.value = true;
  try {
    const [reg, ev] = await Promise.all([api('/api/registry'), api('/api/evidence?q=AM-&size=12')]);
    store.registry = reg.items || [];
    store.registryCount = store.registry.length;
    savedAt.value = reg.savedAt || '';
    amend.value = (ev.items || []).filter((it) => it.stage === 'ARCHIVE_AMEND');
    error.value = '';
  } catch (e) {
    error.value = e.message;
  } finally {
    loading.value = false;
  }
}

onMounted(load);
watch(() => store.refreshKey, () => {
  /* 正在编辑档案时不要覆盖，避免打断输入 */
  if (store.drawer.open && store.drawer.kind === 'registry') return;
  load();
});

const rows = computed(() => store.registry || []);

const ell = (w) => 'max-width:' + w + 'px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';

function edit(batchNo) {
  openDrawer('批次档案 · ' + batchNo, 'registry', batchNo);
}

function create() {
  openDrawer('新增批次档案', 'registry', null);
}
</script>

<template>
  <div v-if="error" class="panel">
    <div class="panel-bd"><div class="empty">{{ error }}</div></div>
  </div>

  <template v-else>
    <div class="panel">
      <div class="panel-hd">
        <h2>批次档案</h2>
        <div class="hd-actions">
          <span class="hd-note">共 {{ rows.length }} 个批次 · 点击行修改</span>
          <button class="btn sm" @click="create">新增批次</button>
        </div>
      </div>
      <div class="panel-bd tight">
        <div class="table-wrap">
          <table class="grid">
            <thead>
              <tr>
                <th>批次号</th><th>品名</th><th>原产地</th><th>规格</th><th class="right">数量</th>
                <th>进口商</th><th class="center">存证</th><th>更新时间</th><th></th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="loading"><td colspan="9"><div class="skeleton">加载中…</div></td></tr>
              <tr v-else-if="!rows.length"><td colspan="9"><div class="empty">暂无批次档案</div></td></tr>
              <tr v-for="r in rows" :key="r.batchNo" class="clickable" @click="edit(r.batchNo)">
                <td class="mono">{{ r.batchNo }}</td>
                <td :style="ell(260)">{{ r.name || '—' }}</td>
                <td>{{ r.origin || '—' }}</td>
                <td :style="ell(190)">{{ r.spec || '—' }}</td>
                <td class="mono right">{{ num(r.qty) }}<span class="muted"> {{ r.unit || '' }}</span></td>
                <td class="dim" :style="ell(200)">{{ r.importer || '—' }}</td>
                <td class="mono center">{{ r.evidenceCount || 0 }}</td>
                <td class="mono dim">{{ fmtTime(r.updatedAt) }}</td>
                <td class="center">
                  <span class="link-btn" @click.stop="edit(r.batchNo)">编辑</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <div class="reg-bar">
        保存后由网关追加一条「档案变更」存证写入四个节点，链上只增不改，原值仍可在存证台账里逐条核对。
        <span class="mono">{{ savedAt ? fmtTime(savedAt) : '' }}</span>
      </div>
    </div>

    <div class="panel" style="margin-bottom: 0">
      <div class="panel-hd">
        <h2>档案变更留痕</h2>
        <span class="hd-note">链上变更存证 · 点击查看校验详情</span>
      </div>
      <div class="panel-bd tight">
        <div class="table-wrap">
          <table class="grid">
            <thead><tr><th>时间</th><th>批次号</th><th>变更内容</th><th>提交机构</th><th>区块</th><th>TxID</th></tr></thead>
            <tbody>
              <tr v-if="!amend.length"><td colspan="6"><div class="empty">还没有档案变更记录</div></td></tr>
              <tr
                v-for="it in amend"
                :key="it.txid"
                class="clickable"
                @click="openDrawer('存证校验', 'tx', it.txid)"
              >
                <td class="mono dim">{{ fmtTime(it.occurredAt) }}</td>
                <td class="mono">{{ it.batchNo }}</td>
                <td :style="ell(300)">{{ it.remark || '—' }}</td>
                <td class="mono dim">{{ it.org || '—' }}</td>
                <td class="mono">#{{ it.blockIndex }}</td>
                <td class="mono dim">{{ hh(it.txid, 6, 4) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </template>
</template>
