# 架构说明

## 1. 总体

MuseLoom 的核心是一套**无框架、无运行时依赖**的 PWA。同一份单文件应用被三种壳复用：

```
pwa/src/*.js  +  index.html + styles.css
        │
        ├─ 浏览器 / PWA（Service Worker + localStorage）
        ├─ Electron（Linux / Windows，app.html 单文件）
        └─ Android WebView（assets/index.html 单文件）
```

PWA 源码按职责拆分，`scripts/build-single.mjs` 把 `core.js`、`graph.js`、`vault.js`、`lobby.js`、`app.js` 与样式内联成 `dist/MuseLoom.html`。

## 2. 模块

| 文件 | 职责 |
|---|---|
| `src/core.js` | 领域逻辑：时间解析/格式化、实体事件、文本实体识别、时间线世界状态、关系类型矩阵、回收站、文件夹、导入导出、迁移 |
| `src/graph.js` | Canvas 关系图：力导向布局、拖拽、缩放、平移、位置持久化、点击选中 |
| `src/vault.js` | File System Access API 文件夹导出/导入；不支持时回退 |
| `src/lobby.js` | 0.4.2 的欧式/国风插画大厅 SVG；0.4.3 未接入，保留待重做 |
| `src/app.js` | 所有页面、路由、事件、设置、引导、书本编辑器、账号/云 UI、更新检查 |
| `index.html` | 壳、WebView 兼容 shim、主题启动脚本 |
| `styles.css` | 主题 token、布局、移动端、书本、时间线、旧大厅样式 |
| `sw.js` | 离线缓存；`version.json` 使用 network-first |
| `scripts/build-single.mjs` | 生成 `dist/MuseLoom.html` 单文件 |

## 3. 页面与路由

0.4.3 的路由：

- `write`：写作首页/文档列表/书本编辑器（默认）
- `codex`：设定列表、实体详情
- `relations`：关系列表 / 关系图
- `timeline`：编年、纪元、实体时间线图、事件详情
- `settings`：主题、数据、更新、账号
- `trash`：回收站

底部四栏固定为 写作 / 设定 / 关系 / 编年；设置与回收站从顶栏进入。0.4.2 曾用大厅替代底栏，0.4.3 已回退。

## 4. 数据模型

`emptyData()` 的顶层：

```js
{
  schemaVersion: 1,
  project: { name },
  timelines: [{ id: 'tl_main', name, isMain, eras: [] }],
  folders: [],
  docs: [],
  entities: [],
  relations: [],
  relationKinds: {},
  events: [],
  snippets: []
}
```

关键记录：

- **entity**：`id, name, type, summary, profile, aliases, scope, tags, deletedAt, createdAt, updatedAt`
- **relation**：`id, from, to, kind, direction, strength, timelineId, evidence, deletedAt`
- **event**：`id, title, at, timelineId, participants, effects, placeId, deletedAt`
- **doc**：`id, title, body, folderId, deletedAt, updatedAt`
- **timeline.eras**：`[{ id, name, start }]`；事件按最近纪元归组
- **relationKinds**：按实体类型对存自定义关系，如 `"character:item": ["契约"]`

类型：`character / place / item / organization / concept`。

关系预设由 `RELATION_MATRIX` 按**类型对**定义，允许跨组复用但不允许两组完全相同；创建时校验，历史数据不删除。

## 5. 存储

- 主数据：`localStorage["muse-loom/pwa/v1"]`
- 主题：`muse-loom/pwa/theme`
- 引导：`muse-loom/onboarding/v1`
- 旧大厅风格：`muse-loom/lobby-style`（0.4.3 不读取）

写入由 `saveData()` 统一 JSON 序列化；导入通过 `migrate()` 补默认字段。

## 6. 书本编辑器

`renderEditor()` 中按约 720 字分页：

- 左页：当前页预览（`renderMarkdown`）
- 右页：标题 + 可编辑 textarea 或全文预览
- 页码只是预览分页；编辑仍针对整篇 `doc.body`
- 桌面双页，≤760px 单页并隐藏左页

## 7. 编年

- 时间线只有一条 `tl_main`，可重命名；
- 纪元 `eras` 可增删，事件按时间归入最近纪元；
- 实体时间线图由 `entityEvents()` + 事件参与者/效果生成；
- 世界状态由 `worldState()` 计算，支持主线/分支。

## 8. 桌面与移动壳

- **Electron**：`app/main.js` 创建 BrowserWindow，加载 `app.html`；Linux 数据在 `~/.config/muse-loom`，Windows 在 `%APPDATA%\muse-loom`；打包脚本生成 deb/AppImage/NSIS。
- **Android**：`MainActivity` 加载 `assets/index.html`，返回键处理；无 Gradle，`aapt2 + javac + d8 + zipalign + apksigner`；包名 `app.museloom.android`，activity `app.museloom.MainActivity`。
