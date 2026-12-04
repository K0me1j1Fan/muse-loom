# 构建与测试

## 0. 环境

本机可用路径（交接包未复制 SDK / node_modules）：

- Node.js 22
- Playwright Chromium：`/home/k0me1j1fan/.cache/ms-playwright/chromium-1237/chrome-linux64/chrome`
- Electron packager：`/home/k0me1j1fan/dsh_plugin/electron-build/node_modules/.bin/electron-packager`
- Android JDK 17：`/home/k0me1j1fan/dsh_plugin/.android/jdk-17.0.21.1+2`
- Android SDK：`/home/k0me1j1fan/dsh_plugin/.android/sdk`
- NSIS：`/home/k0me1j1fan/dsh_plugin/.pack/nsis-root/usr/bin/makensis`
- AppImage 工具：`mksquashfs`、运行时 `/home/k0me1j1fan/dsh_plugin/.pack/runtime-x86_64`

换机器时需要重新安装这些依赖；应用运行时本身不需要网络。

## 1. PWA 开发与测试

```bash
cd app/pwa
node scripts/serve.mjs . 4173
# http://127.0.0.1:4173/
```

测试：

```bash
npm test
```

包含：

- `core` + `graph` 单元
- `vault` 单元 / UI
- Service Worker 预缓存清单
- UI 全流程
- 安装条件、老 WebView 兼容、引导、更新、主题、单文件离线

注意：

- 不要用 `node --test tests/`（Node 会模块解析失败），用 `node --test tests/*.test.mjs`；
- `tests/ui.test.mjs` 依赖本机 Playwright 绝对路径，换机器需改路径；
- 截图输出在 `tests/shots/`。

## 2. 单文件

```bash
cd app/pwa
node scripts/build-single.mjs
# dist/MuseLoom.html
```

`build-single.mjs` 的 `FILES` 顺序为 `core / graph / vault / lobby / app`；新增模块必须同时加入这里和 `sw.js` 的 `ASSETS`，否则 `test:pwa` 会失败。

## 3. Linux 安装包

先打 Electron 目录：

```bash
cd app
HOME=/home/k0me1j1fan/dsh_plugin/.home \
ELECTRON_MIRROR=https://cdn.npmmirror.com/binaries/electron/ \
/home/k0me1j1fan/dsh_plugin/electron-build/node_modules/.bin/electron-packager \
  ./electron MuseLoom --platform=linux --arch=x64 \
  --electron-version=31.7.7 --out=../dist-electron \
  --overwrite --app-version=0.4.8
```

再组 deb（`/opt/muse-loom` + `/usr/bin/muse-loom` 包装 + desktop + 图标）：

```bash
# 关键点：control 的 Version 必须与 app 版本一致；
# 包装脚本：exec /opt/muse-loom/MuseLoom --no-sandbox "$@"
# 安装后：sudo chmod -R a+rX /opt/muse-loom
```

AppImage：把 `MuseLoom-linux-x64` 放进 `AppDir/opt/museloom`，写 `AppRun`，`mksquashfs` 后拼上 type2 runtime。

## 4. Windows

```bash
electron-packager ./electron MuseLoom --platform=win32 --arch=x64 \
  --electron-version=31.7.7 --out=../dist-electron --overwrite --app-version=0.4.8
```

NSIS 脚本使用 `electron-app/installer.nsi` 生成 `MuseLoom-Setup-0.4.8.exe`。安装器会从卸载注册项自动识别旧安装目录并覆盖程序文件，保留 `%APPDATA%\MuseLoom` 数据；安装器未签名，Windows SmartScreen 会提示。

## 5. Android

```bash
cd app/android
export JAVA_HOME=/home/k0me1j1fan/dsh_plugin/.android/jdk-17.0.21.1+2
export ANDROID_SDK_ROOT=/home/k0me1j1fan/dsh_plugin/.android/sdk
cp ../pwa/dist/MuseLoom.html assets/index.html
./build.sh
# MuseLoom.apk
```

- 无 Gradle；`aapt2` / `javac` / `d8` / `zipalign` / `apksigner`；
- 包名 `app.museloom.android`，minSdk 23，targetSdk 34；
- 签名使用 `app/android/keystore/debug.keystore`，**不要删除/重建**；缺失或证书不匹配时构建会直接失败；
- 每次发布把 `versionCode` +1，`versionName` 与主版本一致；
- 当前 0.4.3 签名与 0.4.2 不同，升级限制见 `DATA_AND_UPGRADE.md`。

## 6. 验证清单

```bash
cd app/pwa && npm test
# Android
apksigner verify --print-certs <apk>
# Linux
sudo dpkg -i releases/0.4.8/muse-loom_0.4.8_amd64.deb
muse-loom
```

历史数据继承可用真实旧版与新包验证：

```bash
cd app/pwa
npm run test:electron-history
```

Electron 可用 Xvfb + CDP 做启动验证；历史上使用 `/home/k0me1j1fan/dsh_plugin/.debug/verify-installed.mjs`，不在交接包内。
