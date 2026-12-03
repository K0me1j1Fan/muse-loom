# 织灵 MuseLoom · PWA（移动优先）

本地优先的灵感 / 设定 / 关系 / 编年写作台，纯静态、无构建、可离线安装。
这是多端计划的第一个壳：同一套数据模型会复用到桌面（Tauri）与 Android。

## 运行

```bash
# 本机
node scripts/serve.mjs . 4173
# 手机同局域网访问（电脑防火墙放行 4173）
node scripts/serve.mjs . 4173 0.0.0.0
```

打开 `http://127.0.0.1:4173/`（手机用 `http://<电脑IP>:4173/`）。
Chrome / Edge 可「添加到主屏幕」；PWA 安装要求 HTTPS 或 localhost，局域网 HTTP 只能访问、不能安装。

## 截图

![写作列表](tests/shots/02-write-list.png)
![设定列表](tests/shots/04-codex-list.png)
![文件夹](tests/shots/08-folders.png)
![回收站](tests/shots/09-trash.png)
![关系图](tests/shots/10-graph.png)
![库](tests/shots/11-vault.png)

## 功能

- **写作**：文档列表、搜索、文件夹分类、标题/正文自动保存、编辑/预览、单篇导出 `.md`；支持 TXT / DOCX 导入、自动首行缩进、固定页框按字号自动分页
- **文档识别**：从当前正文本地推测角色、地点、物品、组织，识别结果可修改名称和类型，确认后才写入设定
- **字号**：设置中独立调节编辑与预览字号，并持久保存
- **设定**：角色 / 物品 / 地点 / 组织 / 概念，按类型字段、别名、出现范围、关系、提及统计
- **关系**：父实体与子实体分框选择，逐项确认关系；同类型子实体可批量设置统一关系；保留触摸图谱、二级筛选与通用关系词表
- **编年**：事件列表（按世界时间排序）、参与者、新建/编辑/删除
- **回收站**：软删除、30 天保留、逐条恢复/永久删除/清空（关系、文件夹同样可恢复）
- **数据**：JSON 下载、复制与导入；Android 使用系统文件选择器保存/恢复，避免 WebView 下载失效；**库（文件夹）**：导出为 `project.json` + Markdown 树
- 所有写作数据在浏览器 `localStorage["muse-loom/pwa/v1"]`，默认只保存在本机；只有同源更新检查会读取 `version.json`
- **更新**：Service Worker 缓存 + 「有新版本，刷新」握手，刷新即新版、不丢数据
- **主题**：跟随系统明暗

## 数据与隐私

- 无统计、无遥测；
- 默认只加载同源静态资源；设置中的自建服务器连接需要主动展开高级选项并操作；
- 导出 JSON 可备份/迁移；清站点数据会丢，请定期导出。

## 更新机制

1. 页面加载注册 `sw.js`；
2. 新 `sw.js` 字节变化 → 安装新缓存（不打断当前页面）；
3. 页面底部出现「有新版本可用」→ 点刷新 → `SKIP_WAITING` → `controllerchange` 自动重载；
4. 数据在 `localStorage`，与缓存版本无关，更新不丢。


## 安装与分发

### 手机（Android，推荐）

1. 把 `dist/MuseLoom-PWA.zip` 解压到任意 **HTTPS** 静态站点（GitHub Pages / Netlify / Vercel）；
2. 手机 Chrome 打开站点 → 顶部 `⤓` 或菜单「安装应用」；
3. 之后从桌面图标启动：独立窗口、离线可用、Service Worker 自动更新。

仓库已带 `.github/workflows/pages.yml`，推到 GitHub 的 `main` 即自动部署。

### 桌面

- **单文件**：`dist/MuseLoom.html` 双击即用（浏览器打开，无需服务器，数据在同一文件源下）；
- **可执行包**：`../dist-electron/MuseLoom-linux-x64.zip` / `MuseLoom-win32-x64.zip`，
  解压后运行 `MuseLoom` / `MuseLoom.exe`，不依赖 Node 或浏览器。

## 主题

顶栏 `◐/☀/☾` 在「跟随系统 → 浅色 → 深色」间循环，选择写入 localStorage，刷新后保持。

## 测试

```bash
npm test            # core 18 + graph 5 + vault 4 + UI + vault UI + 更新 + 主题 + 单文件
npm run test:core
npm run test:ui     # 需要 Playwright Chromium
npm run test:update
npm run test:electron-history # 验证 0.4.3 → 当前 Linux 包保留历史数据
```

Playwright 模块与浏览器路径可用环境变量覆盖：

```bash
PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs CHROME_PATH=/path/to/chrome npm run test:ui
```

UI 测试会自动起 `4174` 端口；截图输出到 `tests/shots/`。

## 桌面壳

`../desktop/` 是用同一份前端做的 Tauri 2 壳（窗口 + 自动更新），构建说明见该目录 README。

## 结构

```
index.html            外壳
styles.css            明暗主题 / 移动布局
src/core.js           纯领域逻辑（模型、状态折叠、导出、导入校验）
src/app.js            视图 + 交互 + 存储
sw.js                 Service Worker（缓存 + 更新握手）
scripts/serve.mjs     零依赖静态服务器
tests/                core / ui / update
```

## 已知限制（下一步）

- 存储是 `localStorage`（约 5MB），大项目要迁 IndexedDB / SQLite；
- vault 默认明文，尚未加密；
- 单项目，没有多世界切换；
- 手机原生 APK 需 Android SDK，本环境未构建（可安装 PWA 已可用）；
- 星尘（游离概念）只有筛选，没有独立的星尘盘交互。

路线：星尘盘 → 桌面 Tauri 壳与签名更新清单。
