# 手机端

## 现在就能用：安装 PWA

`../pwa/dist/MuseLoom-PWA.zip` 解压后上传到任意 HTTPS 静态站点（GitHub Pages / Netlify / Vercel），
Android Chrome 打开 → 菜单「安装应用」或顶部 ⤓ 按钮 → 独立窗口、离线可用、自动更新。

仓库的 `.github/workflows/pages.yml` 会在 push 到 `main` 后自动部署到 GitHub Pages。

## 原生 APK（需要 Android SDK）

当前环境没有 JDK / Android SDK，APK 未在本机构建。两条可选路线：

1. **Capacitor**：`npm i @capacitor/core @capacitor/cli @capacitor/android`，
   `npx cap init`，把 `pwa/dist/pwa-site` 作为 `webDir`，`npx cap add android`，
   Android Studio 或 `./gradlew assembleDebug` 出 APK；
2. **Tauri 2 Android**：`desktop/` 已接好 Tauri，装 Rust Android target 与 SDK 后
   `npx tauri android init && npx tauri android build`。

数据都走本地；若要自动更新，APK 需接 Tauri updater 或 Capacitor 的自更新方案。

## iOS

不在本项目范围（用户明确排除）。


## HarmonyOS（纯血鸿蒙）

APK 在 HarmonyOS 7 上会闪退：兼容层没有 Android WebView。原生方案见 `../harmony/`：
ArkTS + ArkWeb 工程，用 DevEco Studio 构建 `.hap`（需要华为开发者账号签名）。
