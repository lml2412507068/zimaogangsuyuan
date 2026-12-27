<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '../lib/api';
import { fmtTime, num, hh } from '../lib/format';
import { applyChrome, openDrawer, store } from '../lib/store';
import LogRows from '../components/LogRows.vue';
import DonutChart from '../components/charts/DonutChart.vue';
import TrendArea from '../components/charts/TrendArea.vue';
import BarChartV from '../components/charts/BarChartV.vue';
import RingGauge from '../components/charts/RingGauge.vue';
import BarList from '../components/charts/BarList.vue';
import ActivityFeed from '../components/charts/ActivityFeed.vue';

const router = useRouter();
const ov = ref(null);
const evAll = ref([]);
const logs = ref([]);
const error = ref('');

async function load() {
  try {
    const [o, e, l] = await Promise.all([
      api('/api/overview'),
      api('/api/evidence?size=50'),
      api('/api/logs?limit=14'),
    ]);
    ov.value = o;
    evAll.value = e.items || [];
    logs.value = l.items || [];
    error.value = '';
    applyChrome(o);
  } catch (e) {
    error.value = e.message;
  }
}

onMounted(load);
watch(() => store.refreshKey, load);

const net = computed(() => (ov.value ? ov.value.network : {}));
const recent = computed(() => (ov.value && ov.value.recentBlocks) || []);
const avgMined = computed(() => {
  const list = recent.value.map((b) => b.minedMs).filter((v) => v != null);
  return list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : null;
});

const stats = computed(() => {
  const n = net.value;
  const allOn = n.nodesOnline === n.nodesTotal;
  return [
    { label: '链上区块高度', value: num(n.height), foot: '最近出块 ' + fmtTime(n.lastBlockTime, false), kind: '', lead: true },
    {
      label: '累计存证笔数',
      value: num(n.txCount),
      foot: '覆盖 ' + Object.keys((ov.value && ov.value.batches) || {}).length + ' 个进口批次',
      kind: '',
      lead: true,
    },
    {
      label: '在网节点',
      value: String(n.nodesOnline),
      small: '/ ' + n.nodesTotal,
      foot: allOn ? '心跳与对等连接正常' : '存在离线节点',
      kind: allOn ? 'ok' : 'bad',
    },
    {
      label: '链数据一致性',
      value: n.consistent ? '一致' : '待同步',
      foot: n.consistent ? '四个节点末块哈希相同' : '节点高度 ' + n.minHeight + '–' + n.height,
      kind: n.consistent ? 'ok' : 'bad',
      plain: true,
    },
    {
      label: '单块出块耗时',
      value: avgMined.value == null ? '—' : String(avgMined.value),
      small: 'ms',
      foot: 'PoW 难度 4 · 交易触发',
      kind: '',
    },
  ];
});

/* ─────────────── 图表数据 ─────────────── */

/* 按东八区自然日归集存证笔数 */
function dayKey(iso) {
  if (!iso) return '';
  const t = fmtTime(iso, true);
  return t.length >= 10 ? t.slice(0, 10) : '';
}

function shiftDay(key, delta) {
  const p = key.split('-').map(Number);
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + delta));
  return d.toISOString().slice(0, 10);
}

const dayMap = computed(() => {
  const m = {};
  evAll.value.forEach((it) => {
    const k = dayKey(it.occurredAt);
    if (!k) return;
    m[k] = (m[k] || 0) + 1;
  });
  return m;
});

/* 图表时间窗锚定在最近一条存证所在日期，避免演示数据与系统时间错位导致空图 */
const anchorDay = computed(() => {
  const keys = Object.keys(dayMap.value);
  if (keys.length) return keys.slice().sort()[keys.length - 1];
  return dayKey(new Date().toISOString());
});

const daily7 = computed(() => {
  const days = [];
  for (let i = 6; i >= 0; i -= 1) days.push(shiftDay(anchorDay.value, -i));
  return days.map((d) => ({ label: d.slice(5), value: dayMap.value[d] || 0 }));
});

const cumulative12 = computed(() => {
  const days = [];
  for (let i = 11; i >= 0; i -= 1) days.push(shiftDay(anchorDay.value, -i));
  const total = net.value.txCount || evAll.value.length;
  const cum = {};
  let running = total;
  for (let i = days.length - 1; i >= 0; i -= 1) {
    const d = days[i];
    cum[d] = running;
    running -= dayMap.value[d] || 0;
  }
  return days.map((d) => ({ label: d.slice(5), value: Math.max(0, cum[d]) }));
});

