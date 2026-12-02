# 工具

## upload.mjs

通过 GitHub Git Data API 上传一个已提交的 git 工作树，适合 HTTPS push 失败时使用。

```bash
node tools/upload.mjs <owner> <repo> <dir>
```

- 依赖本机 `gh auth token`；
- `<dir>` 必须是已 `git commit` 的工作树；
- 不存储 token；不要把 token 写进脚本或文档。
