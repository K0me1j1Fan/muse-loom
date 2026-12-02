# 织灵 MuseLoom 交接文档

> 给接手的 Codex / 后续维护者。先读本文件，再按需进入 `docs/`。

## 1. 项目是什么

织灵 MuseLoom 是一个**本地优先的写作世界管理应用**：写文档、建人物/物品/地点/组织/概念、连线关系、按时间线管理事件。目标是把“写作、设定、关系、编年”放在同一个离线工作台里。

当前技术栈：

支持的平台只有三端：

- **Android**：极简 WebView 壳，应用完全内置，不依赖服务器；
- **Windows**：Electron 壳加载单文件应用；
- **Linux**：Electron 壳 + deb/AppImage。

PWA 是这三端共用的 Web 核心与开发预览，不再作为独立发布平台。HarmonyOS、Tauri 桌面骨架、DSH 插件、云端后端已从交接包和主仓移除。

## 2. 当前状态（重要）

| 项目 | 状态 |
|---|---|
| 当前工作版本 | **0.4.5**，已本地打包，待同步 GitHub |
| GitHub 最新 Release | **v0.4.3** |
| GitHub 仓库 | https://github.com/K0me1j1Fan/muse-loom |
| Pages / 更新清单 | https://k0me1j1fan.github.io/muse-loom/ |
| 0.4.5 源码是否已推送 | **否，等待 GitHub 同步** |
| Android 更新签名 | **0.4.5 与 0.4.3/0.4.4 一致，可覆盖升级** |

0.4.3 的内容是：

- 把 0.4.2 的“插画大厅 + 无底栏”回退为 **写作首页 + 四栏底部导航**（写作/设定/关系/编年）；
- 保留书本编辑、编年自定义纪元/实体时间线、关系类型矩阵；
- 移除具体人名/地名示例，统一为“某人物/某地点/某物品/某事件”等通用占位；
- Android 签名密钥从临时 `build/` 固定到 `app/android/keystore/debug.keystore`；
- 版本号保持 0.4.3，未再 bump。

**接手第一件事**：核对 v0.4.3 Release 与 Pages 更新清单，并在真机验证 Android 升级路径。0.4.3 已发布，`version.json` 已指向 v0.4.3。

## 3. 关键风险

### 3.1 Android 签名（最高优先级）

旧 `build.sh` 每次构建先 `rm -rf build`，把 `debug.keystore` 一起删掉再生成，所以 **0.4.2 与 0.4.3 的签名证书不同**：

- 0.4.2 证书 SHA-256：`921cf5bbd1115b65c6c623979774388747c1e065a0c4f6c6677ab86afd955f0c`
- 0.4.3 证书 SHA-256：`dc522b69ac9c9ff3c6d36b11ca576a6a2f199405e6d7dcfe2b0c1b1f96fd3981`

后果：0.4.3 APK **不能覆盖安装**到 0.4.2，会报签名不一致；卸载旧版会清掉 WebView localStorage。

当前已把 0.4.3 的密钥固定到 `app/android/keystore/debug.keystore`，今后构建会复用同一签名。**这是必须备份的文件**。仓库/公开 Git 不包含私钥；新工作树构建前请从交接包或备份复制到 `android/keystore/debug.keystore`，不要重新生成。

如果必须在旧 Android 用户上保留数据：先让用户导出项目 JSON，卸载旧版，安装 0.4.3，再导入。没有旧私钥就无法重新签出与 0.4.2 兼容的 APK。

### 3.2 版本号多处同步

发布前必须同时改：

- `app/pwa/src/app.js` 的 `APP_VERSION`
- `app/pwa/index.html` 顶栏版本显示
- `app/pwa/package.json`
- `app/electron/package.json`
- `app/android/AndroidManifest.xml` 的 `versionName` 与 `versionCode`（单调递增）
- `app/pwa/version.json`（线上更新清单）
- Release notes

任何一处漏改都会造成“检查更新”与实际版本不一致。

### 3.3 不要提交的秘密

