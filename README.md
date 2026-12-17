# TempMail (v6)

一个高并发、安全隔离的自托管临时邮件平台，基于 **PostgreSQL 16 + PgBouncer + Redis 8 + Go API + Postfix (Go LMTP + STARTTLS) + React 19 / TypeScript / Tailwind v4 玻璃拟态三栏工作台** 构建。

本项目深度融合了上游 V2.0 的高吞吐与实时体验（Go LMTP 常驻收信、SSE 实时推送、一键续期、GitHub / Linux DO OAuth、GHCR 自动构建），同时完整保留并加固了 **Catch-all 认领/管理员专属模式、永久邮箱配额、管理员保留前缀、通配子域词库、账户角色切换与全局公告** 等核心能力。

---

## 界面预览

### 三栏邮件工作台（浅色模式）
![三栏邮件工作台-浅色模式](docs/screenshots/workspace-light.png)

### 三栏邮件工作台（深色模式）
![三栏邮件工作台-深色模式](docs/screenshots/workspace-dark.png)

### 登录与 OAuth 快捷入口
![登录页](docs/screenshots/login-dark.png)

---

## 核心特性

| 模块 | 说明 |
|---|---|
| **极简毛玻璃三栏工作台** | 固定毛玻璃顶栏/底栏 + 右上角主题外观下拉菜单 + 三栏邮件工作台（邮箱列表 / 收件箱 / 安全阅读器）；内置 5 套中性配色预设（纯黑 / 石墨深灰 / 经典蓝黑 / 暖黑 / 冷黑）、日间/夜间/系统三态切换、**自定义背景壁纸（亮度/模糊实时可调）与卡片自动毛玻璃透视**，支持后台配置全站默认外观与高清矢量徽标 |
| **SSE 实时收件推送** | 基于 Redis Pub/Sub + 30 秒一次性 Ticket 鉴权的 `/api/live` 实时事件流，新邮件毫秒级推送并弹出验证码提醒；断线自动指数退避重连并回退轮询 |
| **一键续期与到期提醒** | 临时邮箱可视化 TTL 进度条，临近 5 分钟自动展示到期提醒条，支持一键续期（受后台 `mailbox_renew_minutes` 与 `mailbox_max_ttl_minutes` 最长存活上限保护） |
| **自动验证码提取** | 服务端入库自动启发式提取 4~8 位中英文验证码，收件列表与详情页置顶高亮，一键复制 |
| **零信任 HTML 邮件沙箱** | `DOMPurify` 清洗危险标签/脚本/表单 + 无 `allow-same-origin` 的 `iframe srcdoc` 隔离 + 严格 CSP，默认拦截远程追踪图片（支持手动展开）与原始 `.eml` 下载 |
| **Go LMTP 常驻收信引擎** | Postfix 通过 Unix LMTP 直连常驻 Go 守护进程（`mail-receiver-lmtpd`），消除每封信 fork 进程开销；完整解码 RFC 2047、Base64/QP、UTF-8 / GBK / GB18030 / HZ-GB-2312 / Big5 / ISO-8859-1 / Windows-1252，自动截断超长 Header 杜绝毒丸重试；支持机会性 STARTTLS |
| **多域名、分级权限与通配词库** | 支持根域、精确子域与 `*.example.com` 通配规则；支持**域名分级可见性（全员开放 / 仅管理员可用）**与后台批量切换，普通用户自动过滤受限域名；支持「完全随机 / 词库随机 / 自定义」子域分配与后台词库编辑；MX 探测支持 5s 超时与有界并发 Worker Pool，停用域名受保护防绕过复活 |
| **Catch-all & 永久邮箱配额** | 支持 `claimable`（弱所有权认领历史邮件）与 `admin_only`（管理员专属 Catch-all 中心）；PostgreSQL 事务行锁（`FOR UPDATE`）原子校验每账户活跃邮箱上限与永久邮箱额度 |
| **多元认证与安全防护** | 支持 API Key（`Authorization: Bearer`）、可选联系邮箱注册、**GitHub OAuth** 与 **Linux DO Connect OAuth**（60s 一次性兑换码，URL 不留存永久密钥）；`/internal/*` 强制 `X-Internal-Token` 鉴权且默认仅内网可达；Redis Lua 原子限流（账号级 + 公开接口 IP 防刷）+ Cloudflare 真实 IP 支持 |
| **开箱即用 GHCR 镜像** | 内置 `.github/workflows/docker-build.yml`，推送代码或 Tag 自动构建 `tempmail-api`、`tempmail-frontend`、`tempmail-postfix` 三个镜像 |

---

## 架构概览

```text
外部 MTA ──► Postfix (:25 + STARTTLS) ──(Unix LMTP)──► mail-receiver-lmtpd ──(HTTP + X-Internal-Token)──┐
                                                                                                         ▼
浏览器 / API 客户端 ──► Nginx (:80, CSP + SSE) ──(/api, /public, /api/live)──► Go API (:8080, 仅内网) ──► PgBouncer (:6432) ──► PostgreSQL 16
                                                                                        │
                                                                                        └──► Redis 8 (Lua 限速 / Auth 缓存 / SSE Pub/Sub / OAuth State)
```

---

## 快速启动

### 1. 准备环境变量

```bash
cp .env.example .env
```

编辑 `.env`，填写强密码、内部共享密钥与邮件主机配置（推荐使用 `openssl rand -hex 32` 生成随机密钥）：

```dotenv
POSTGRES_PASSWORD=<强密码>
REDIS_PASSWORD=<强密码>
INTERNAL_API_SECRET=<强随机密钥>
SMTP_SERVER_IP=<服务器公网IP>
SMTP_HOSTNAME=mail.yourdomain.com
```

