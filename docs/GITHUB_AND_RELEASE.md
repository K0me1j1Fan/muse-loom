# GitHub 连接与版本发布规则

## 1. 仓库

| 用途 | 地址 |
|---|---|
| 主应用（PWA/APK/桌面包） | https://github.com/K0me1j1Fan/muse-loom |
| Pages / 更新清单 | https://k0me1j1fan.github.io/muse-loom/ |
| Release 历史 | https://github.com/K0me1j1Fan/muse-loom/releases |

当前状态：

- GitHub 最新 Release：**v0.4.3**
- 本地工作版本：**0.4.7（本地已打包，尚未推送/发布）**
- Pages 上的更新清单尚未发布 0.4.7
- `pwa/version.json` 已改为 0.4.7，**GitHub 同步并创建 Release 前不要部署 Pages**

## 2. 认证

本机 GitHub CLI 已登录（账号 `K0me1j1Fan`）：

```bash
gh auth status
```

如换机器：

```bash
gh auth login
# 或使用有 repo 权限的 token（不要写进仓库）
```

仓库 HTTPS push 在历史环境曾失败，因此曾有 `tools/upload.mjs` 走 Git Data API 上传。优先尝试普通 `git push`；若失败再用 API 脚本。

`tools/upload.mjs` 用法：

```bash
cd <一个已提交的 git 工作树>
node /home/k0me1j1fan/MuseLoom/tools/upload.mjs K0me1j1Fan muse-loom .
```

它通过 `gh auth token` 读取凭据，不存储 token。

## 3. Pages 构建

`.github/workflows/pages.yml` 在 push main 时：

1. `node pwa/scripts/build-single.mjs`
2. 复制 `pwa/index.html`、`styles.css`、`sw.js`、`manifest.webmanifest`、`icon.svg`、`version.json`、`pwa/src`、`pwa/icons`、`pwa/dist/MuseLoom.html` 到 `_site`
3. 发布 GitHub Pages

因此新增 `pwa/src/*.js` 时不需要改 workflow，但必须保证 `sw.js` 的 `ASSETS` 包含它（测试会检查）。

## 4. 版本号规则

采用语义化版本 `MAJOR.MINOR.PATCH`：

- **MAJOR**：数据结构不兼容 / 需要迁移；
- **MINOR**：功能新增；
- **PATCH**：修复、文案、样式小改。

发布时必须同步：

| 位置 | 字段 |
|---|---|
| `pwa/src/app.js` | `APP_VERSION = 'X.Y.Z-pwa'` |
| `pwa/index.html` | 顶栏 `vX.Y.Z-pwa` |
| `pwa/package.json` | `version` |
| `electron-app/package.json` | `version` |
| `android/AndroidManifest.xml` | `versionName` |
| `android/AndroidManifest.xml` | `versionCode`（**必须递增**） |
| `pwa/version.json` | `version` 与下载链接 |
| Release notes | 标题与资产名 |

不要复用已发布的 tag；不要 force-push 已发布 tag。

## 5. Release 资产命名

统一放在 GitHub Release `vX.Y.Z`：

```
MuseLoom-android-X.Y.Z.apk
MuseLoom-Setup-X.Y.Z.exe
MuseLoom-X.Y.Z-x86_64.AppImage
muse-loom_X.Y.Z_amd64.deb
（PWA zip / 单文件不再作为发布资产）
SHA256SUMS.txt
```

Release 说明包含：

- 新增/修复；
- 升级与数据保留说明；
- Android 签名变化（如适用）；
- 安装方式；
- 校验和链接。

## 6. 发布检查清单

1. [ ] 工作树干净，`npm test` 全绿；
2. [ ] 所有版本号已同步，`versionCode` 已 +1；
3. [ ] 构建 PWA / APK / deb / AppImage / Windows；
4. [ ] 在至少 Linux 实机启动验证；Windows/Android 若无设备，明确标注“未实机验证”；
5. [ ] 生成 `SHA256SUMS.txt`；
6. [ ] 先创建 tag `vX.Y.Z`，再上传资产；
7. [ ] 更新 `pwa/version.json` 并 push，确认 Pages 已部署；
8. [ ] 用旧版检查更新；
9. [ ] 备份 Android keystore；
10. [ ] 归档旧版本的发布说明/校验和。

## 7. 签名与密钥

- Android keystore：`app/android/keystore/debug.keystore`（私钥，**不入公开仓库**）
- 0.4.3 证书 SHA-256：`dc522b69ac9c9ff3c6d36b11ca576a6a2f199405e6d7dcfe2b0c1b1f96fd3981`
- 不要重新生成密钥；一旦丢失，后续 APK 将无法覆盖升级
- Windows 安装包未签名；Electron 未启用代码签名/自动更新

## 8. 平台范围

只发布 Android / Windows / Linux 三端。PWA 是共用核心，不作为独立发布平台；HarmonyOS、Tauri 骨架、插件与云后端已移除。

## 10. Worktree 开发约定

`main` 只保留三端源码与文档，不提交安装包、构建缓存或签名密钥。

```bash
git clone https://github.com/K0me1j1Fan/muse-loom.git muse-loom
cd muse-loom
git worktree add ../muse-loom-feature -b feat/<feature> main

# 新工作树首次构建 Android 前，从交接包或安全备份复制签名密钥：
mkdir -p android/keystore
cp /path/to/backup/debug.keystore android/keystore/debug.keystore
```

工作树内：

```bash
cd pwa && npm test
node scripts/serve.mjs . 4173
```

合并前至少：`npm test` 全绿、0.4.3 实机启动、Android 包名/签名不变。发布资产只上传 GitHub Release，不提交回 `main`。
