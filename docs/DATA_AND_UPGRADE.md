# 数据、升级与迁移

## 1. 数据位置

| 平台 | 位置 |
|---|---|
| PWA / 浏览器 | `localStorage["muse-loom/pwa/v1"]` |
| Linux Electron | `~/.config/MuseLoom` |
| Windows Electron | `%APPDATA%\MuseLoom` |
| Android | 应用 WebView 的 localStorage（同一包名、同一签名才保留） |
| 应用内导出 | 设置 →「导出 JSON」保存项目文件；「从文件恢复」导入 |

实体类型显示名称已由“人物”改为“角色”，底层数据仍使用 `type: "character"`，不需要迁移，也不会改变历史记录。

PWA 其它键：

- 主题：`muse-loom/pwa/theme`（`system / light / dark`）
- 引导：`muse-loom/onboarding/v1`（`1` 表示已看）
- 云服务器：`muse-loom/community-server`
- 旧大厅风格：`muse-loom/lobby-style`（0.4.3 不读取）

## 2. 数据结构

见 `docs/ARCHITECTURE.md` 与 `docs/legacy/数据模型.schema.json`。顶层 `schemaVersion` 当前为 1；加载时 `migrate()` 会：

- 补 `folders/docs/entities/relations/events/snippets` 数组；
- 补 `relationKinds = {}`；
- 补每条 timeline 的 `eras = []`。

新增字段应保持**向后兼容**：旧数据缺字段时补默认值，不要删除旧字段。

## 3. 各平台升级是否保留数据

### PWA

同域名刷新，Service Worker 更新缓存；localStorage 不动。

### Linux / Windows Electron

- Linux：`~/.config/MuseLoom` 独立于安装目录；
- Windows：`%APPDATA%\MuseLoom`；
- 覆盖安装 / 替换程序不会清数据；
- 不要删除配置目录。

#### Windows 0.3.7 升级到 0.4.9

0.3.7 与 0.4.9 的桌面应用都使用 `productName: MuseLoom`，数据目录均为 `%APPDATA%\MuseLoom`。升级方法：

1. 关闭 0.3.7；
2. 建议先在 0.3.7 中导出 JSON，并备份 `%APPDATA%\MuseLoom`；
3. 直接运行 `MuseLoom-Setup-0.4.9.exe`，安装到原目录，不要先卸载；
4. 启动 0.4.9，检查文档、设定、关系和编年；
5. 若升级失败，保留旧数据目录并回退安装 0.3.7。

不要删除 `%APPDATA%\MuseLoom`。卸载程序只清理安装目录，不清理该数据目录。

### Android（重要）

Android 更新能否保留数据取决于 **包名 + 签名**：

- 包名：`app.museloom.android`
- 0.4.2 证书 SHA-256：`921cf5bbd1115b65c6c623979774388747c1e065a0c4f6c6677ab86afd955f0c`
- 0.4.3 证书 SHA-256：`dc522b69ac9c9ff3c6d36b11ca576a6a2f199405e6d7dcfe2b0c1b1f96fd3981`
- 0.4.4–0.4.9 证书 SHA-256：同上

0.4.9 起，桌面版点击“下载并安装更新”会先校验更新清单中的 SHA-256，再调用系统安装。Linux deb 会通过 pkexec 弹出管理员授权；Windows 会静默运行覆盖安装器；AppImage 会在原文件目录替换并重启。Android 会下载并校验 APK，然后打开系统安装确认。

旧构建每次 `rm -rf build` 时把 `debug.keystore` 一起删掉，导致 0.4.2 → 0.4.3 签名不同，**不能覆盖安装**。卸载会清 localStorage。

0.4.3 已把密钥固定到：

```
app/android/keystore/debug.keystore
```

未来构建复用该密钥，0.4.3 → 后续版本可正常覆盖升级。该文件必须备份，且不要公开。

Android 0.4.5 起，「导出 JSON」会打开系统文件保存器，「从文件恢复」会打开系统文件选择器，避免 Blob 下载在 WebView 中失效。系统还会按 `backup_rules.xml` / `data_extraction_rules.xml` 备份 WebView 数据，但自动备份不能代替手动导出。

#### 签名不同版本的无损升级路径

1. 在旧版中「导出」项目 JSON；
2. 卸载旧版；
3. 安装新版；
4. 「导入」JSON。

没有旧私钥，无法生成与 0.4.2 或更早 0.3.x 同签名的新版。不要尝试伪造。

## 4. 版本升级检查清单

- [ ] 先备份 `~/.config/muse-loom` 与 Android keystore；
- [ ] 准备旧版数据（文档/实体/关系/事件各一条）；
- [ ] 安装新版（同包名/同签名）；
- [ ] 核对数据仍在；
- [ ] 检查 `version.json` 的更新提示；
- [ ] 回滚方案：保留旧安装包与数据备份。

## 5. 已知兼容边界

- 0.4.3 不读取 `lobby-style`；
- 0.4.3 移除了大厅入口，但 `lobby.js` 仍随单文件打包（未调用）；
- 0.4.2 的插画大厅数据没有新增字段，回退不会破坏数据；
- 书页只做视觉分页，正文始终是全篇；
- Android 旧 WebView 兼容 shim 只补 `replaceChildren` 与 `Array.flat`，新 API 需谨慎使用。
