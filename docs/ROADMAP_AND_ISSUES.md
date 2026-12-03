# 待办、风险与已知问题

## P0 — 接手后先处理

1. **同步并发布 0.4.7**
   - 本地 0.4.7 已打包，尚未同步 GitHub；GitHub 最新是 0.4.3；
   - `pwa/version.json` 已指向尚不存在的 v0.4.7 Release，发布前不要部署 Pages。
2. **Android 签名断层**
   - 0.4.2 与 0.4.3 签名不同，不能覆盖升级；
   - 现有用户需导出 → 卸载 → 安装 → 导入；
   - 未来构建统一使用 `app/android/keystore/debug.keystore`，不要重建。
3. **实机回归**
   - 当前 Linux 仍是已安装的 0.4.3；0.4.7 已用隔离用户目录验证历史数据继承；
   - Windows 安装包只构建、未实机测试；
   - Android 只做结构/签名校验，无设备运行验证。

## P1 — 产品与体验

1. **大厅重做**
   - 0.4.2 的插画大厅已回退，0.4.3 不接入；
   - `app/pwa/src/lobby.js` 保留了两层楼、欧式/国风、书桌书本的 SVG；
   - 用户计划用专门的 skill 重新绘制；新方案不要直接恢复 0.4.2 的导航结构。
2. **书籍编辑器**
   - 目前是视觉分页：左页预览 + 右页整篇编辑，不是真正的分页编辑；
   - 如需“按页保存/排版/分页符”，需要重构 doc 数据结构。
3. **响应式与可访问性**
   - 移动端底部栏、书本单页已适配；
   - 旧 WebView 只补了 `replaceChildren` / `Array.flat`；
   - 键盘操作、读屏标签仍需系统检查。

## P2 — 后续能力

- 桌面自动更新（Electron 目前靠手动换包）；
- 导出/备份增强（自动备份、版本历史、冲突合并）；
- 多时间线管理（当前只有一条主线，可改名 + 纪元）。

## 已知问题 / 技术债

- `app/pwa/version.json` 0.4.3 链接指向未发布 Release；
- `tests/ui.test.mjs` 依赖本机 Playwright 绝对路径；
- `app/pwa/tests/shots/` 截图会随测试更新，文档引用可能滞后；
- `docs/legacy/` 中多处数字/功能已过时，以新文档为准；
- `app/android/README.md` 历史文字可能仍写旧版本/旧包名，以 `AndroidManifest.xml` 与本文档为准；
- 0.4.2 本地构建产物仍在原工作区 `dsh_plugin/dist-installers`，未进交接包；需要旧包用 GitHub Releases；
- Windows 安装包未签名；
- Android debug keystore 密码是公开默认值（`android`），仅适合内部/侧载，不适合上架商店。

## 建议的接手顺序

1. 读 `HANDOFF.md`、`GITHUB_AND_RELEASE.md`、`DATA_AND_UPGRADE.md`；
2. 在 Linux 跑 `npm test`、启动 0.4.3；
3. 备份 keystore 与 `~/.config/muse-loom`；
4. 决定 0.4.3 发布/修复策略；
5. 再做新功能或大厅重绘。
