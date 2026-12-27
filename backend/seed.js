'use strict';

/**
 * 演示数据：自贸港跨境商品全链路存证。
 * 生产环境应由口岸、海关、仓储、承运方各自系统对接写入，
 * 这里内置一份固定时间戳的样本，保证四个节点各自启动后算出的链完全一致。
 */

const { sha256, createTx, createBlock, ZERO_HASH, CHAIN_ID } = require('../contracts/core');

const NODES = [
  {
    id: 'N1',
    name: '洋浦港主节点',
    org: '海南洋浦国际港务有限公司',
    role: '出块节点',
    region: '儋州 · 洋浦港区',
    port: 7001,
  },
  {
    id: 'N2',
    name: '海口海关节点',
    org: '海口海关科技发展处',
    role: '监管核验节点',
    region: '海口 · 滨海大道',
    port: 7002,
  },
  {
    id: 'N3',
    name: '保税仓储节点',
    org: '海南自贸港保税仓储服务有限公司',
    role: '仓储记账节点',
    region: '海口 · 江东新区',
    port: 7003,
  },
  {
    id: 'N4',
    name: '监管备份节点',
    org: '海南省大数据发展中心',
    role: '异地备份节点',
    region: '海口 · 秀英区',
    port: 7004,
  },
];

const STAGES = {
  ORIGIN_DISPATCH: { label: '境外发货', docType: '出口装箱单', order: 1 },
  IN_TRANSIT: { label: '国际运输', docType: '提单 / 运单', order: 2 },
  PORT_ARRIVAL: { label: '到港申报', docType: '到港报告', order: 3 },
  INSPECTION: { label: '检验检疫', docType: '检验检疫证书', order: 4 },
  BONDED_STORAGE: { label: '保税仓储', docType: '入库单', order: 5 },
  CUSTOMS_RELEASE: { label: '报关放行', docType: '报关单', order: 6 },
  DOMESTIC_DELIVERY: { label: '国内配送', docType: '出库单', order: 7 },
  ARCHIVE_AMEND: { label: '档案变更', docType: '变更单', order: 8 },
};

const PRODUCTS = [
  {
    batchNo: 'NZ-IF-2026-0417',
    name: 'A2 白金版婴幼儿配方奶粉（3 段）',
    brand: 'A2 Milk',
    hsCode: '1901100090',
    origin: '新西兰',
    spec: '900g × 6 罐 / 箱',
    qty: 4800,
    unit: '箱',
    importer: '海南洋浦国际供应链有限公司',
    supplier: '新西兰 A2 乳业集团',
    tradeMode: '1210 保税电商',
  },
  {
    batchNo: 'AU-BF-2026-0392',
    name: '澳洲谷饲西冷牛排（冰鲜）',
    brand: 'AACo',
    hsCode: '0201300090',
    origin: '澳大利亚',
    spec: '200g × 20 袋 / 箱',
    qty: 1260,
    unit: '箱',
    importer: '海南自贸港冷链食品有限公司',
    supplier: '澳大利亚 AACo 集团',
    tradeMode: '0110 一般贸易',
  },
  {
    batchNo: 'CL-CH-2026-1108',
    name: '智利车厘子（Santina 品种）',
    brand: 'Garces Fruit',
    hsCode: '0810909000',
    origin: '智利',
    spec: '5kg × 2 盒 / 箱',
    qty: 8600,
    unit: '箱',
    importer: '海南果鲜跨境电子商务有限公司',
    supplier: '智利 Garces Fruit S.A.',
    tradeMode: '1210 保税电商',
  },
  {
    batchNo: 'JP-SK-2026-0219',
    name: '资生堂 悦薇珀翡 水乳套装',
    brand: 'SHISEIDO',
    hsCode: '3304990099',
    origin: '日本',
    spec: '120ml + 100ml / 套',
    qty: 2400,
    unit: '箱',
    importer: '海南免税品供应链有限公司',
    supplier: '日本资生堂商事株式会社',
    tradeMode: '1239 免税品',
  },
  {
    batchNo: 'FR-WN-2026-0075',
    name: '拉菲传奇波尔多干红 2019',
    brand: 'LAFITE LÉGENDE',
    hsCode: '2204210000',
    origin: '法国',
    spec: '750ml × 12 瓶 / 箱',
    qty: 3200,
    unit: '箱',
    importer: '海南国际酒类贸易有限公司',
    supplier: '法国 Domaines Barons de Rothschild',
    tradeMode: '0110 一般贸易',
  },
];

