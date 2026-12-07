# MuseLoom / 织灵 — 交接包

整理时间：2026-12-03
当前版本：**0.4.9（本地测试通过，准备发布）**
最新已发布版本：**0.4.8**

## 先看这里

1. **`HANDOFF.md`** — 交接总览、当前状态、关键风险；
2. **`docs/GITHUB_AND_RELEASE.md`** — GitHub 地址、认证方式、版本与发布规则；
3. **`docs/BUILD_AND_TEST.md`** — 各平台构建、测试命令；
4. **`docs/DATA_AND_UPGRADE.md`** — 数据位置、升级保留、Android 签名问题；
5. **`docs/ARCHITECTURE.md`** — 代码结构、数据模型、功能边界。
6. **`docs/BACKEND_FEASIBILITY.md`** — 私人服务器、账号、云同步与远端访问方案。

后端源码与部署说明见 `backend/README.md`；公网隧道尚未启用，等待域名和 Cloudflare Tunnel 令牌。

## 目录

```
app/            应用源码（不含 node_modules / SDK / 构建缓存）
  pwa/          三端共用的核心应用：HTML + CSS + 原生 JS，含测试
  android/      无 Gradle 的 WebView APK 工程 + 固定签名密钥
  electron/     Linux / Windows 桌面壳
docs/           交接与架构文档
releases/0.4.9/ 当前全平台构建产物 + 校验和
archive/        旧版本索引（实际旧包在 GitHub Releases）
tools/          GitHub API 上传脚本与说明
```

## 快速运行（Linux）

本机当前仍是已安装的 0.4.3；0.4.9 构建产物位于 `releases/0.4.9/`：

```bash
muse-loom
```

源码开发：

```bash
cd app/pwa
node scripts/serve.mjs . 4173
# 浏览器打开 http://127.0.0.1:4173/
```

测试：

```bash
cd app/pwa
npm test
```

## 重要提醒

- **0.4.3–0.4.9 使用同一 APK 签名**，可以覆盖升级并保留数据；
- **更早的 0.3.x / 0.4.2 签名不同**，必须先导出 JSON 再卸载重装；
- **不要重新生成 `app/android/keystore/debug.keystore`**，否则未来所有 Android 更新都会断签名；
- GitHub 最新 Release 已发布 v0.4.8，0.4.9 准备发布。
