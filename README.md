# Intel Radar（独立情报中枢）

一个可以离线浏览的个人情报终端。七个板块监测 94 个来源，涵盖政策、贸易、商业、投资、科技、论文和小生意交易。服务端以 JSON 文件保存快照，关键词、界面偏好、收藏和笔记保存在当前浏览器。

## 本机启动

使用 Node.js 22.13 或更高版本，在项目根目录运行以下命令。

```sh
npm ci
npm run dev
```

打开 [localhost:3000](http://localhost:3000)。仓库自带有原文链接的选读快照。首次采集使用命令 `npm run fetch`，也可以在本机页面点「刷新情报」。Windows PowerShell 若提示禁止运行 npm.ps1，可用 `npm.cmd` 和 `npx.cmd`。

```sh
npm run fetch
npm test
npx tsc --noEmit
npm run lint
npm run build
npm start
```

## 阅读与记录

- 按 `/` 或 `Ctrl/Cmd+K` 搜索。可叠加来源筛选、仅看重点和关键词，点标题进入原文。
- 「前沿科技」可切换生物制造、硬科技和 AI。「屏蔽 AI」同时适用于全部情报和科技视图。
- 「全球大报速览」汇集主流财经媒体。「合成生物与原料」根据来源标签和文章关键词匹配。
- 在「关键词雷达」增删关注词，「命中雷达」随即更新。点书签即可写商业洞察，在「我的收藏」导出 Markdown。清理浏览器数据会移除本机笔记。
- 「来源健康」显示本次抓取状态、条数、耗时、端点及失败原因。日期菜单可打开之前的快照。时间和归档日期均按北京时间显示。

## 可选的 AI 提炼

复制 `.env.example` 为 `.env.local`，选择下面任一组变量。重启本机服务并刷新情报，或重新执行采集命令。密钥只由服务端采集程序读取。

| 提供方 | 在 .env.local 中设置 |
| --- | --- |
| DeepSeek | `LLM_PROVIDER=deepseek` 和 `LLM_API_KEY` |
| Gemini | `GEMINI_API_KEY`，或 `LLM_PROVIDER=gemini` 和 `LLM_API_KEY` |
| OpenAI | `LLM_PROVIDER=openai` 和 `LLM_API_KEY` |
| 其他兼容服务 | `LLM_PROVIDER=custom`、`LLM_BASE_URL`、`LLM_MODEL` 和 `LLM_API_KEY` |

`LLM_MODEL` 可覆盖预设模型。自定义 `LLM_BASE_URL` 填服务商的 OpenAI 兼容基础路径（通常以 `/v1` 结尾），程序会追加 `/chat/completions`。Gemini 预设使用 Google 的 `v1beta/openai` 端点。模型必须对所用账户开放并支持文本聊天。[DeepSeek API](https://api-docs.deepseek.com/) · [Gemini 兼容接口](https://ai.google.dev/gemini-api/docs/openai)

启用 AI 后，采集器将标题和来源公开摘录分批发给所选服务商，生成中文摘要、商业观察、重要度和标签。论文观察中会注明产业影响与商业化时间的不确定性。缺少密钥或某一批响应无效时，保留原文标题和摘录。无密钥模式按来源和板块统计生成简报，重点标记采用标题规则。

## RSSHub 和本地代理

RSSHub 默认使用公共实例。受限流、登录要求或站点改版影响的来源会出现在健康面板中。需要提高稳定性时，可用 Docker 启动随附的内存缓存实例。

```sh
docker compose -f docker-compose.rsshub.yml up -d
```

在 `.env.local` 中设置 `RSSHUB_BASE_URL=http://127.0.0.1:1200`。本机回环地址只供本机采集使用。GitHub Actions 需要能从运行器访问的 RSSHub 地址。[RSSHub 部署文档](https://docs.rsshub.app/deploy/)

部分 RSSHub 实例会限制通用 HTML 转换路由。采集器会继续尝试出版方端点，例如从港交所新上市表格读取公司与披露文件，向巨潮的公告接口提交新股分类查询。各来源的可达性取决于运行器网络与出版方的访问规则。

如需出站代理，可配置 `HTTPS_PROXY=http://127.0.0.1:7890`，也可设置 `HTTP_PROXY` 和以逗号分隔的 `NO_PROXY`。采集器使用 undici 的 ProxyAgent，并直接连接本机 RSSHub。含订阅标识的文章仍受原站订阅规则约束。

## GitHub Actions + Vercel

个人项目可使用 GitHub Actions 和 Vercel Hobby。初次配置约五分钟，安装和首次部署耗时取决于网络及平台配额。

1. 将本项目连同 `package-lock.json`、`data/` 和工作流推到自己的 GitHub 仓库默认分支。
2. 在仓库的 **Settings → Actions → General** 允许工作流写入仓库。若使用受保护分支，需让该工作流能更新数据文件。
3. 可在 **Settings → Secrets and variables → Actions** 添加 `LLM_API_KEY`、`LLM_PROVIDER`、`LLM_MODEL`、`LLM_BASE_URL`、`GEMINI_API_KEY` 或 `RSSHUB_BASE_URL`。纯摘录模式可直接跳过此步。
4. 打开 **Actions → Daily Intel Fetch → Run workflow**。运行完成后，检查新提交中的 `data/latest.json` 和 `data/index.json`。工作流按北京时间 **07:30 和 19:30** 排队，平台繁忙时可能延后。GitHub 可暂停长期无活动公开仓库的计划任务。[GitHub 计划任务](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)
5. 在 Vercel 的 **Add New → Project** 导入仓库，选择 Next.js、Node.js 22.x 和生产分支，点击 **Deploy**。Vercel 读取随部署打包的快照。网页的「刷新情报」会提示前往 Actions。Git 集成可随分支更新重新部署。若机器人提交未触发部署，可在 Vercel 为生产分支创建 Deploy Hook，并把 URL 存为 Actions Secret `VERCEL_DEPLOY_HOOK`。工作流在数据提交成功后会调用它。[Vercel Git 部署](https://vercel.com/docs/git) · [Deploy Hooks](https://vercel.com/docs/deploy-hooks)

## 快照与来源维护

| 路径 | 用途 |
| --- | --- |
| `config/sources.ts` | 来源、板块、RSSHub 路由、备用端点、科技分组和专题标签 |
| `scripts/fetch-intel.ts` | 命令行采集入口，同时供本机刷新 API 调用 |
| `data/latest.json` | 最新采集结果、来源健康、模型状态和七板块重大事件速览 |
| `data/executive-brief.json` | 为升级前的快照补充七栏中文速览。仅在北京时间归档日与所引条目的内容摘要均匹配时使用，原文链接按 ID 从快照读取 |
| `data/archive/YYYY-MM-DD.json` | 当日最后一次快照，同日再次同步会更新该文件 |
| `data/index.json` | 可读取归档的日期列表 |
| `GET /api/intel?date=latest` | 返回 `{ snapshot, dates }`，亦接受 `YYYY-MM-DD` |
| `POST /api/refresh` | 本机回环地址触发同步，返回相同结构 |

采集并发上限为 10，每个来源共享 12 秒超时预算。每源最多保留 8 条，按规范 URL 与标准化标题去重，再按来源轮流选择，每板块最多 50 条。网络受限时，真实数量以健康面板为准。部分来源失败时尽量保留上轮条目。全部来源失败时保留已有快照的阅读内容，同时记录本轮错误。首次完全失败时继续展示选读。