const RAW_EVENTS = [
  // ── 新西兰奶粉
  { batch: 'NZ-IF-2026-0417', stage: 'ORIGIN_DISPATCH', occurredAt: '2026-11-02T09:20:00+08:00', org: '新西兰 A2 乳业集团', operator: '供应商接口 · 系统直连', location: '新西兰 · 奥克兰工厂', docNo: 'PK-NZ-88401', extra: { containerNo: 'CMAU7741203', remark: '整柜装箱完毕，铅封号 CN-88201' } },
  { batch: 'NZ-IF-2026-0417', stage: 'IN_TRANSIT', occurredAt: '2026-11-03T21:05:00+08:00', org: '中远海运集装箱运输有限公司', operator: '订舱系统同步', location: '奥克兰港 → 洋浦港', docNo: 'COSU6281047730', extra: { vessel: '中远海运之星', voyage: '062E', remark: '冷藏柜设定 18℃，全程温控记录已上传' } },
  { batch: 'NZ-IF-2026-0417', stage: 'PORT_ARRIVAL', occurredAt: '2026-11-18T07:42:00+08:00', org: '海南洋浦国际港务有限公司', operator: '闸口理货 · 陈明', location: '洋浦港区 4# 泊位', docNo: 'ARR-2026-1182', extra: { remark: '卸船完成，箱体完好，铅封核对一致' } },
  { batch: 'NZ-IF-2026-0417', stage: 'INSPECTION', occurredAt: '2026-11-18T14:10:00+08:00', org: '海口海关动植物检疫处', operator: '查验关员 · 王海涛', location: '洋浦海关查验中心', docNo: 'CIQ-HN-2026-41703', extra: { remark: '抽样 12 箱，感官、标签、微生物项目全部合格' } },
  { batch: 'NZ-IF-2026-0417', stage: 'BONDED_STORAGE', occurredAt: '2026-11-19T10:30:00+08:00', org: '海南自贸港保税仓储服务有限公司', operator: '仓管 · 李雪梅', location: '洋浦综保区 B2 仓库', docNo: 'RK-2026-20941', extra: { temp: '18.4℃', remark: '恒温库位 B2-07，实收 4,800 箱' } },
  { batch: 'NZ-IF-2026-0417', stage: 'CUSTOMS_RELEASE', occurredAt: '2026-11-20T16:05:00+08:00', org: '洋浦海关综合业务科', operator: '审单关员 · 黄志强', location: '洋浦海关报关大厅', docNo: '530420261000118742', extra: { remark: '单证相符，税款担保核扣完成，予以放行' } },
  { batch: 'NZ-IF-2026-0417', stage: 'DOMESTIC_DELIVERY', occurredAt: '2026-11-22T08:15:00+08:00', org: '京东物流华南分公司', operator: '出库调度 · 系统对接', location: '海口分拨中心', docNo: 'CK-2026-31087', extra: { remark: '分 3 车发往华南各前置仓' } },

  // ── 澳洲冰鲜牛肉
  { batch: 'AU-BF-2026-0392', stage: 'ORIGIN_DISPATCH', occurredAt: '2026-11-13T06:40:00+08:00', org: '澳大利亚 AACo 集团', operator: '供应商接口 · 系统直连', location: '澳大利亚 · 布里斯班加工厂', docNo: 'PK-AU-77120', extra: { containerNo: 'RCP7741880', remark: '冰鲜分切完成，中心温度 0.4℃' } },
  { batch: 'AU-BF-2026-0392', stage: 'IN_TRANSIT', occurredAt: '2026-11-14T11:20:00+08:00', org: '海航货运有限公司', operator: '货运系统同步', location: '布里斯班机场 → 海口美兰', docNo: '880-41207736', extra: { vessel: 'HU7902', remark: '腹舱冷链，全程 0~2℃' } },
  { batch: 'AU-BF-2026-0392', stage: 'PORT_ARRIVAL', occurredAt: '2026-11-15T05:30:00+08:00', org: '海口美兰国际机场货运站', operator: '国际货站 · 周立', location: '美兰机场国际货站', docNo: 'ARR-2026-0884', extra: { remark: '航班落地，冷链交接温度 1.1℃' } },
  { batch: 'AU-BF-2026-0392', stage: 'INSPECTION', occurredAt: '2026-11-15T09:50:00+08:00', org: '海口海关动植物检疫处', operator: '查验关员 · 吴桐', location: '美兰机场查验场', docNo: 'CIQ-HN-2026-39817', extra: { temp: '0.8℃', remark: '核对境外注册号 AU-2176，抽检合格' } },
  { batch: 'AU-BF-2026-0392', stage: 'BONDED_STORAGE', occurredAt: '2026-11-15T15:20:00+08:00', org: '海南自贸港保税仓储服务有限公司', operator: '仓管 · 何俊', location: '海口综保区冷链仓 C1', docNo: 'RK-2026-20788', extra: { temp: '-0.2℃', remark: '入库 1,260 箱，库位 C1-12 至 C1-19' } },
  { batch: 'AU-BF-2026-0392', stage: 'CUSTOMS_RELEASE', occurredAt: '2026-11-16T11:00:00+08:00', org: '海口海关综合业务科', operator: '审单关员 · 林芳', location: '海口综保区报关大厅', docNo: '460120261000083915', extra: { remark: '检疫审批核销，准予提离' } },
  { batch: 'AU-BF-2026-0392', stage: 'DOMESTIC_DELIVERY', occurredAt: '2026-11-17T07:30:00+08:00', org: '顺丰冷运华南分公司', operator: '调度员 · 赵磊', location: '海口冷链中转仓', docNo: 'CK-2026-30844', extra: { temp: '1.6℃', remark: '发往海口、三亚两地商超' } },

  // ── 智利车厘子
  { batch: 'CL-CH-2026-1108', stage: 'ORIGIN_DISPATCH', occurredAt: '2026-11-08T18:30:00+08:00', org: '智利 Garces Fruit S.A.', operator: '供应商接口 · 系统直连', location: '智利 · 圣地亚哥包装厂', docNo: 'PK-CL-33027', extra: { containerNo: 'SUDU6620917', remark: '预冷至 -1℃ 后装柜' } },
  { batch: 'CL-CH-2026-1108', stage: 'IN_TRANSIT', occurredAt: '2026-11-09T23:10:00+08:00', org: '中远海运集装箱运输有限公司', operator: '订舱系统同步', location: '瓦尔帕莱索港 → 洋浦港', docNo: 'COSU6318820457', extra: { vessel: '中远海运玫瑰', voyage: '118W', remark: '冷藏柜设定 -0.5℃，气调参数正常' } },
  { batch: 'CL-CH-2026-1108', stage: 'PORT_ARRIVAL', occurredAt: '2026-11-25T06:58:00+08:00', org: '海南洋浦国际港务有限公司', operator: '闸口理货 · 陈明', location: '洋浦港区 2# 泊位', docNo: 'ARR-2026-1201', extra: { temp: '-0.3℃', remark: '卸船 8,600 箱，冷柜交接正常' } },
  { batch: 'CL-CH-2026-1108', stage: 'INSPECTION', occurredAt: '2026-11-25T13:20:00+08:00', org: '海口海关动植物检疫处', operator: '查验关员 · 王海涛', location: '洋浦海关查验中心', docNo: 'CIQ-HN-2026-42118', extra: { remark: '检疫性有害生物筛查未检出，准予入境' } },
  { batch: 'CL-CH-2026-1108', stage: 'BONDED_STORAGE', occurredAt: '2026-11-26T09:05:00+08:00', org: '海南自贸港保税仓储服务有限公司', operator: '仓管 · 李雪梅', location: '洋浦综保区冷链仓 A3', docNo: 'RK-2026-21102', extra: { temp: '-0.6℃', remark: '入库 8,600 箱，库位 A3-01 至 A3-24' } },
  { batch: 'CL-CH-2026-1108', stage: 'CUSTOMS_RELEASE', occurredAt: '2026-11-27T15:40:00+08:00', org: '洋浦海关综合业务科', operator: '审单关员 · 黄志强', location: '洋浦海关报关大厅', docNo: '530420261000119033', extra: { remark: '保税电商出区申报，清单核放' } },

  // ── 日本护肤品
  { batch: 'JP-SK-2026-0219', stage: 'ORIGIN_DISPATCH', occurredAt: '2026-11-05T10:15:00+08:00', org: '日本资生堂商事株式会社', operator: '供应商接口 · 系统直连', location: '日本 · 横滨物流中心', docNo: 'PK-JP-60418', extra: { containerNo: 'TCLU4482016', remark: '整柜 2,400 箱，中文标签已加贴' } },
  { batch: 'JP-SK-2026-0219', stage: 'IN_TRANSIT', occurredAt: '2026-11-06T19:40:00+08:00', org: '商船三井株式会社', operator: '订舱系统同步', location: '横滨港 → 洋浦港', docNo: 'MOE-2026-4471', extra: { vessel: 'ONE HARMONY', voyage: '047N', remark: '普柜运输，无温控要求' } },
  { batch: 'JP-SK-2026-0219', stage: 'PORT_ARRIVAL', occurredAt: '2026-11-20T08:25:00+08:00', org: '海南洋浦国际港务有限公司', operator: '闸口理货 · 吴强', location: '洋浦港区 1# 泊位', docNo: 'ARR-2026-1190', extra: { remark: '箱体完好，封识一致' } },
  { batch: 'JP-SK-2026-0219', stage: 'INSPECTION', occurredAt: '2026-11-20T15:35:00+08:00', org: '海口海关商品检验处', operator: '查验关员 · 陈静', location: '洋浦海关查验中心', docNo: 'CIQ-HN-2026-41886', extra: { remark: '化妆品备案信息核对通过，标签检验合格' } },
  { batch: 'JP-SK-2026-0219', stage: 'BONDED_STORAGE', occurredAt: '2026-11-21T11:12:00+08:00', org: '海南自贸港保税仓储服务有限公司', operator: '仓管 · 何俊', location: '洋浦综保区 B1 仓库', docNo: 'RK-2026-21055', extra: { remark: '实收 2,400 箱，库位 B1-31 至 B1-38' } },
  { batch: 'JP-SK-2026-0219', stage: 'CUSTOMS_RELEASE', occurredAt: '2026-11-23T09:48:00+08:00', org: '洋浦海关综合业务科', operator: '审单关员 · 林芳', location: '洋浦海关报关大厅', docNo: '530420261000118866', extra: { remark: '离岛免税品调拨，准予出区' } },
  { batch: 'JP-SK-2026-0219', stage: 'DOMESTIC_DELIVERY', occurredAt: '2026-11-24T14:20:00+08:00', org: '海南免税品供应链有限公司', operator: '调度员 · 郑楠', location: '海口免税品集散中心', docNo: 'CK-2026-31120', extra: { remark: '配送至三亚国际免税城等 4 个门店' } },

  // ── 法国红酒
  { batch: 'FR-WN-2026-0075', stage: 'ORIGIN_DISPATCH', occurredAt: '2026-11-11T22:05:00+08:00', org: '法国 Domaines Barons de Rothschild', operator: '供应商接口 · 系统直连', location: '法国 · 波尔多酒庄', docNo: 'PK-FR-20955', extra: { containerNo: 'CMAU9012774', remark: '原瓶原装，附酒庄出库清单' } },
  { batch: 'FR-WN-2026-0075', stage: 'IN_TRANSIT', occurredAt: '2026-11-12T20:30:00+08:00', org: '达飞轮船（中国）有限公司', operator: '订舱系统同步', location: '勒阿弗尔港 → 洋浦港', docNo: 'CMDU-AR-7721', extra: { vessel: 'CMA CGM VELA', voyage: '0FL9RW', remark: '恒温柜 16℃，避免酒体受热' } },
  { batch: 'FR-WN-2026-0075', stage: 'PORT_ARRIVAL', occurredAt: '2026-11-26T10:40:00+08:00', org: '海南洋浦国际港务有限公司', operator: '闸口理货 · 吴强', location: '洋浦港区 3# 泊位', docNo: 'ARR-2026-1208', extra: { temp: '15.8℃', remark: '恒温柜交接，温度记录完整' } },
  { batch: 'FR-WN-2026-0075', stage: 'INSPECTION', occurredAt: '2026-11-27T16:15:00+08:00', org: '海口海关商品检验处', operator: '查验关员 · 陈静', location: '洋浦海关查验中心', docNo: 'CIQ-HN-2026-42206', extra: { remark: '中文背标备案号核验通过，抽样送检' } },
];