/* 进口来源地：批次档案里的原产地 → 该批次存证笔数 */
const originItems = computed(() => {
  const products = (store.meta && store.meta.products) || [];
  if (!products.length) return [];
  const byBatch = {};
  const order = [];
  products.forEach((p) => {
    const o = p.origin || '其他';
    byBatch[p.batchNo] = o;
    if (order.indexOf(o) < 0) order.push(o);
  });
  const counts = {};
  evAll.value.forEach((it) => {
    const o = byBatch[it.batchNo] || '其他';
    counts[o] = (counts[o] || 0) + 1;
  });
  Object.keys(counts).forEach((o) => {
    if (order.indexOf(o) < 0) order.push(o);
  });
  return order.filter((o) => counts[o]).map((o) => ({ label: o, value: counts[o] }));
});
const originTotal = computed(() => originItems.value.reduce((a, b) => a + b.value, 0));

const stageMeta = computed(() => (store.meta && store.meta.stages) || {});
const stageBars = computed(() => {
  const counts = (ov.value && ov.value.stages) || {};
  const keys = Object.keys(counts);
  const total = net.value.txCount || 0;
  return keys
    .slice()
    .sort((a, b) => {
      const oa = stageMeta.value[a] ? stageMeta.value[a].order : 99;
      const ob = stageMeta.value[b] ? stageMeta.value[b].order : 99;
      return oa - ob;
    })
    .map((k) => ({
      key: k,
      label: stageMeta.value[k] ? stageMeta.value[k].label : k,
      value: counts[k] || 0,
      pct: total ? Math.round(((counts[k] || 0) / total) * 100) : 0,
    }));
});

/* 批次当前状态：取每个批次最新一条存证所处环节归集 */
const batchCount = computed(() => Object.keys((ov.value && ov.value.batches) || {}).length);
const batchStatus = computed(() => {
  const batches = Object.keys((ov.value && ov.value.batches) || {});
  if (!batches.length) return [];
  const latest = {};
  evAll.value.forEach((it) => {
    if (!it.batchNo || !it.stage) return;
    const prev = latest[it.batchNo];
    if (!prev || Date.parse(it.occurredAt) >= Date.parse(prev.occurredAt)) latest[it.batchNo] = it;
  });
  const groups = {};
  batches.forEach((b) => {
    const it = latest[b];
    if (!it) return;
    if (!groups[it.stage]) groups[it.stage] = { key: it.stage, label: it.stageLabel, order: it.stageOrder || 99, value: 0 };
    groups[it.stage].value += 1;
  });
  const total = batches.length;
  return Object.keys(groups)
    .map((k) => groups[k])
    .sort((a, b) => a.order - b.order)
    .map((g) => ({ key: g.key, label: g.label, value: g.value, pct: Math.round((g.value / total) * 100) }));
});

/* 四节点确认率：最近若干区块的确认格数 / 应确认格数 */
const confRate = computed(() => {
  const list = recent.value;
  let ok = 0;
  let total = 0;
  let txs = 0;
  list.forEach((b) => {
    ok += b.confirmations.count;
    total += b.confirmations.total;
    txs += b.txCount;
  });
  return { pct: total ? Math.round((ok / total) * 100) : 0, ok: ok, total: total, txs: txs, blocks: list.length };
});
const confColor = computed(() => (confRate.value.pct === 100 ? '#63b58c' : '#d3a95f'));

/* 最新溯源动态 */
const feed = computed(() =>
  evAll.value.slice(0, 6).map((it) => {
    const t = fmtTime(it.occurredAt, false);
    const parts = t.split(' ');
    return {
      id: it.txid || it.ref,
      title: it.productName,
      tag: it.stageLabel,
      ref: it.ref,
      batchNo: it.batchNo,
      date: parts[0] && parts[0] !== '—' ? parts[0].slice(5) : '—',
      time: parts[1] || '',
    };
  })
);

function peerLatency(n) {
  const peers = (n.peers || []).filter((p) => p.online);
  return peers.length ? Math.round(peers.reduce((a, p) => a + p.latency, 0) / peers.length) + ' ms' : '—';
}

function openBlock(index) {
  openDrawer('区块 #' + index + ' 详情', 'block', index);
}

function openTrace(it) {
  if (!it || !it.batchNo) return;
  store.traceTarget = it.batchNo;
  router.push('/trace');
}
</script>

