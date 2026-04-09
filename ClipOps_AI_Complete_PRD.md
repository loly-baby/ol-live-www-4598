# ClipOps AI｜片务台 完整版 PRD

## 产品定位

ClipOps AI｜片务台 是一款面向个人创作者、小型团队、工作室与 MCN 的视频素材工作台。

它把以下动作做成一个闭环：

**导入素材 → AI 理解 → 自动切片 → 多版本包装 → 资产归档 → 发布准备 → 团队协作**

## 本版交付目标

本版不是演示骨架，而是：

- 可注册登录
- 可创建工作区
- 可邀请成员
- 可做角色权限控制
- 可上传视频并跑通处理链
- 可搜索、查看、导出和下载资产

## 功能范围

### 认证与会话
- 邮箱/密码注册
- 邮箱/密码登录
- 服务端会话持久化
- 登出

### 工作区与团队
- 创建工作区
- 查看我的工作区列表
- 邀请成员加入工作区
- 接受邀请
- 查看成员列表
- 修改成员角色
- 移除成员

### 项目与素材处理
- 上传视频
- 自动 ingest
- 自动抽音频
- 自动生成缩略图
- 自动转写
- 自动保存 transcript JSON / SRT
- 自动做 chunk analysis
- 自动生成全局摘要
- 自动生成 clip suggestions
- 自动生成多平台包装建议

### 导出与资产库
- 普通版导出
- 原比例 / 竖版 / 方版
- 字幕烧录版导出
- clip SRT 导出
- 资产库存档与下载

### 搜索
- 基于 PostgreSQL 全文检索 transcript chunk
- 搜索项目标题与摘要

## 角色权限

### OWNER
- 全部工作区管理权限
- 可邀请任意角色
- 可修改任意成员角色
- 可移除成员（除自己）

### ADMIN
- 可邀请 MEMBER
- 可移除 MEMBER
- 可访问全部项目与资产
- 不能管理 OWNER / ADMIN

### MEMBER
- 可访问工作区
- 可上传项目
- 可查看和下载授权范围内资产
- 不能管理成员

## 核心技术架构

### 前端
- Next.js App Router
- React Client Components + Server Components
- 服务端会话鉴权

### 后端
- Next.js Route Handlers
- Prisma ORM
- BullMQ Worker

### 数据与基础设施
- PostgreSQL
- Redis
- MinIO / S3

### AI 与媒体处理
- OpenAI ASR
- OpenAI LLM
- ffmpeg / ffprobe

## 处理链说明

### Step 1: INGEST
- 保存视频到对象存储
- 用 ffprobe 读取元信息
- 生成缩略图

### Step 2: TRANSCRIBE
- 抽取单声道 16k 音频
- OpenAI 转写
- 按 segment 保存 transcript
- 生成 full transcript.srt

### Step 3: ANALYZE
- transcript 按 chunk 切块
- 每块做主题与候选片段分析
- 再综合成全局摘要与最终 clip suggestions
- 生成平台包装建议

### Step 4: EXPORT
- 选中某个 clip suggestion
- 导出原比例 / 竖版 / 方版
- 生成三种字幕烧录版
- 保存 clip.srt
