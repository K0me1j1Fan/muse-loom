# 织灵 MuseLoom · HarmonyOS 原生工程

纯血鸿蒙（HarmonyOS NEXT / 5.0+）的 ArkTS 工程：用 ArkWeb 的 `Web` 组件承载
内置的单文件应用，离线可用，不再依赖 Android WebView。

## 为什么 APK 会闪退

HarmonyOS 7 是纯血鸿蒙，APK 需要经过「卓易通」之类的 Android 兼容层运行。
该兼容层没有完整的 Android System WebView，`new WebView()` 初始化就会抛异常/崩进程，
所以在 APK 壳里加 try/catch 也救不回来——必须换成鸿蒙原生应用（`.hap`）。

## 工程结构

```
AppScope/                         应用级配置与图标
entry/src/main/ets/pages/Index.ets  ArkWeb 容器 + 返回键处理
entry/src/main/ets/entryability/   UIAbility 入口
entry/src/main/resources/rawfile/index.html   内置单文件应用
entry/src/main/module.json5        权限、Ability、页面配置
build-profile.json5                SDK 版本 / 产品配置
hvigorfile.ts                      hvigor 构建脚本
```

- bundleName：`app.museloom.harmony`
- 版本：`0.3.1`
- 最低 API：HarmonyOS 5.0.0(12)
- 数据：ArkWeb localStorage（本机）
- 更新：替换 `rawfile/index.html` 后重新构建 HAP；应用内不检查更新

## 用 DevEco Studio 构建

1. 安装 **DevEco Studio 5.0+**，SDK 选择 HarmonyOS NEXT API 12 或更高；
2. `File → Open` 选择本目录 `harmony/`；
3. 等待 ohpm 同步完成（首次会生成 `oh_modules`、`hvigor` 缓存）；
4. 连接手机：开发者模式 → USB 调试，`hdc list targets` 能看到设备；
5. **自动签名**：`File → Project Structure → Signing Configs`，
   登录华为开发者账号后勾选自动生成调试签名；
6. 点 Run 安装到手机，或 `Build → Build Hap(s)/APP(s)` 产出 `.hap`。

## 分发给别人

调试签名只能装自己的设备。给别人安装需要：

- 在 **AppGallery Connect** 创建应用，申请发布证书与 Profile；
- 用发布证书签名 HAP，或上架应用市场。

这一步需要华为开发者账号，无法在本机离线完成。

## 想改成在线版

`Index.ets` 里把

```ts
Web({ src: $rawfile('index.html'), controller: this.controller })
```

改成

```ts
Web({ src: 'https://k0me1j1fan.github.io/muse-loom/', controller: this.controller })
```

在线版会随 Pages 自动更新，但需要联网；内置版离线可用、更新靠重新安装。

## 备注

- 本工程未在本机编译（没有 HarmonyOS SDK / DevEco Studio），
  代码按 HarmonyOS NEXT API 12 的 Stage 模型编写；
- 如果 DevEco 提示 `hvigor` 版本不匹配，按 IDE 提示一键升级工程即可；
- 图标为 512 PNG，正式上架前可替换为分层图标。
