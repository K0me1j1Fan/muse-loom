# MuseLoom Desktop (Tauri 2)

同一份 PWA 前端 + Tauri 2 壳。壳只做三件事：窗口、系统集成、自动更新。

## 前置

- Rust 1.77+ 与 Cargo
- Tauri CLI（`npm install` 后 `npx tauri`）
- Windows 需 WebView2；Linux 需 WebKitGTK（发行版包）

## 开发

```bash
cd desktop
npm install
npm run dev      # 起 4173 静态服务并打开窗口
```

## 打包

```bash
npm run build
```

产物在 `src-tauri/target/release/bundle/`。首次打包前用 `npm run icon` 生成全套平台图标
（当前仓库只放了 32/128 PNG 占位）。

## 自动更新

`src-tauri/tauri.conf.json` 的 `plugins.updater` 已接好端点与公钥占位：

1. 生成签名密钥：`npx tauri signer generate -w ~/.muse-loom/updater.key`
2. 把公钥填进 `pubkey`；私钥只在发布机保存；
3. `bundle.createUpdaterArtifacts: true` 会在打包时生成 `.sig`；
4. 发布时把产物与签名换算成 Tauri 的 `latest.json`（见 `../release/` 脚本），上传到 `endpoints`。

**注意**：Tauri updater 校验的是**产物签名（minisign）**，与 `release/` 里的 ed25519
清单是两套体系——后者用于 PWA/Android 的自托管版本检查与发布索引。

## 已知限制

- 数据目前用 WebView 的 localStorage；桌面端要改用 Tauri fs/dialog 命令才能读写
  vault 文件夹（WebView2 对 File System Access 支持有限）。
- 更新端点/公钥是占位，未在本机构建验证（本环境无 Rust 工具链）。

## Electron 便携版（已验证 Linux）

`../electron-app/` 是同一份单文件应用的 Electron 壳，产物在 `../dist-electron/`：

```bash
# 构建单文件应用
node ../pwa/scripts/build-single.mjs
cp ../pwa/dist/MuseLoom.html electron-app/app.html

# 打包（Electron 31.7.7；国内可设 ELECTRON_MIRROR）
npx @electron/packager electron-app MuseLoom --platform=linux --arch=x64 \
  --electron-version=31.7.7 --out=../dist-electron --overwrite --app-version=0.3.1
```

- Linux 包已在 Xvfb 下用 Playwright/CDP 实测：启动、建文档、切主题、持久化；
- Windows 包用官方 Electron 交叉打出，但**未在 Windows 上运行验证**；
- 更新方式：替换整个应用文件夹，数据在 `%APPDATA%\muse-loom`（Windows）或 Electron userData（Linux），不受影响；
- Electron 版暂未接自动更新；需要自动更新时走 Tauri + updater（见上）。

验证脚本：`node scripts/verify-electron.mjs`（需要 `.x11/root/usr/bin/Xvfb` 与 Playwright）。