function buildEvents() {
  const productMap = new Map(PRODUCTS.map((p) => [p.batchNo, p]));
  const sorted = RAW_EVENTS.slice().sort((a, b) => {
    if (a.occurredAt === b.occurredAt) return a.docNo.localeCompare(b.docNo);
    return a.occurredAt < b.occurredAt ? -1 : 1;
  });
  return sorted.map((e, i) => {
    const p = productMap.get(e.batch);
    const stage = STAGES[e.stage];
    const payload = Object.assign(
      {
        ref: 'CE-2026-' + String(i + 1).padStart(5, '0'),
        batchNo: p.batchNo,
        productName: p.name,
        brand: p.brand,
        hsCode: p.hsCode,
        origin: p.origin,
        spec: p.spec,
        qty: p.qty,
        unit: p.unit,
        importer: p.importer,
        supplier: p.supplier,
        tradeMode: p.tradeMode,
        stage: e.stage,
        stageLabel: stage.label,
        stageOrder: stage.order,
        docType: stage.docType,
        docNo: e.docNo,
        docHash: sha256([e.docNo, e.org, e.occurredAt].join('|')),
        org: e.org,
        operator: e.operator,
        location: e.location,
        occurredAt: e.occurredAt,
      },
      e.extra || {}
    );
    return { payload: payload, submitter: e.org, timestamp: e.occurredAt };
  });
}

