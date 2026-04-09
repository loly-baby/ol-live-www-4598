# ClipOps AI｜片务台（完整可交付版）

这是一套已经补齐登录、团队成员、权限控制的可落地产品代码，包含：

- 邮箱/密码登录
- 会话管理（数据库 Session + HttpOnly Cookie）
- 工作区（Workspace）
- 成员邀请与接受邀请
- 角色权限（OWNER / ADMIN / MEMBER）
- Postgres + Prisma
- Redis + BullMQ
- MinIO / S3 对象存储
- OpenAI ASR
- OpenAI LLM
- 长 transcript 分块分析
- PostgreSQL 全文检索
- ffmpeg 多版本导出与字幕烧录

## 本地启动

```bash
# 启动 Postgres / Redis / MinIO
 docker compose up -d

# 安装依赖
 npm install
 cp .env.example .env

# 初始化数据库与检索索引
 npm run db:push
 npm run db:prepare

# 启动 Next.js + Worker
 npm run dev:all
```

访问：
- Web: http://127.0.0.1:3000
- MinIO Console: http://127.0.0.1:9001

## 首次使用流程

1. 打开 `/signup` 注册账号
2. 系统会自动创建你的第一个工作区
3. 进入工作区上传视频
4. Worker 自动完成 ingest → transcribe → analyze
5. 在项目页查看 AI 切片建议
6. 一键导出普通版和烧字幕版
7. 在团队成员页邀请其他成员

## 权限模型

### OWNER
- 可邀请 OWNER / ADMIN / MEMBER
- 可修改任何成员角色
- 可移除成员（不能移除自己）

### ADMIN
- 可邀请 MEMBER
- 可移除 MEMBER
- 可访问全部项目与资产

### MEMBER
- 可访问工作区
- 可上传项目
- 可查看项目、搜索、下载资产

## 主要路由

- `/login`
- `/signup`
- `/app`
- `/w/[slug]`
- `/w/[slug]/library`
- `/w/[slug]/search`
- `/w/[slug]/team`
- `/w/[slug]/projects/[id]`
- `/invites/[token]`

## 注意事项

- 登录采用邮箱/密码 + 服务端会话，没有接第三方 OAuth。
- 邀请功能默认生成邀请链接，便于先跑通产品；如需发邮件，可继续接入邮件服务。
- 全文检索依赖 `npm run db:prepare`。
- 字幕烧录、转码、裁剪依赖本机 `ffmpeg` 与 `ffprobe`。
