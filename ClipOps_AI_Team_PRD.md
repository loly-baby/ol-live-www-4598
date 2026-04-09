# ClipOps AI｜片务台 团队版 PRD（升级版）

## 产品定位
把“导入素材 → AI 理解 → 自动切片 → 多版本包装 → 资产归档 → 发布准备”做成一个真正可协作、可搜索、可扩展的团队工作台。

## 这次升级补了什么

### 1. 字幕烧录
- 对每个 clip 一次性导出：original / vertical / square
- 同时生成三种烧字幕版
- 同时生成 clip 级 SRT
- 支持后续平台分发或再次编辑

### 2. 长 transcript 分块分析
- Transcript 先按字符数和时间范围切为 chunks
- 每块独立做 summary / themes / candidate moments
- 再综合生成全局 summary、clip 建议和 packaging
- 比把整份 transcript 一次性塞给模型更稳，也更适合长视频

### 3. 全文检索
- 对 `TranscriptChunk.content` 建 PostgreSQL GIN 全文索引
- 支持按自然语言或关键词快速找视频里的段落
- 支持按项目标题、摘要一起搜

### 4. 团队版基础设施
- PostgreSQL：项目、资产、转写、chunk、clip、packaging、job 全量持久化
- Redis + BullMQ：独立 worker 队列
- MinIO / S3：对象存储
- Next.js：工作台与 API
- Worker：媒体处理、ASR、LLM、导出

## 目标用户
1. 播客/访谈/课程团队
2. 小型 MCN / 内容工厂
3. 电商与直播内容团队
4. 拥有大量长视频素材、需要高频切片与归档的团队

## MVP 团队版闭环
1. 上传素材到对象存储
2. Worker ingest + ffprobe + thumbnail
3. 音频提取 + ASR 转写 + transcript JSON/SRT
4. Transcript chunking + chunk analysis + final synthesis
5. 生成 AI clip 建议 + 多平台包装
6. 点击导出 → 输出普通版与烧字幕版
7. 资产库统一管理并支持全文检索

## 数据模型关键点
- Workspace / User / WorkspaceMember
- Project
- Asset
- TranscriptSegment
- TranscriptChunk
- ClipSuggestion
- PackagingVariant
- Job

## 下一步最值得补
- 登录、成员邀请、权限控制
- Stripe / 团队套餐
- 更强的语义检索（向量库）
- 自动封面图抽取与标题 A/B 推荐
- 审批流与发布排期