> 若前端经由 Cloudflare 代理，请设置 `TRUSTED_PLATFORM=cloudflare` 以准确识别访客真实 IP；如需启用 GitHub / Linux DO OAuth，填写对应 `CLIENT_ID` / `CLIENT_SECRET` 并在后台「系统设置 → 安全与开关」中开启即可。

### 2. 启动全栈服务

```bash
docker compose up -d --build
```

默认仅对外暴露最小端口集：
- `WEB_PORT`（默认 `80`）：Nginx 托管编译后的静态前端并反向代理 `/api`、`/public`、`/api/live`、`/health`
- `SMTP_PORT`（默认 `25`）：Postfix SMTP 收信

### 3. 获取初始管理员 API Key

为避免密钥进入容器日志，首次启动后管理员 API Key 会以 `0600` 权限写入宿主机 `data/admin.key`：

```bash
cat data/admin.key
```

---

## 数据库升级（v5 → v6）

- **全新部署**：自动执行 `sql/init.sql`。
- **已有 v5 旧库升级**：API 启动时会自动执行幂等 `EnsureSchema` 补齐新增列与默认设置；建议同时执行一次 `sql/migrate_v6.sql` 以创建 `pg_trgm` 搜索索引并移除冗余索引：

```bash
docker exec -i $(docker compose ps -q postgres) \
  psql -U tempmail -d tempmail < sql/migrate_v6.sql
```

---

## 常用 API 示例

所有受保护接口统一使用 `Authorization: Bearer <token>` 请求头：

```bash
BASE="http://<你的域名或IP>"
KEY="tm_xxxxxxxxxxxx"

# 获取公开配置（含默认域名、外观默认值、续期参数与 OAuth 开关）
curl "$BASE/public/settings"

# 获取当前账号可用域名列表（自动按账号权限过滤管理员专属域名）
curl "$BASE/api/domains" \
  -H "Authorization: Bearer $KEY"

# 一键创建临时邮箱（自动应用默认域名或随机域名）
curl -X POST "$BASE/api/mailboxes" \
  -H "Authorization: Bearer $KEY" \
  -H "Content-Type: application/json" \
  -d '{}'

# 在通配域名 *.example.com 下按词库分配真实子域
curl -X POST "$BASE/api/mailboxes" \
  -H "Authorization: Bearer $KEY" \
  -H "Content-Type: application/json" \
  -d '{"address":"verify","domain":"*.example.com","auto_subdomain":true,"subdomain_mode":"wordlist"}'

# 一键续期临时邮箱
curl -X POST "$BASE/api/mailboxes/<MAILBOX_ID>/renew" \
  -H "Authorization: Bearer $KEY"

# 读取邮件列表（自动包含提取好的 verification_code）
curl "$BASE/api/mailboxes/<MAILBOX_ID>/emails" \
  -H "Authorization: Bearer $KEY"
```

---

## 项目结构

```text
tempmail/
├── .github/workflows/docker-build.yml   # 自动构建推送 GHCR 三镜像
├── api/
│   ├── cmd/api/main.go                  # 入口、EnsureSchema、依赖组装与优雅停机
│   ├── internal/
│   │   ├── config/                      # 环境变量强校验配置（含 OAuth / Cloudflare）
│   │   ├── model/                       # 领域模型与 DTO
│   │   ├── realtime/                    # Redis Pub/Sub SSE 实时广播 Hub
│   │   ├── service/                     # 邮件投递核心逻辑与实时事件发布
│   │   ├── store/                       # PostgreSQL 存储、事务配额锁、验证码提取、Schema 自检
│   │   ├── worker/                      # 过期清理、超时 pending 清理、有界并发 MX 验证
│   │   └── transport/http/              # 路由、中间件（Auth/InternalToken/Lua RateLimit）、Handler
│   └── Dockerfile                       # 依赖缓存分层 + 非 root 运行
├── frontend/                            # React 19 + TypeScript + Vite + Tailwind CSS v4 (极简毛玻璃三栏 UI)
│   ├── Dockerfile                       # 多阶段构建 -> Nginx 静态托管
│   ├── public/theme-init.js             # 首屏无闪烁主题/壁纸初始化脚本（兼容严格 CSP）
│   └── src/
│       ├── components/                  # AppShell / AppearanceMenu / BrandLogo / EmailViewer / Modals
│       ├── context/                     # AuthContext(含 OAuth 兑换) / ToastContext(毛玻璃提示气泡)
│       ├── hooks/                       # useLiveEvents (SSE 实时流 + 自动回退)
│       ├── lib/                         # API 客户端 / appearance 主题壁纸引擎 / DOMPurify 沙箱
│       └── pages/                       # Auth / Workspace / Domains / ApiDocs / Admin(5页)
├── nginx/default.conf                   # 静态托管、SSE 无缓冲代理与严格 CSP 安全头
├── pgbouncer/entrypoint.sh              # 动态渲染 pgbouncer.ini 与 userlist.txt
├── postfix/
│   ├── mail-receiver-lmtpd.go           # 常驻 Go LMTP 守护进程（多字符集 MIME 解码）
│   ├── entrypoint.sh                    # 原子域名同步（jq + cmp）+ 机会性 STARTTLS 自签证书
│   ├── main.cf & master.cf              # Postfix LMTP 高并发配置
│   └── Dockerfile                       # 多阶段编译 Go LMTP + Postfix 运行镜像
└── sql/                                 # init.sql 与 v2~v6 迁移脚本
```

---

## 本地开发与测试

```bash
# 1. Go API 单元测试
cd api && go test -v ./...

# 2. Go LMTP 收信解析测试
cd postfix && go test -v ./...

# 3. 前端开发与构建
cd frontend && npm install && npm run dev
cd frontend && npm run build
```

---

## 许可证

MIT
