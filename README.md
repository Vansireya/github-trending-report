# GitHub Trending 日报生成器

自动抓取 GitHub Trending 热门项目，生成便于快速决策的中文技术雷达。仓库仅保留最近 30 个自然日的数据和报告，避免历史文件无限增长。

桌面首页一屏展示 8 个项目，默认使用复古学院配色。点击右上角布料色卡随机切换到另一套配色（复古学院、抹茶草莓、海盐奶盖、藤花暮色、莓果茶会、杏仁烘焙、青瓷庭院、靛蓝牛仔）。普通主题下每次有 8% 的概率抽到午夜书房，再点击会回到普通主题。浏览器会记住选择，旧版焦糖可可会切换为藤花暮色。切换主题会随机换三张拍立得，避开上一组，刷新保留当前组合。午夜书房的中间一张固定为烟花夜景。点击照片才加载大图。拖动便签到布袋或点击爱心即可收藏。点击摘要打开详情，用左右方向键切换项目，Esc 关闭。详情与收藏均可分页，在收藏便签上左右拖动、滑动触控板或滚动鼠标滚轮即可翻页。AI 首先生成结构化 JSON，程序校验后再输出 Markdown/HTML；仓库名、链接、Star 等事实字段始终以抓取数据为准。

历史日报通过“翻到另一天”随机打开。

