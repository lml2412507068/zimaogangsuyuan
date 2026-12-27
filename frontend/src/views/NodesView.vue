<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { api } from '../lib/api';
import { ago, num } from '../lib/format';
import { applyChrome, store } from '../lib/store';
import LogRows from '../components/LogRows.vue';

const ov = ref(null);
const logs = ref([]);
const filter = ref('ALL');
const error = ref('');

async function load() {
  try {
    const [o, l] = await Promise.all([api('/api/overview'), api('/api/logs?limit=80')]);
    ov.value = o;
    logs.value = l.items || [];
    error.value = '';
    applyChrome(o);
  } catch (e) {
    error.value = e.message;
  }
}

onMounted(load);
watch(() => store.refreshKey, load);

const nodes = computed(() => (ov.value && ov.value.nodes) || []);
const peerIds = ['N1', 'N2', 'N3', 'N4'];

function avgLatency(n) {
  const list = (n.peers || []).filter((p) => p.online).map((p) => p.latency);
  return list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : null;
}

function peerOf(n, id) {
  return (n.peers || []).find((x) => x.id === id);
}

const filters = ['ALL', 'N1', 'N2', 'N3', 'N4'];
</script>

<template>
  <div v-if="error" class="panel">
    <div class="panel-bd"><div class="empty">{{ error }}</div></div>
  </div>

  <template v-else-if="ov">
    <div class="node-cards">
      <div class="node-card" v-for="n in nodes" :key="n.id">
        <div class="nc-hd">
          <span class="nc-id">{{ n.id }}</span>
          <span class="tag tiny" :class="n.online ? 'ok' : 'bad'">{{ n.online ? '在线' : '离线' }}</span>
        </div>
        <div class="nc-name">{{ n.name }}</div>
        <div class="nc-org">{{ n.org }}</div>
        <div class="nc-stats">
          <div>区块高度<b>{{ n.online ? n.height : '—' }}</b></div>
          <div>存证总量<b>{{ n.online ? num(ov.network.txCount) : '—' }}</b></div>
          <div>对等连接<b>{{ n.online ? (n.peers || []).filter((p) => p.online).length + '/3' : '—' }}</b></div>
          <div>平均延迟<b>{{ avgLatency(n) == null ? '—' : avgLatency(n) + ' ms' }}</b></div>
          <div>运行时长<b>{{ n.online ? ago(n.uptime * 1000) : '—' }}</b></div>
          <div>数据校验<b :style="{ color: n.integrity ? 'var(--bad)' : 'var(--ok)' }">{{ n.integrity ? '异常' : '通过' }}</b></div>
        </div>
      </div>
    </div>

    <div class="cols c-2">
      <div class="panel" style="margin-bottom: 12px">
        <div class="panel-hd">
          <h2>运行日志</h2>
          <div class="hd-actions">
            <button
              v-for="f in filters"
              :key="f"
              class="pg"
              :class="{ on: filter === f }"
              @click="filter = f"
            >{{ f === 'ALL' ? '全部' : f }}</button>
          </div>
        </div>
        <div class="panel-bd tight">
          <div class="log-box" id="logBox"><LogRows :list="logs" :filter="filter" /></div>
        </div>
      </div>

      <div class="panel" style="margin-bottom: 12px">
        <div class="panel-hd">
          <h2>节点间可达性</h2>
          <span class="hd-note">行节点发起 / 列节点响应</span>
        </div>
        <div class="panel-bd tight">
          <table class="grid">
            <thead><tr><th>节点</th><th v-for="id in peerIds" :key="id">{{ id }}</th></tr></thead>
            <tbody>
              <tr v-for="n in nodes" :key="n.id">
                <td><span class="tag info tiny">{{ n.id }}</span></td>
                <td v-for="id in peerIds" :key="id" class="mono">
                  <span v-if="id === n.id" class="muted" style="color: var(--line)">—</span>
                  <span v-else-if="!peerOf(n, id)" class="muted">—</span>
                  <span v-else-if="peerOf(n, id).online">{{ peerOf(n, id).latency }} ms · #{{ peerOf(n, id).height }}</span>
                  <span v-else style="color: var(--bad)">不可达</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="panel-bd" style="padding-top: 10px">
          <div style="font-size: 11.5px; color: var(--txt-3); line-height: 1.8">
            节点每 5 秒互相探活一次，高度落后的节点会自动向对等节点拉取缺失区块并逐块校验，校验不通过的数据不会写入本地账本。
          </div>
        </div>
      </div>
    </div>
  </template>

  <div v-else class="skeleton">正在读取节点状态…</div>
</template>
