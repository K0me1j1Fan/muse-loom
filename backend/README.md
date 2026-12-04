# MuseLoom Sync API

Node.js 22+ 的私人同步后端。运行时只使用标准库和内置 SQLite，不需要 `npm install`。

## 本地运行

```bash
cd backend
npm test
DB_PATH=./data/museloom.db node src/server.js
```

默认监听 `127.0.0.1:4174`。注册必须带邀请码：

```bash
DB_PATH=./data/museloom.db node scripts/invite.mjs --uses 5 --days 7
```

邀请码只在生成时显示，数据库保存哈希。不要把输出发到公开位置。

## 服务器部署

服务器目录为 `~/MuseLoom/backend`。先同步代码，再安装用户级服务：

```bash
mkdir -p ~/.config/systemd/user ~/MuseLoom/backend/data
cp backend/deploy/museloom-api.service ~/.config/systemd/user/
cp backend/deploy/museloom-backup.service ~/.config/systemd/user/
cp backend/deploy/museloom-backup.timer ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now museloom-api.service
systemctl --user enable --now museloom-backup.timer
```

`loginctl enable-linger k0me1j1fan` 已开启，用户退出后服务仍会运行。数据目录应为 `0700`，数据库和备份应为 `0600`。检查状态：

```bash
systemctl --user status museloom-api.service
systemctl --user list-timers museloom-backup.timer
curl http://127.0.0.1:4174/api/health
```

## Cloudflare Tunnel

没有域名和 Cloudflare Tunnel 令牌时不启用公网入口。准备好后：

1. 在 Cloudflare 添加域名，并创建名为 `museloom` 的 Tunnel；
2. 公共主机名设为 `api.<你的域名>`，服务地址设为 `http://127.0.0.1:4174`；
3. 把令牌只写入服务器：

```bash
mkdir -p ~/.config/cloudflared
chmod 700 ~/.config/cloudflared
printf 'TUNNEL_TOKEN=%s\n' '<token>' > ~/.config/cloudflared/museloom.env
chmod 600 ~/.config/cloudflared/museloom.env
```

4. 安装 `cloudflared` 到 `~/MuseLoom/bin/cloudflared`，安装服务：

```bash
cp backend/deploy/museloom-cloudflared.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now museloom-cloudflared.service
```

不要开放路由器端口，不要把 Tunnel 令牌写进 Git。Cloudflare 只提供公网入口，数据仍存储在这台服务器。

## 接口

- `GET /api/health`
- `POST /api/auth/register`：`{ email, password, inviteCode }`
- `POST /api/auth/login`：`{ email, password }`
- `POST /api/auth/logout`
- `GET /api/me`
- `DELETE /api/me`：`{ password }`，删除账号及该用户的全部数据
- `GET /api/workspace`
- `PUT /api/workspace`：`{ baseRevision, snapshot }`
- `GET /api/settings`
- `PUT /api/settings`：`{ settings }`

认证使用 `Authorization: Bearer <token>`。世界快照保存为完整 JSON，`baseRevision` 不匹配时返回 `409` 和当前 `revision`，不会静默覆盖。

v0.4.7 客户端现有的 `/api/works`、`/api/files` 和手工服务器地址属于旧入口，需要在 `MuseLoom-frontend` 工作树接入新接口和同步流程。

## 备份

每日 03:30 执行一次 SQLite 在线备份，保留 14 天：

```bash
systemctl --user start museloom-backup.service
ls -lh data/backups
```

备份和数据库目录已被 `.gitignore` 排除。正式公开前应把备份复制到另一台设备，避免服务器磁盘故障同时丢失主库和备份。
