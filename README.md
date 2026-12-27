# zimaogangsuyuan · 自贸港跨境商品溯源与存证系统

基于**自研四节点联盟链**的跨境商品溯源存证原型：四个节点（N1 洋浦港主节点、N2 海口海关节点、N3 保税仓储节点、N4 监管备份节点）各自独立进程、独立端口、独立账本，存证经网关提交后由 N1 打包出块（SHA-256 TxID、Merkle 根、PoW 前导 4 个 0），其余节点逐块校验后同步。前端为 Vue 3 单页控制台，由 8080 网关直接托管。

## 下载与运行

**环境要求**：Node.js 18 及以上（推荐 22，官网 nodejs.org 下载 LTS 版安装）。无需 `npm install`，无需额外安装依赖。

1. 在 GitHub 页面点 **Code → Download ZIP**，解压到任意目录；
2. 进入 `backend` 目录，**双击 `start.bat`**（会一次拉起 4 个节点和网关，并自动打开浏览器）；
   - 或者在 `backend` 目录的命令行里执行：`node start.js`
   - 不要关闭弹出的黑色窗口；停止服务按 `Ctrl+C`
3. 浏览器访问 `http://127.0.0.1:8080`（没自动弹出就手动输入）。

启动后应看到：`四个节点已就绪：N1@7001  N2@7002  N3@7003  N4@7004`，页面总览为 **4/4 节点在线、区块高度 11、存证 31 笔、5 个批次**。

### 分开启动（5 个窗口）

`backend` 目录下双击或命令行运行：

| 脚本 | 作用 | 端口 |
|---|---|---|
| `n1.bat` | N1 洋浦港主节点 | 7001 |
| `n2.bat` | N2 海口海关节点 | 7002 |
| `n3.bat` | N3 保税仓储节点 | 7003 |
| `n4.bat` | N4 监管备份节点 | 7004 |
| `gw.bat` | 网关 + 托管前端页面 | 8080 |

也可以不双击，直接用命令：`node node.js N1`、`node node.js N2`、`node node.js N3`、`node node.js N4`、`node gateway.js`。

## 目录结构

```
backend/     节点程序 node.js、网关 gateway.js、一键启动 start.js、
             演示数据 seed.js、批次档案 registry.js、巡检脚本 inspect.js、data/ 账本
contracts/   链码核心 core.js（TxID、Merkle、PoW、整链校验，四节点共用）
frontend/    Vue 3 源码 src/ 与已构建产物 dist/（网关直接托管 dist）
wendang/     项目说明、接口清单、部署与运维文档
```

## 常用操作

- **巡检**：`node backend/inspect.js`（逐个检查 4 个节点端口、高度、末块哈希、完整性，全部一致退出码 0）
- **重置演示数据**：停止服务后删除 `backend/data/` 下的 `N1.json`～`N4.json` 和 `registry.json`，重新启动即恢复 11 区块 / 31 存证 / 5 批次的初始状态
- **改前端后重新构建**：`cd frontend && npm install && npm run build`，然后刷新页面
- **8080 被占用**：`set PORT=8090` 后 `node start.js`，访问 `http://127.0.0.1:8090`

## 常见问题

1. **下载解压后运行弹出“打开文件 - 安全警告”**：这是 Windows 对网络来源文件的提示。可点“取消”，然后打开系统自带的 PowerShell，进入解压目录执行
   `Get-ChildItem -Recurse -File | Unblock-File`，
   或右键 ZIP 文件 → 属性 → 勾选“解除锁定”后再解压。
2. **提示端口被占用**：说明已有一份服务在跑，直接访问 `http://127.0.0.1:8080`，或先关闭旧的黑色窗口。
3. **`n1` 等脚本乱码**：仓库内 `.bat` 已改为纯 ASCII 英文，不再依赖系统代码页；如仍有问题，直接用 `node start.js`、`node node.js N1`、`node gateway.js` 命令代替。
