# 织灵 MuseLoom · 交付说明

## 你要的「单个应用」

| 平台 | 产物 | 状态 |
|---|---|---|
| Windows | `dist-electron/MuseLoom-win32-x64.zip` → 双击 `MuseLoom.exe` | 已打包，未在 Windows 实机运行 |
| Linux | `dist-electron/MuseLoom-linux-x64.zip` → 运行 `MuseLoom` | **已在 Xvfb 下实测** |
| Android | `pwa/dist/MuseLoom-PWA.zip` 部署到 HTTPS 后「安装应用」 | 可安装 PWA，非 APK |
| 任意桌面 | `pwa/dist/MuseLoom.html` 单文件双击 | 已实测（file://） |

不做局域网服务：Electron/单文件都不需要起服务器。

## 主题

顶栏 `◐` 循环：跟随系统 → 浅色 → 深色，localStorage 持久化；PWA 与桌面端同一套。

## 手机端说明

- **现在可用**：把 `MuseLoom-PWA.zip` 解压到任意 HTTPS 静态站点，Android Chrome 安装后
  是独立窗口、离线可用、自动更新；
- **原生 APK**：本机没有 JDK / Android SDK，未构建。需要的话在装有 Android SDK 的环境用
  Capacitor 或 Tauri 2 Android 打包（`mobile/README.md` 有步骤）。

## 自动更新

- PWA：Service Worker 版本更新，提示后刷新即新版；
- 桌面 Electron：当前靠替换文件夹；Tauri 壳已接 updater 端点，打包后可用签名清单自动更新；
- 签名清单工具：`release/`（Ed25519 + Tauri latest.json，8 项测试）。

## 验证

```bash
cd pwa && npm test          # 23 单元 + UI + vault + 更新 + 主题 + 单文件
cd release && npm test      # 签名清单 + Tauri 配置 8 项
node desktop/scripts/verify-electron.mjs   # Linux 可执行包实测
```

## 已知限制

- Windows 包未实机验证（Linux 包已验证同一份前端）；
- Android APK 未构建；PWA 安装需 HTTPS 托管；
- Electron 版无自动更新；数据在本地，无网络请求。
