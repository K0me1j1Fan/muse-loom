# Release tooling

两套产物，各管一段：

| 文件 | 用途 | 签名 |
|---|---|---|
| `update.json` | 自托管发布索引（PWA / Android / 自建检查器） | Ed25519（本仓库脚本） |
| `latest.json` | Tauri 桌面更新端点 | 产物 minisign（Tauri signer 生成） |

## 生成密钥

```bash
openssl genpkey -algorithm ed25519 -out release-private.pem
openssl pkey -in release-private.pem -pubout -out release-public.pem
```

私钥只放发布机；公钥内置到客户端（PWA 目前只展示更新提示，不做清单验签）。

## 生成清单

```bash
node make-manifest.mjs \
  --version 0.3.1 --channel dev \
  --notes "关系图支持双指缩放" \
  --base-url https://example.com/muse-loom/ \
  --artifact windows-x86_64=../artifacts/MuseLoom_0.3.1_x64-setup.exe \
  --artifact linux-x86_64=../artifacts/MuseLoom_0.3.1_amd64.AppImage \
  --key ../keys/release-private.pem \
  --out ../artifacts/update.json \
  --tauri-out ../artifacts/latest.json
```

`update.json` 结构：

```json
{
  "schemaVersion": 1,
  "version": "0.3.1",
  "channel": "dev",
  "notes": "…",
  "pubDate": "2026-…",
  "artifacts": {
    "windows-x86_64": { "url": "…", "sha256": "…", "size": 123456 }
  },
  "signature": "base64(ed25519(canonical(body)))"
}
```

签名对象是**去掉 `signature` 后的规范化 JSON**（键排序），改任何字段都会验签失败。

`latest.json` 的每个 platform 需要 Tauri 产物旁的 `.sig`（`tauri build` 生成）；
`--tauri-signature platform=path.sig` 可显式指定。

## 校验

```bash
npm test        # 清单签名/篡改、版本比较、桌面配置一致性
```

核心实现：`manifest.mjs`（`canonicalize` / `buildReleaseManifest` / `signManifest` / `verifyManifest` / `compareVersions`）。

## 发布流程

1. 改版本（`pwa/package.json`、`desktop/package.json`、`desktop/src-tauri/Cargo.toml`、`tauri.conf.json`、`pwa/index.html` 徽标、`sw.js` 的 `CACHE` 版本）；
2. 构建：PWA 是静态文件（无需构建），桌面 `npm run build`；
3. 签名并生成 `update.json` / `latest.json`；
4. 上传产物与清单到同一目录；
5. PWA 客户端：Service Worker 检测到 `sw.js` 变化 → 提示刷新（无需重装、数据不动）；
   桌面客户端：Tauri updater 拉 `latest.json` → 校验 minisign → 替换二进制，vault 不动。

## 注意

- `update.json` 的 Ed25519 与 Tauri 的 minisign 是两套签名，不要混用；
- 清单里的 URL 必须与上传路径一致，`sha256` 由脚本计算；
- 私钥不要进仓库；CI 用 secret 注入。