<template>
  <div v-if="error" class="panel">
    <div class="panel-bd">
      <div class="empty">{{ error }}<br /><span style="font-size: 11.5px">请确认四个节点进程与网关是否正常运行</span></div>
    </div>
  </div>

  <template v-else-if="ov">
    <div v-if="!ov.online" class="panel">
      <div class="panel-bd">
        <div class="empty">四个共识节点均未响应，请检查 7001-7004 端口进程。</div>
      </div>
    </div>

    <template v-else>
      <div class="stat-strip">
        <div class="stat-cell" :class="{ lead: s.lead }" v-for="s in stats" :key="s.label">
          <div class="stat-label">{{ s.label }}</div>
          <div class="stat-value" :class="{ t: s.plain }">
            {{ s.value }}<small v-if="s.small">{{ s.small }}</small>
          </div>
          <div class="stat-foot" :class="s.kind">{{ s.foot }}</div>
        </div>
      </div>

      <!-- 01 来源地占比 + 02 累计增长趋势 -->
      <div class="cols c-2r ov-row stretch">
        <div class="panel ch-panel" style="margin-bottom: 0">
          <div class="panel-hd">
            <h2><span class="ph-idx">01</span>进口来源地分布<span class="ph-en">ORIGINS</span></h2>
            <span class="hd-note">{{ originTotal }} 笔 · {{ originItems.length }} 个来源地</span>
          </div>
          <div class="panel-bd">
            <DonutChart :items="originItems" center-label="存证合计" />
          </div>
        </div>

        <div class="panel ch-panel" style="margin-bottom: 0">
          <div class="panel-hd">
            <h2><span class="ph-idx">02</span>累计存证增长趋势<span class="ph-en">CUMULATIVE</span></h2>
            <span class="hd-note">近 12 日 · 截至 {{ anchorDay.slice(5) }}</span>
          </div>
          <div class="panel-bd">
            <TrendArea :points="cumulative12" unit=" 笔" color="#6ea6e8" />
          </div>
        </div>
      </div>

      <!-- 03 单日新增 + 04 四节点确认率 -->
      <div class="cols c-2 ov-row stretch">
        <div class="panel ch-panel" style="margin-bottom: 0">
          <div class="panel-hd">
            <h2><span class="ph-idx">03</span>近 7 日单日新增存证<span class="ph-en">DAILY</span></h2>
            <span class="hd-note">按存证发生日期统计 · 单位：笔</span>
          </div>
          <div class="panel-bd">
            <BarChartV :items="daily7" color="#6ea6e8" />
          </div>
        </div>

        <div class="panel ch-panel" style="margin-bottom: 0">
          <div class="panel-hd">
            <h2><span class="ph-idx">04</span>四节点同步确认率<span class="ph-en">CONFIRM</span></h2>
            <span class="hd-note">近 {{ confRate.blocks }} 个区块</span>
          </div>
          <div class="panel-bd">
            <RingGauge
              :percent="confRate.pct"
              :color="confColor"
              center-label="确认率"
              :legend="'四节点确认 ' + confRate.ok + ' / ' + confRate.total"
              :sub="'覆盖 ' + confRate.txs + ' 笔链上交易'"
            />
          </div>
        </div>
      </div>

      <!-- 05 环节分布 + 06 批次状态 -->
      <div class="cols c-2 ov-row stretch">
        <div class="panel ch-panel split" style="margin-bottom: 0">
          <div class="panel-hd">
            <h2><span class="ph-idx">05</span>存证环节分布<span class="ph-en">STAGES</span></h2>
            <span class="hd-note">全部 {{ num(net.txCount) }} 笔存证</span>
          </div>
          <div class="panel-bd">
            <BarList :items="stageBars" color="duo" unit="笔" />
            <div class="ch-hint">环节按跨境商品实际流转顺序排列，单证原文不上链，仅上链要素哈希。</div>
          </div>
        </div>

        <div class="panel ch-panel split" style="margin-bottom: 0">
          <div class="panel-hd">
            <h2><span class="ph-idx">06</span>批次当前状态分布<span class="ph-en">BATCH STATE</span></h2>
            <span class="hd-note">{{ batchCount }} 个进口批次</span>
          </div>
          <div class="panel-bd">
            <BarList :items="batchStatus" color="blue" unit="个" />
            <div class="ch-hint">按批次最新一条存证所处环节归集，反映各批次当前流转阶段。</div>
          </div>
        </div>
      </div>

      <!-- 07 节点运行状态 -->
      <div class="panel">
        <div class="panel-hd">
          <h2><span class="ph-idx">07</span>节点运行状态<span class="ph-en">NODES</span></h2>
          <div class="hd-actions"><span class="hd-note">四节点对等组网 · 逐块校验</span></div>
        </div>
        <div class="panel-bd tight">
          <div class="table-wrap">
            <table class="grid">
              <thead><tr><th>节点</th><th>所属机构</th><th class="ta-r">高度</th><th>最新区块</th><th class="ta-r">对等延迟</th><th>状态</th></tr></thead>
              <tbody>
                <tr v-for="n in ov.nodes" :key="n.id">
                  <td><span class="tag info tiny">{{ n.id }}</span> <span style="margin-left: 4px">{{ n.name }}</span></td>
                  <td class="dim" style="max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{{ n.org }}</td>
                  <td class="mono ta-r">{{ n.online ? n.height : '—' }}</td>
                  <td class="mono h-cell">{{ hh(n.lastHash) }}</td>
                  <td class="mono ta-r">{{ peerLatency(n) }}</td>
                  <td>
                    <span v-if="!n.online" class="tag bad">离线</span>
                    <span v-else-if="n.integrity" class="tag bad">校验异常</span>
                    <span v-else class="tag ok">运行正常</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div style="padding: 8px 13px; border-top: 1px solid var(--line-2); font-size: 11px; color: var(--txt-3)">
            {{ net.consistent ? '共识状态：四节点高度一致，末块哈希相同，账本互为副本。' : '共识状态：节点高度 ' + net.minHeight + '–' + net.height + '，存在待同步数据。' }}
          </div>
        </div>
      </div>

      <!-- 08 最近区块 + 09 最新溯源动态 -->
      <div class="cols c-2 ov-row stretch">
        <div class="panel" style="margin-bottom: 0">
          <div class="panel-hd">
            <h2><span class="ph-idx">08</span>最近区块<span class="ph-en">BLOCKS</span></h2>
            <div class="hd-actions"><router-link class="link-btn" to="/explorer">查看全部</router-link></div>
          </div>
          <div class="panel-bd tight">
            <div class="table-wrap">
              <table class="grid">
                <thead><tr><th class="ta-r">高度</th><th>区块哈希</th><th class="ta-r">交易数</th><th>出块节点</th><th>时间戳</th><th class="ta-r">确认</th></tr></thead>
                <tbody>
                  <tr v-for="b in recent" :key="b.index" class="clickable" @click="openBlock(b.index)">
                    <td class="mono ta-r">#{{ b.index }}</td>
                    <td class="mono h-cell">{{ hh(b.hash) }}</td>
                    <td class="mono ta-r">{{ b.txCount }}</td>
                    <td><span class="tag line tiny">{{ b.miner }}</span></td>
                    <td class="mono">{{ fmtTime(b.timestamp) }}</td>
                    <td class="ta-r">
                      <span class="conf" :title="'四节点确认 ' + b.confirmations.count + '/' + b.confirmations.total">
                        <i v-for="k in b.confirmations.total" :key="k" :class="{ on: k <= b.confirmations.count }"></i>
                      </span>
                      <span class="conf-n">{{ b.confirmations.count }}/{{ b.confirmations.total }}</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="panel ch-panel split" style="margin-bottom: 0">
          <div class="panel-hd">
            <h2><span class="ph-idx">09</span>最新溯源动态<span class="ph-en">ACTIVITY</span></h2>
            <div class="hd-actions"><router-link class="link-btn" to="/ledger">存证台账</router-link></div>
          </div>
          <div class="panel-bd" style="padding: 8px 12px 7px">
            <ActivityFeed :items="feed" @select="openTrace" />
            <div class="ch-hint">点击任意一条动态，跳转到对应批次的完整溯源链路。</div>
          </div>
        </div>
      </div>

      <!-- 链参数 -->
      <div class="panel">
        <div class="panel-bd" style="display: flex; gap: 26px; flex-wrap: wrap; align-items: center; padding: 8px 11px">
          <span style="font-size: 10.5px; color: var(--txt-3); letter-spacing: 0.8px">链参数</span>
          <span style="font-size: 11.5px"><span style="color: var(--txt-3)">共识机制</span> <span style="color: var(--txt)">PoW（难度 4）+ 全网广播</span></span>
          <span style="font-size: 11.5px"><span style="color: var(--txt-3)">出块方式</span> <span style="color: var(--txt)">交易触发即时出块</span></span>
          <span style="font-size: 11.5px"><span style="color: var(--txt-3)">账本副本</span> <span style="color: var(--txt)">{{ net.nodesTotal }} 份 · 各节点独立校验</span></span>
          <span style="font-size: 11.5px"><span style="color: var(--txt-3)">数据落盘</span> <span style="color: var(--txt)">data/N1.json – N4.json</span></span>
        </div>
      </div>

      <!-- 10 链上事件流 -->
      <div class="panel grow" style="margin-bottom: 0">
        <div class="panel-hd">
          <h2><span class="ph-idx">10</span>链上事件流<span class="ph-en">EVENT LOG</span></h2>
          <div class="hd-actions">
            <span class="hd-note">四节点日志合并 · 最近 14 条</span>
            <router-link class="link-btn" to="/nodes">节点监控</router-link>
          </div>
        </div>
        <div class="panel-bd tight" style="display: flex; flex-direction: column">
          <div class="log-box fill" id="ovLog"><LogRows :list="logs" filter="ALL" /></div>
        </div>
      </div>
    </template>
  </template>

  <div v-else class="skeleton">正在读取链上数据…</div>
</template>
