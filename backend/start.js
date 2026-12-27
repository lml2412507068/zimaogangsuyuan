'use strict';

/**
 * 一键启动：拉起 4 个链节点子进程，全部就绪后再启动网关。
 * 用法：node start.js    （Ctrl+C 一并退出）
 */

const path = require('path');
const http = require('http');
const fs = require('fs');
const { spawn } = require('child_process');
const { NODES } = require('./seed');

const PRODUCT = '自贸港跨境商品溯源与存证系统';
const PRODUCT_EN = 'FREE TRADE PORT · CROSS-BORDER TRACEABILITY & NOTARY CHAIN';
const VERSION = '2.3.7';
const PORT = Number(process.env.PORT || 8080);

// 让命令行窗口标题显示产品名（Windows 终端会即时生效）
process.title = PRODUCT;

const children = [];
let shuttingDown = false;

/* ── 终端排版：按显示宽度补空格，中文算两列 ── */
const COLOR = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR &&
  (process.platform !== 'win32' || Boolean(process.env.WT_SESSION));
const c = (code, s) => (COLOR ? '\u001b[' + code + 'm' + s + '\u001b[0m' : s);
const amber = (s) => c('38;5;180', s);
const dim = (s) => c('2', s);

function dw(s) {
  let n = 0;
  for (const ch of String(s)) {
    n += /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]/.test(ch) ? 2 : 1;
  }
  return n;
}

function padRight(s, target) {
  const gap = target - dw(s);
  return s + (gap > 0 ? ' '.repeat(gap) : '');
}

function box(title, lines, width) {
  const inner = (width || 70) - 2;
  const head = title
    ? '┌─ ' + title + ' ' + '─'.repeat(Math.max(0, inner - dw(title) - 4)) + '┐'
    : '┌' + '─'.repeat(inner) + '┐';
  const body = lines.map((l) => '│ ' + padRight(l, inner - 2) + ' │');
  const foot = '└' + '─'.repeat(inner) + '┘';
  return [head].concat(body, [foot]).join('\n');
}

function row(label, value) {
  return padRight(label, 12) + value;
}

function printBanner() {
  const lines = [
    '',
    '  ' + PRODUCT,
    '  ' + PRODUCT_EN,
    '',
    '  v' + VERSION + '    4 节点联盟链    PoW 难度 4    交易触发即时出块',
    '',
  ];
  console.log('');
  console.log(amber(box('', lines, 70)));
  console.log('');
  console.log(dim('  正在拉起节点进程，请勿关闭本窗口…'));
  console.log('');
}

function printReady() {
  const lines = [
    row('产品名称', PRODUCT),
    row('控制台入口', 'http://127.0.0.1:' + PORT),
    row('节点端口', NODES.map((n) => n.id + ':' + n.port).join('  ')),
    row('账本目录', path.join(__dirname, 'data') + path.sep),
    row('停止服务', 'Ctrl+C'),
  ];
  console.log('');
  console.log(amber(box('已就绪', lines, 70)));
  console.log('');
}

/* 子进程必须用真正的 node 可执行文件。
   在 Trae / VS Code 这类 Electron 编辑器的集成终端里，或某些工具会把 PATH 上的 node 接管，
   此时 process.execPath 指向编辑器本体（Trae CN.exe / Code.exe）或一个代理程序，
   用它 spawn 只会再拉起一个编辑器进程，四个节点起不来。
   优先级：start.bat 传入的 NODE_BINARY → 当前 execPath 是 node → 系统 Node 安装路径 → PATH 上的 node。 */
const NODE_BIN = (() => {
  if (process.env.NODE_BINARY) return process.env.NODE_BINARY;
  if (/node(\.exe)?$/i.test(process.execPath)) return process.execPath;
  if (process.platform === 'win32') {
    const sys = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs', 'node.exe');
    if (fs.existsSync(sys)) return sys;
  }
  return process.platform === 'win32' ? 'node.exe' : 'node';
})();

function spawnNode(node) {
  const child = spawn(NODE_BIN, [path.join(__dirname, 'node.js'), node.id], {
    stdio: ['ignore', 'inherit', 'inherit'],
    cwd: __dirname,
  });
  child.on('exit', (code) => {
    if (!shuttingDown) {
      console.error('[supervisor] 节点 ' + node.id + ' 退出，code=' + code + '，1.5 秒后重启');
      setTimeout(() => {
        if (!shuttingDown) spawnNode(node);
      }, 1500);
    }
  });
  children.push(child);
  return child;
}

function ping(port) {
  return new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port: port, path: '/ping', timeout: 600 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
    req.end();
  });
}

async function waitReady() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const results = await Promise.all(NODES.map((n) => ping(n.port)));
    if (results.every(Boolean)) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

function openBrowser() {
  if (process.env.NO_OPEN === '1') return;
  const url = 'http://127.0.0.1:' + (process.env.PORT || 8080);
  const cmd =
    process.platform === 'win32'
      ? ['cmd', ['/c', 'start', '', url]]
      : process.platform === 'darwin'
      ? ['open', [url]]
      : ['xdg-open', [url]];
  setTimeout(() => {
    try {
      spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true }).unref();
    } catch (e) {
      /* 打不开浏览器不影响服务 */
    }
  }, 1200);
}

function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  children.forEach((c) => {
    try {
      c.kill();
    } catch (e) {
      /* ignore */
    }
  });
  setTimeout(() => process.exit(code || 0), 300);
}

function onGatewayError(err) {
  console.log('');
  if (err && err.code === 'EADDRINUSE') {
    console.error('[gateway] 端口 ' + PORT + ' 已被占用 —— 说明已经有一套服务在运行，不必重复启动。');
    console.error('          直接访问   http://127.0.0.1:' + PORT);
    console.error('          要重启先结束旧进程：');
    console.error('            netstat -ano | findstr :' + PORT);
    console.error('            taskkill /PID <PID> /F');
  } else if (err && err.code === 'EACCES') {
    console.error('[gateway] 没有权限监听端口 ' + PORT + '，换端口再试：set PORT=8090');
  } else {
    console.error('[gateway] 网关启动失败：' + ((err && err.message) || err));
  }
  shutdown(1);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

(async () => {
  printBanner();

  const webEntry = path.join(__dirname, '..', 'frontend', 'dist', 'index.html');
  if (!fs.existsSync(webEntry)) {
    console.error('[web] 未找到前端构建产物 frontend/dist/index.html');
    console.error('      首次运行请进入 frontend 目录执行：npm install && npm run build');
    console.error('');
  }

  NODES.forEach(spawnNode);
  const ok = await waitReady();
  if (!ok) {
    console.error('[supervisor] 节点未能全部就绪，请检查端口 7001-7004 是否被占用');
    shutdown(1);
    return;
  }
  console.log(dim('[supervisor] 四个节点已就绪：' + NODES.map((n) => n.id + '@' + n.port).join('  ')));
  const server = require('./gateway');
  server.on('listening', () => {
    printReady();
    openBrowser();
  });
  server.on('error', onGatewayError);
})();
