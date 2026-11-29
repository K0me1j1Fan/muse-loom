# MuseLoom Android APK

最小 WebView 壳，内置**单文件离线应用**（`assets/index.html`），不依赖服务器。

## 产物

`MuseLoom-android-0.3.1.apk` — debug 签名，可直接侧载（需允许「安装未知来源应用」）。

- 包名 `app.museloom.android`，minSdk 23，targetSdk 34；
- 数据存在应用 WebView 的 localStorage，卸载即清；
- 不联网也能用（应用完全内置）；
- **不会自动更新**：更新需安装新 APK（PWA 版才自动更新）。

## 构建

需要 JDK 17 + Android SDK（platform 34、build-tools 34）：

```bash
export JAVA_HOME=/path/to/jdk-17
export ANDROID_SDK_ROOT=/path/to/android-sdk
./android/build.sh
```

脚本直接调用 `aapt2` / `javac` / `d8` / `zipalign` / `apksigner`，不需要 Gradle。
修改前端后重新生成 `assets/index.html`：

```bash
node pwa/scripts/build-single.mjs
cp pwa/dist/MuseLoom.html android/assets/index.html
./android/build.sh
```

## 结构

```
AndroidManifest.xml
src/app/museloom/MainActivity.java   WebView + 返回键处理
res/drawable/icon.png
assets/index.html                    构建产物（单文件应用）
build.sh                             无 Gradle 构建脚本
```
