# 织灵 MuseLoom

本地优先的灵感 / 设定 / 关系 / 编年写作台。手机可安装为 PWA，桌面有 Windows / Linux 便携版，
数据只存在本机，不上传网络。

![写作](pwa/tests/shots/02-write-list.png)
![关系图](pwa/tests/shots/10-graph.png)

## 下载与安装

### Android / 手机

**https://k0me1j1fan.github.io/muse-loom/**（GitHub Pages，HTTPS）

Chrome 打开 → 菜单 **安装应用 / 添加到主屏幕** → 独立窗口、离线可用、自动更新。

> 也可以下载 **`MuseLoom-android-0.4.2.apk`**（debug 签名、内置离线应用、不自动更新）。
> 需要自动更新时用 PWA。详见 `android/README.md`。

### Windows

[Releases](https://github.com/K0me1j1Fan/muse-loom/releases) 下载：

- **安装包** `MuseLoom-Setup-0.4.2.exe`：按用户安装到 `%LOCALAPPDATA%\Programs\MuseLoom`，
  自动创建桌面/开始菜单快捷方式与卸载项，不需要管理员权限；未签名，SmartScreen 选「仍要运行」。
- **免安装** `MuseLoom-win32-x64.zip`：解压后双击 `MuseLoom.exe`。

> Windows 产物为交叉编译，尚未在 Windows 实机验证；Linux 安装包已在 Xvfb 下实测。

### Linux

Releases 下载 **`MuseLoom-0.4.2-x86_64.AppImage`**：

```bash
chmod +x MuseLoom-0.4.2-x86_64.AppImage
./MuseLoom-0.4.2-x86_64.AppImage
```

也可用免安装目录 `MuseLoom-linux-x64.zip`。AppImage 已在 Xvfb 下实测启动。

### 不想安装

- `MuseLoom.html`：单文件版，双击用浏览器打开即可离线写作；
- `MuseLoom-PWA.zip`：丢到任意 HTTPS 静态站点即可安装。

## 功能

- **写作**：文档、搜索、文件夹分类、Markdown 编辑/预览、单篇 `.md` 导出；
- **设定**：人物 / 物品 / 地点 / 组织 / 概念，按类型字段、别名、范围、关系；
- **关系**：Canvas 触摸图谱（拖拽 / 双指缩放 / 平移 / 吸附 / 自动整理）与列表；
- **编年**：事件按世界时间排序、参与者、时间切片滑杆、增删改；实体页直接显示并调整相关事件时间；
- **回收站**：软删除 30 天，逐条恢复 / 永久删除 / 清空；
- **数据**：JSON 导入导出、vault 文件夹导出导入（Chromium 目录 API）、PWA 离线缓存；
- **主题**：跟随系统 / 浅色 / 深色，手动切换并记住；
- **更新**：Service Worker 版本握手 + 应用内「检查更新」（GitHub Pages 清单，更新不清本地数据）。

## 开发

```bash
cd pwa
npm test                 # 单元 + Playwright（需 Chromium）
node scripts/serve.mjs . 4173
node scripts/build-single.mjs   # 生成单文件 dist/MuseLoom.html
```

桌面壳：`desktop/`（Tauri 2 配置骨架）与 `electron-app/`（已验证的 Electron 壳）。
发布清单：`release/`（Ed25519 签名 + Tauri latest.json）。
CI：`.github/workflows/pages.yml` 自动发 Pages；`desktop.yml` 打 Windows/Linux 包。

## 结构

```
pwa/          前端（无构建、ES modules、Service Worker）
electron-app/ Electron 壳（app.html 由 pwa/dist 生成）
desktop/      Tauri 2 壳骨架
release/      签名更新清单工具
android/      Android WebView APK 构建
mobile/       手机端说明
docs/         设计/多端文档
```

## 数据与隐私

- 无后端、无遥测；除同源静态资源外不发请求；
- 数据在浏览器 `localStorage["muse-loom/pwa/v1"]`（桌面在 Electron userData）；
- 换设备用 JSON 或 vault 文件夹迁移。

## 限制

- APK 为 debug 签名、内置离线前端，不自动更新；
- Windows 安装包/便携包未实机验证（交叉编译）；
- Electron 版靠替换文件夹更新，Tauri 壳的 updater 已接端点但未出包；
- 大项目仍受 `localStorage` 容量限制。

MIT License