- `android/keystore/debug.keystore`（私钥）
- GitHub token / `gh auth token` 输出
- 任何 sudo 密码、服务器 SSH 私钥、域名 DNS 凭据

交接包里的密钥仅用于本机继续构建，发布到 GitHub 时应放在仓库外。

## 4. 代码地图

```
app/pwa/src/
  core.js      纯领域逻辑：时间、实体、关系、回收站、导入导出、relationKindsFor
  graph.js     Canvas 关系图：拖拽、缩放、布局持久化
  vault.js     File System Access 文件夹导入导出
  lobby.js     0.4.2 的插画大厅 SVG（0.4.3 未接入，保留给后续重做）
  app.js       页面、路由、事件、设置、引导、书本编辑器
app/pwa/tests/ 单元 + Playwright UI + 兼容/更新/主题/单文件测试
app/android/   无 Gradle 构建，assets/index.html 为打包后的单文件
app/electron/  main.js + app.html + package.json
docs/          交接与架构文档
```

更细的模块与数据模型见 `docs/ARCHITECTURE.md`。

## 5. 常用命令

```bash
# PWA 开发
cd app/pwa
node scripts/serve.mjs . 4173

# PWA 全量测试
cd app/pwa
npm test

# 生成单文件
cd app/pwa
node scripts/build-single.mjs
# 产物：app/pwa/dist/MuseLoom.html

# Android（本机 SDK 路径）
cd app/android
export JAVA_HOME=/home/k0me1j1fan/dsh_plugin/.android/jdk-17.0.21.1+2
export ANDROID_SDK_ROOT=/home/k0me1j1fan/dsh_plugin/.android/sdk
./build.sh
```

完整的 Electron / deb / AppImage / Windows 构建见 `docs/BUILD_AND_TEST.md`。

## 6. GitHub 与发布

- 仓库：`K0me1j1Fan/muse-loom`
- Pages：`https://k0me1j1fan.github.io/muse-loom/`
- 最新 Release：`v0.4.2`
- 发布规则、资产命名、检查清单：**`docs/GITHUB_AND_RELEASE.md`**

发布前必须：

1. `npm test` 全绿；
2. 所有版本号同步；
3. 构建 4 个平台资产；
4. 写 checksums 与 release notes；
5. 打 tag `vX.Y.Z` 并上传资产；
6. 更新 `version.json` 后等 Pages 部署；
7. 用旧版客户端验证“检查更新”。

## 7. 数据与升级

- PWA：`localStorage["muse-loom/pwa/v1"]`
- Linux Electron：`~/.config/muse-loom`
- Windows Electron：`%APPDATA%\muse-loom`
- Android：WebView localStorage（同一签名覆盖安装才保留）
- 应用内可导出/导入项目 JSON

详见 `docs/DATA_AND_UPGRADE.md`。

## 8. 待办与方向

见 `docs/ROADMAP_AND_ISSUES.md`。最优先：

1. 验证 v0.4.3 发布与 Android 旧版迁移路径；
2. 用专门的 skill 重新设计大厅（当前 `lobby.js` 只保留素材/思路，不接入）；
3. 补齐 Windows/Android 实机回归；
4. 只维护三端；不要重新引入其它平台骨架。

## 9. 原始工作区

`/home/k0me1j1fan/dsh_plugin` 仍是原始开发/构建工作区，保留 SDK、Electron 缓存、旧安装包和调试脚本；**交接包的 `app/` 是整理后的源码副本，建议 Codex 以 `~/MuseLoom` 为工作目录**。不要同时修改两份，避免版本分叉。

旧版二进制未复制进交接包；GitHub Releases 保留历史，原工作区也仍保留 0.3.x–0.4.3 构建，可按需清理。

## 10. 工作方式约定

- 用户要求**谨慎、慢、反复测试**；不要一次大改后不验证；
- 每次 UI 改动至少跑 `npm test`，并检查截图；
- 版本发布只在用户明确要求时做；
- 不随意改包名、应用 ID、签名、数据路径；
- 不引入需要联网的运行时依赖；应用必须离线可用；
- 文档中的示例一律使用“某人物/某地点”等通用占位，不写具体人名地名。
