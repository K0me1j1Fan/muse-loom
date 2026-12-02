# MuseLoom Android

极简 WebView 壳，内置单文件离线应用，不依赖服务器。

- 包名：`app.museloom.android`
- Activity：`app.museloom.MainActivity`
- minSdk 23 / targetSdk 34
- 签名密钥：`keystore/debug.keystore`（**不要删除/重建**）
- 当前版本：0.4.5，versionCode 15

## 构建

```bash
export JAVA_HOME=/home/k0me1j1fan/dsh_plugin/.android/jdk-17.0.21.1+2
export ANDROID_SDK_ROOT=/home/k0me1j1fan/dsh_plugin/.android/sdk
cp ../pwa/dist/MuseLoom.html assets/index.html
./build.sh
```

脚本使用 `aapt2 + javac + d8 + zipalign + apksigner`，不需要 Gradle。

脚本会校验固定证书 `dc522b69...fd3981`。密钥缺失或证书不符会直接失败，绝不自动生成新密钥。

## 升级注意

0.4.3、0.4.4、0.4.5 使用同一签名，可以覆盖升级。更早版本签名不同，升级前必须先从旧版导出 JSON。新版支持系统文件选择器“导出 JSON / 从文件恢复”，详见 `../../docs/DATA_AND_UPGRADE.md`。
