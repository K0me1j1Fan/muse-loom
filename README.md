# MuseLoom / 织灵 — 交接包

整理时间：2026-12-02  
当前版本：**0.4.3（本次上传）**  
最新已发布版本：**0.4.2**

## 先看这里

1. **`HANDOFF.md`** — 交接总览、当前状态、关键风险；
2. **`docs/GITHUB_AND_RELEASE.md`** — GitHub 地址、认证方式、版本与发布规则；
3. **`docs/BUILD_AND_TEST.md`** — 各平台构建、测试命令；
4. **`docs/DATA_AND_UPGRADE.md`** — 数据位置、升级保留、Android 签名问题；
5. **`docs/ARCHITECTURE.md`** — 代码结构、数据模型、功能边界。

## 目录

```
pwa/          三端共用的核心应用：HTML + CSS + 原生 JS，含测试
android/      无 Gradle 的 WebView APK 工程（签名密钥不入库）
electron-app/ Linux / Windows 桌面壳
docs/         交接与架构文档
tools/        GitHub API 上传脚本与说明
.github/      Pages 与 Electron 构建工作流
```

发布资产（APK / Setup / AppImage / deb）只放 GitHub Releases，不提交进仓库。

## 快速运行（Linux）

本机已安装 0.4.3，可直接：

```bash
muse-loom
```

源码开发：

```bash
cd pwa
node scripts/serve.mjs . 4173
# 浏览器打开 http://127.0.0.1:4173/
```

测试：

```bash
cd pwa
npm test
```

## 重要提醒

- **0.4.3 的 APK 签名与 0.4.2 不同**，不能覆盖安装升级；详见 `docs/DATA_AND_UPGRADE.md`；
- **不要重新生成 `android/keystore/debug.keystore`**，否则未来所有 Android 更新都会断签名；
- 0.4.3 的 `version.json` 已指向尚不存在的 v0.4.3 Release，发布前不要部署到 Pages；
- GitHub 上最新 Release 仍是 v0.4.2，0.4.3 源码与产物在本地。