let cached = null;

/** 生成 4 个节点各自启动时都会得到的同一份链（固定时间戳 + 固定出块者） */
function seedBlocks() {
  if (cached) return cached;
  const events = buildEvents();
  const genesisTs = '2026-11-01T00:00:00+08:00';
  const genesisTx = createTx(
    {
      network: '海南自贸港跨境商品溯源与存证链',
      chainId: CHAIN_ID,
      consensus: 'PoW(d=4) + 全网广播',
      nodes: NODES.map((n) => n.id + ' ' + n.name),
      note: '创世块由主节点签发，记录联盟链初始成员',
    },
    'GENESIS',
    genesisTs,
    'GENESIS'
  );
  const blocks = [createBlock(0, ZERO_HASH, [genesisTx], genesisTs, 'N1')];
  const PER_BLOCK = 3;
  for (let i = 0; i < events.length; i += PER_BLOCK) {
    const slice = events.slice(i, i + PER_BLOCK);
    const txs = slice.map((e) => createTx(e.payload, e.submitter, e.timestamp));
    const ts = slice[slice.length - 1].timestamp;
    const prev = blocks[blocks.length - 1];
    blocks.push(createBlock(prev.index + 1, prev.hash, txs, ts, 'N1'));
  }
  cached = blocks;
  return blocks;
}

module.exports = {
  NODES,
  STAGES,
  PRODUCTS,
  buildEvents,
  seedBlocks,
  CHAIN_ID,
};