正文使用[霞鹜文楷](https://github.com/lxgw/LxgwWenKai)网页子集，未收录的字符回退到系统字体。英文标题使用 [Fraunces](https://github.com/undercasetype/Fraunces)。两者的 OFL 许可随字体保存在 src/templates/assets。

## 快速开始

```bash
# 一键生成今日日报
npm start

# 指定日期完整重跑
npm run report -- --date 2026-12-06

# 使用已有抓取数据重新生成，跳过 GitHub 请求
npm run report -- --date 2026-12-06 --from-data

# 从上次失败处继续，成功且产物有效的阶段会跳过
npm run report -- --date 2026-12-06 --resume

# 明确从某个阶段开始
npm run report -- --date 2026-12-06 --from render
```

## 详细步骤（可选）

```bash
# 步骤1: 爬取今日 Trending 数据
npm run scrape

# 步骤2: AI 生成 Markdown 日报
npm run summarize

# 步骤3: 生成 HTML 页面
npm run html

# 只重建指定日期的页面
npm run html -- --date 2026-12-06

# 检查当天所有发布产物是否完整
npm run verify -- --date 2026-12-06

# 清理 30 天以前的历史文件
npm run cleanup

# 使用当前模板重建保留期内的历史页面（不会调用 AI）
npm run rebuild-history
```

## 项目结构

```
github_report/
├── src/
│   ├── history/
│   │   ├── navigation.js  # 历史日期与导航生成
│   │   └── ranking.js     # 排行、发现与出现记录的纯计算
│   ├── github/
│   │   └── githubClient.js # GitHub 请求、超时与重试
│   ├── discovery/
│   │   └── candidatePool.js # 多来源候选模型与去重合并
│   ├── infrastructure/
│   │   ├── fileStore.js   # 原子文件读写
│   │   └── retry.js       # 重试和有限并发
│   ├── validation/
│   │   └── reportData.js  # 抓取、日报和排行数据校验
│   ├── rendering/
│   │   └── pageRenderer.js # 首页和历史页的统一渲染器
│   ├── scraper.js          # 爬取并精选 Trending 数据
│   ├── summarize.js        # AI 生成结构化日报与 Markdown
│   ├── dataProcessor.js    # 历史数据、摘要和导航兼容入口
│   ├── html_generator.js   # 每日 HTML 生成任务入口
│   └── regenerate_history.js # 历史页面批量重建入口
├── data/                  # 原始数据 (trending_YYYY-MM-DD.json)
│   └── candidates_YYYY-MM-DD.json # Daily、Weekly、近期搜索候选池
├── reports/               # 生成的报告
│   ├── daily_YYYY-MM-DD.json
│   ├── daily_YYYY-MM-DD.md
│   └── daily_YYYY-MM-DD.html
├── package.json
└── .env                   # API Key 配置
```

模块依赖保持单向：任务入口调用 `history` 和 `rendering`，页面渲染统一由
`pageRenderer.js` 完成。新增排行规则放在 `history/ranking.js`，新增页面字段放在
`rendering/pageRenderer.js`，外部请求放在 `github/githubClient.js`。所有生成文件通过
`infrastructure/fileStore.js` 原子写入，避免任务中断留下半成品。

当前抓取阶段同时收集 Daily Trending、Weekly Trending 和最近 14 天创建且获得
10～2000 Star 的仓库，合并后写入 `data/candidates_YYYY-MM-DD.json`。候选文件会记录
来源、来源排名、历史出现次数、Star 增长、资料完整度、创意信号，以及热门、新项目、
私心推荐三个维度的分数。

最终日报从完整候选池中选择 8 个项目，正常情况下按 `3 个今天值得看 + 3 个新来的 +
2 个私心推荐` 分配。每个入选项目都会保存 `section`、`selectionScore` 和
`selectionReasons`。如果某个可选来源临时失败，选择器会使用剩余候选补足数量，并保留
实际栏目结果，不伪造不存在的新项目来源。

首页保留 `hot`、`new`、`discovery` 三类编辑数据，但视觉上不再显示栏目标题、数量或项目
序号，而是直接按 `3 + 3 + 2` 三行卡片排布。桌面浏览器将全部卡片压缩在一屏内，
项目名、Star 和摘要共享完整卡片空间。摘要长度也跟随卡片类型校验：热门主卡 46～58
字、热门副卡 26～36 字、新项目 30～42 字、私心推荐 34～48 字；资料不足的固定提示除外。
没有 `section` 的旧日报也会按原有顺序统一渲染为 `3 + 3 + 2`。候选项目必须具备可用于摘要的简介或主题；
资料不足时由下一名候选递补，不发布残缺的首页网格。
桌面卡片使用受控的倾斜、错位和少量图钉、回形针、纸胶带装饰；收藏袋默认露出最近 3 条，停留 400 毫秒后最多预览最近 5 条，完整收藏每页显示 4 条。首页使用 WebP 缩略图，点击照片后加载 PNG 原图，首次阅读详情时加载排行数据。桌面窗口按宽高调整排版，摘要最多 4 行，长文在详情中阅读。

## 配置

在 `.env` 文件中设置：

```
OPENAI_API_KEY=your_api_key_here
OPENAI_BASE_URL=your_base_url_here  # 可选
OPENAI_MODEL=gpt-3.5-turbo          # 可选，默认 gpt-3.5-turbo
```

## 查看报告

运行完成后，打开 `reports/daily_YYYY-MM-DD.html` 即可查看精美日报。

## 开发规范

### 设计原则

- 保持 CommonJS 和 Node.js 20 兼容，不为了重构引入框架或构建工具。
- 入口文件只负责任务编排；数据抓取、历史计算、页面渲染、校验和文件操作分别由对应模块负责。
- 修改现有行为时优先扩展现有模块，不创建只有一层转发或没有明确职责的抽象。
- 保持数据事实来源明确：仓库名、链接、Star、语言等事实字段以 Trending/GitHub 抓取数据为准，AI 只能生成解释字段。
- 所有任务必须支持失败退出；禁止捕获错误后继续生成看似成功的不完整报告。

### 模块边界

| 目录或文件 | 职责 | 修改规则 |
|---|---|---|
| `src/github/` | GitHub Trending、API 和 README 请求 | 外部 GitHub 请求必须集中在这里，并使用统一超时与重试 |
| `src/discovery/` | 多来源候选模型、合并和后续评分 | 保留来源与可解释信号，不在这里调用网络或生成文案 |
| `src/history/` | 历史读取、排行和日期导航 | 排行算法保持为可独立测试的纯函数 |
| `src/rendering/` | Markdown 到最终页面的统一渲染 | 首页和历史页必须复用 `pageRenderer.js`，不得复制渲染流程 |
| `src/infrastructure/` | CLI、原子文件写入、重试和运行记录 | 生成文件必须通过 `fileStore.js` 原子写入 |
| `src/validation/` | 输入、输出和发布完整性校验 | 新增数据格式时同步增加校验，并在落盘前调用 |
| `src/report.js` | 完整流水线编排 | 不在这里实现抓取、内容处理或 HTML 业务逻辑 |
| `src/dataProcessor.js` | 旧调用兼容和摘要增强 | 新功能优先进入明确的领域模块，避免再次膨胀 |

依赖方向应保持为：入口调用领域模块，领域模块调用基础设施；基础设施不得反向依赖入口。

### 代码风格

- 使用两个空格缩进、单引号和分号，保持与现有源码一致。
- 文件名使用已有的 camelCase 风格；函数名使用动词开头并准确表达副作用。
- 优先使用小型函数和普通对象，不增加无必要的类、Manager、Factory 或通用 `utils`。
- 只为约束、兼容原因和非显然行为写注释，不注释代码表面含义。
- 不静默忽略关键错误；可降级的单仓库补全失败需要记录警告，流水线级失败必须返回非零状态。
- 不在日志中输出 API Key、Token、完整请求头或其他秘密信息。

### 数据和文件规则

- `data/candidates_YYYY-MM-DD.json` 是多来源候选池，`data/trending_YYYY-MM-DD.json` 是当天最终事实数据，`reports/daily_YYYY-MM-DD.json` 是结构化日报。
- Markdown、HTML、`index.html`、`ranking_data.js` 和历史日期文件属于生成产物，使用项目命令重建，不直接维护重复内容。
- JSON、Markdown、HTML 和缓存写入必须使用 `writeJSONAtomic` 或 `writeTextAtomic`。
- 日期参数统一使用 `YYYY-MM-DD`，通过 `src/infrastructure/cli.js` 解析，禁止各入口重复实现日期校验。
- 修改模板占位符时，必须同步更新 `pageRenderer.js` 和完整性检查，确保最终 HTML 不残留 `{{PLACEHOLDER}}`。

### 测试规范

- 业务计算写成纯函数，并为正常输入、边界输入和失败输入增加 `node:test` 测试。
- 网络与 AI 测试使用 `test/fixtures/`，测试过程不得访问真实 GitHub 或模型接口。
- 修复缺陷时先增加能复现问题的测试；重构必须保持既有 fixture 和页面输出语义不变。
- 修改生成流水线后至少运行：

```bash
npm test
npm run verify -- --date YYYY-MM-DD
```

- `verify` 使用已存在且完整的报告日期；不得为了验证代码伪造或覆盖正式日报。
- 提交前运行 `git diff --check`，并确认没有意外修改 `data/`、`reports/` 或 `index.html`。

### 变更流程

1. 先确认行为的唯一归属模块，避免在两个入口中实现同一逻辑。
2. 先添加或更新测试，再做最小范围实现。
3. 运行相关测试和完整测试；涉及产物时执行完整性检查。
4. 检查工作区差异，生成产物只在任务明确需要更新时提交。
5. 更新命令、目录、数据格式或流水线阶段时，同步更新本 README 和 `AGENTS.md`。

### 完成标准

一次代码变更只有同时满足以下条件才算完成：测试通过、相关完整性检查通过、没有残留临时文件或秘密信息、模块边界没有被绕过、文档与实际命令一致。
