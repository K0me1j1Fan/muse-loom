# MuseLoom Android

极简 WebView 壳，内置单文件离线应用，不依赖服务器。

- 包名：`app.museloom.android`
- Activity：`app.museloom.MainActivity`
- minSdk 23 / targetSdk 34
- 签名密钥：`keystore/debug.keystore`（**不要删除/重建**）
- 当前版本：0.4.3，versionCode 13

## 构建

```bash
export JAVA_HOME=/home/k0me1j1fan/dsh_plugin/.android/jdk-17.0.21.1+2
export ANDROID_SDK_ROOT=/home/k0me1j1fan/dsh_plugin/.android/sdk
cp ../pwa/dist/MuseLoom.html assets/index.html
./build.sh
```

脚本使用 `aapt2 + javac + d8 + zipalign + apksigner`，不需要 Gradle。

## 升级注意

0.4.3 与 0.4.2 的签名证书不同，**不能覆盖安装**。详见 `../../docs/DATA_AND_UPGRADE.md`。
