# 猫咪文档的页面渲染、AI 读取与搜索收录方案

2026-12-17 · docs.whuanle.cn · 线上只读检查，结合本地服务代码 `deb3011` 分析。下文的改造均为提案，未部署。

**优先保证每篇文章只有一个能正常打开的 HTML 地址，再用文章内容生成标题和摘要，最后启用 IndexNow。** 当前搜索引擎可以直接读取正文。最影响收录的是站内链接把同一篇文章暴露成多个主地址，以及程序把导航标签和作者信息当成文章介绍。

服务只读挂载的内容。无需逐篇修改 Markdown、frontmatter 或 `map.json`。通用逻辑进服务，站点特有的历史路径和可选文案放在外部配置里。本文中的域名和模块仅作案例。

## 1. 伪静态与页面地址

**已有无后缀路由和服务端渲染，未生成静态 HTML，也未启用整页共享缓存。** 模块和文章的 `page.tsx` 均使用 `force-dynamic`，站点配置和 URL 读取调用 `unstable_noStore`。291 个成功的 sitemap 页面都返回 `private, no-cache, no-store` 等指令，原始响应的 head 都有 title。保留现在的短地址，不引入第三套 `.html` 地址。

### 先消除重复入口

| 实测地址 | 当前结果 | 建议行为 |
| --- | --- | --- |
| [文章](https://docs.whuanle.cn/zh/istio/3.try) 和 [带后缀的文章](https://docs.whuanle.cn/zh/istio/3.try.md) | 都返回 HTML 200，各自 canonical 指向自己 | 前者 200，后者直接永久跳转到前者 |
| [模块](https://docs.whuanle.cn/zh/istio)、[根 README](https://docs.whuanle.cn/zh/istio/README)、`/zh/istio/README.md` | 同一份内容有三条 HTML 路径 | 模块路径 200，另两条单跳 308 到模块 |
| [章节 README](https://docs.whuanle.cn/zh/kubernetes/1.basic/README) | 独立章节 | 保留无后缀路径，不能全部折叠到模块 |
| [Markdown 原文](https://docs.whuanle.cn/docs/istio/3.try.md) | 200，`text/markdown` | 保留原文和下载能力，可用 HTTP Link 标明对应 HTML 主地址 |
| [API 说明](https://docs.whuanle.cn/zh/api) | canonical 和 og:url 都指向首页 | 页面独立声明 `/zh/api`，同时覆盖分享标题和描述 |
| `/` | 307 到 `/zh` | 固定默认语言时才改为永久跳转，预留语言协商时保留 307 |

**原因与改法**

1. `src/components/doc-content-client.tsx` 的 `resolveDocHref` 拼接相对链接后保留了 `.md`。`src/lib/docs.ts` 查询时去后缀，但文章的 `generateMetadata` 用请求的 slug 生成 canonical，JSON-LD 却用 `doc.urlPath`。两者在 242 个成功的别名页上全部冲突。
2. 从已发布目录构建一份地址映射，区分源文件、历史统计键、公开主地址和别名。按模块根目录的文件身份识别根 README，不能只看文件名。没有根 README 时，模块若只回退显示首篇，应跳到首篇，或单独生成有独立内容的目录页。保留历史阅读和点赞键，避免换 URL 后计数归零。
3. 路由层先解析已发布对象，再决定 200、308 或 404。历史路径与 `.md` 一次跳到最终页，保留合法查询串和片段语义。站内正文、侧栏、上下篇、面包屑、站内搜索和 sitemap 直接链接主地址。只处理 HTML 文档链接，保留外链、图片、附件和原文路由。无法确认新目标的旧链接记录告警，页面保留可读文字，旧地址维持 404，避免全跳首页。
4. `src/app/layout.tsx` 移除默认首页 canonical 和 og:url 的全局继承，各页面按类型生成。实测不存在的文章返回 404，但同时带首页 canonical、noindex 和 index，错误页仅保留明确的不可索引信号。

### 再考虑缓存

继续支持 Docker 运行时替换文档。先按文件版本、目录、配置和渲染版本缓存解析结果，再实测首字节耗时与 CPU。需要整页缓存时，先把 `ServerArticleStats` 的动态快照和静态正文解耦，利用现有 `/api/stats` 更新计数，避免重复上报。仅缓存可公开的成功页面，区分 Next.js HTML、RSC 和预取请求，发布后同步失效页面、导航、sitemap 和 AI 导出。不能直接在代理上忽略现有 no-store。

## 2. AI 能否读到并准确引用

**能读，引用来源与摘要仍需统一。** [robots.txt](https://docs.whuanle.cn/robots.txt) 允许公开页面，限制 `/api/` 和 `/mcp` 的自动抓取。工具客户端可以显式调用 API。实测 [llms.txt](https://docs.whuanle.cn/llms.txt) 列出 276 条文档，抽查 [llms-full.txt](https://docs.whuanle.cn/llms-full.txt) 响应开头、[目录](https://docs.whuanle.cn/api/catalog)、[单篇正文](https://docs.whuanle.cn/api/content?path=/zh/istio/3.try) 和 [MCP 服务说明](https://docs.whuanle.cn/mcp) 均返回 200。没有测试所有外部 AI 客户端或实际引用结果。

- 公开抓取以 HTML 为主。服务端输出清晰的 `main > article`、文章标题、稳定的小节 ID、可复制的代码和可访问的正文链接。当前目录由 `doc-toc.tsx` 在浏览器加载后提取，可复用服务端标题树生成锚点和目录，保留旧深链接。
- `llms.txt` 当前生成的行形如 `- [文档说明]: 作者博客地址：: URL`。改为标准 Markdown 链接，如 `- [Kubernetes 部署和配置](https://docs.whuanle.cn/zh/kubernetes/2.deploy/README) — 集群部署、练习环境和配置说明。` 每篇保留一个主来源，另提供原文链接。可选按模块导出，避免每次获取整站。
- `llms-full.txt` 每篇上限 20,000 字符，REST/MCP 单篇上限 30,000。保留限流和截断提示，提供完整原文地址及按章节续读方式。目录、搜索、正文和 MCP 共享标题、来源及章节路径，新增 `canonicalUrl`、`markdownUrl`，兼容旧 `path`。当前 `parseDocPath` 至少要求三段路径，模块主地址只有两段，先支持模块到根 README 的解析再切换客户端链接。
- 验收用同一篇文章走 HTML、索引、导出和工具读取，验证标题、来源、锚点和截断续读一致。保留 API 与抓取策略的区分。Google 的[生成式搜索指南](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)强调页面可索引且可展示摘要，额外文本文件不能保证被引用。

## 3. SEO 和 GEO 共用一套文章信息

在 `src/lib/docs.ts` 读取文章和父目录名称时统一生成页面信息，供 `generateMetadata`、`DocLayout`、模块页、结构化数据、站内搜索及 AI 导出复用。每篇只解析一次，保留导航短名。

| 字段 | 生成规则 |
| --- | --- |
| 侧栏 | 沿用目录短名，例如“导读” |
| 页面 H1 | 优先采用有意义的正文主标题，缺失时按文章标题、章节名和模块名补齐。遇到泛称优先补足章节主题 |
| 搜索标题 | 优先使用已有明确的 SEO 标题，其次采用有效的 frontmatter 标题、正文 H1、目录标题。泛称补父章节，同名补模块，模块内仍重名再补最近能区分的目录。去重后由根模板追加一次站名 |
| 描述 | 优先有效的已有描述，其次取正文自然段，模块页可用模块简介。去除署名、链接清单、目录标记、纯图片、代码围栏、模板声明和占位文字，清洗为空时继续找。首段信息不足时合并相邻完整句，按语义截断 |
| 结构化数据 | 保留 WebSite、TechArticle，补与可见导航一致的 BreadcrumbList。headline 与文章主题相符，主地址与 canonical、og:url、mainEntityOfPage 一致。作者和更新时间使用真实来源 |

**当前可直接改善的例子**

| 页面 | 当前输出 | 建议输出示例 |
| --- | --- | --- |
| 首页 | 猫咪文档 ｜ 猫咪文档 | 猫咪文档 ｜ C#、云原生与 AI 开发实践 |
| Kubernetes 第 1、2 章 | 都叫“导读 ｜ 猫咪文档” | Kubernetes 基础知识 ｜ 猫咪文档、Kubernetes 部署和配置 ｜ 猫咪文档 |
| Istio 与 Maomi.MQ | 都叫“可观测性 ｜ 猫咪文档” | Istio 可观测性 ｜ 猫咪文档、Maomi.MQ 可观测性 ｜ 猫咪文档 |
| Istio 模块摘要 | 作者博客地址： | Istio 是构建在 Kubernetes 之上的服务网格，主要解决微服务的流量治理、可观测性和安全通信问题。 |

首页在 `src/app/[locale]/page.tsx` 使用 `title.absolute`，可选副标题来自站点配置或首页导语。首页缺少副标题时只显示一次站名。不要将示例文案硬编码进镜像。标题和摘要长度只作巡检指标，优先看能否区分页面、准确描述正文。参考 Google 的[标题指南](https://developers.google.com/search/docs/appearance/title-link)和[摘要指南](https://developers.google.com/search/docs/appearance/snippet)。

**站点地图**只列可索引、返回 200 的主地址。当前 14 个模块都重复列出根 README，仅合并这一项会从 292 条降到 278 条，最终数量还受空页和故障页处理影响。`src/app/sitemap.ts` 每次用当前时间填写首页 lastmod，实测两次相差近 5 分钟。改用内容、导航或配置实际变化的时间，无可信时间就省略。参考 Bing 的 [lastmod 说明](https://blogs.bing.com/webmaster/february-2023/The-Importance-of-Setting-the-lastmod-Tag-in-Your-Sitemap)。

## 4. IndexNow 支持方案

**当前服务代码未见验证文件处理和提交逻辑。** Bing 截图和 CSV 也提示设置 IndexNow。建议做成可选发布步骤，默认关闭。先修复主地址，再开启通知。

1. 站点部署时配置 `INDEXNOW_KEY` 和已验证的站点基址，例如生成 32 位十六进制字符串。在站点根路径 `/<key>.txt` 返回 200、UTF-8 纯文本，内容只有 key。可以由反向代理提供，或在应用中精确匹配后返回，避免被语言路由接管。该验证文件必须公开，触发提交的管理入口独立受保护。
2. 在外部持久目录（如容器的 `/app/data`）按站点保存已发布 URL 清单和内容摘要值。摘要覆盖正文、标题、描述、主地址和收录状态，排除访问量、点赞、构建时间。首次只建立基线；修复前先保留旧清单，让迁移的差异可追踪。
3. 内容同步完成且站点通过健康检查后运行差异任务，兼容只更新挂载目录的发布。新增或更新通知最终主地址，迁移同时通知发生跳转的旧地址和新地址，下架通知已实际返回 404/410 的旧地址。校验同一主机和发布范围。遇到挂载丢失、目录解析失败、异常大规模删除或 5xx 时保留旧快照，暂停受影响的提交。
4. 去重后向 `https://api.indexnow.org/indexnow` 发送 JSON，每批最多 10,000 个 URL。只通知实际变化，无变化不发。下面是请求示意，未实际发送。

```json
{
  "host": "docs.whuanle.cn",
  "key": "<部署时生成的验证值>",
  "keyLocation": "https://docs.whuanle.cn/<部署时生成的验证值>.txt",
  "urlList": [
    "https://docs.whuanle.cn/zh/istio/3.try.md",
    "https://docs.whuanle.cn/zh/istio/3.try"
  ]
}
```

5. 持久记录待发送批次与响应。200 记为已接收，202 记为等待密钥验证，均不代表已收录。400、403、422 检查格式、验证文件和站点归属，429、网络异常与 5xx 限次退避重试。发布重跑不得重复发送已接收批次。保留 sitemap 和 Bing 后台核验。协议依据见 [IndexNow 文档](https://www.indexnow.org/documentation)和[常见问题](https://www.indexnow.org/faq)。

## 5. Bing 报告与渲染故障定位

下载目录已有 `docs.whuanle.cn_SEOAnalysisSummary_2026_12_17.csv`，共 7 条汇总，首列虽名为 URL，实际是问题描述。各项可以重叠。以下现场数据来自独立 HTTP 检查，未取得 Bing 逐条命中的 URL、抓取日期及长度判定规则。

| Bing 问题 | CSV 影响页数 | 现场观察与判断 |
| --- | ---: | --- |
| 标题过短 | 224 | 文章标题通常取自短导航名。用少于 20 个字符初筛得到 226 页，包含站名和分隔符 |
| 描述过短 | 193 | 按少于 100 个字符初筛得到 192 页，含 3 页缺失。两个阈值仅作本次内部对照 |
| 描述重复 | 134 | sitemap 成功页中 11 组非空描述重复，涉及 42 页。其中 16 页是“作者博客地址：”，7 页是 `[TOC]` |
| 标题重复 | 118 | sitemap 成功页中 8 组标题重复，涉及 36 页。其中“导读”14 页，“文档说明”10 页。另有 242 个可访问的 HTML 别名 |
| 缺少 H1 | 1 | 当前 sitemap 发现 4 页没有 H1，另 2 页有多个 H1。无法确定 Bing 当时命中哪一页 |
| IndexNow | 0 | 站点级提示，错误数 1，按第 4 节实施 |
| 高质量域名外链不足 | 0 | 站点级提示，错误数 1。可从项目仓库、包主页和发布说明自然链接到对应文档主地址，渲染层无法直接解决 |

### 本次检查能确认的范围

读取 [sitemap.xml](https://docs.whuanle.cn/sitemap.xml) 中全部 292 个地址，291 个 200、1 个 500。解析原始 HTML，不运行客户端脚本。再从成功页面中提取站内以 `/zh` 开头、路径以 `.md` 结束的链接，去掉查询和片段后，98 个来源页指向 259 个不同目标。242 个返回 200，且与无后缀页的 title、description、H1 列表及 main 内 p、li、pre 归一化文本摘要值全部相同。16 个返回 404，1 个返回 500。这里没有穷举外链、附件、锚点和所有历史别名。重复统计按相同值组内的所有页面计，不把别名数与 Bing 页数相加。Bing 对[重复内容与 AI 搜索的说明](https://blogs.bing.com/webmaster/2025/12/Does-Duplicate-Content-Hurt-SEO-and-AI-Search-Visibility/)也建议统一页面地址和内部链接。

### 四类需要补回归测试的情况

- **500**　[Mutex 文章](https://docs.whuanle.cn/zh/threads/2.thread_sync/3.mutex) 多次返回 500，带后缀 HTML 同样失败，[原文](https://docs.whuanle.cn/docs/threads/2.thread_sync/3.mutex.md) 为 200。用当前 `DocContentClient` 做本地 React 服务端渲染，复现 `Invalid tag`。两处原始 HTML 在 div、blockquote 与 style 之间使用不换行空格 U+00A0，解析后属性进入了标签名。仅在内存修正这两个分隔符，全文渲染成功。建议只在原始 HTML 节点内规范标签分隔符，再走现有清洗，非法标签降级为安全文本或保留有效子节点。测试代码块、正常空格和危险属性不受影响。
- **标题层级**　`src/lib/markdown.ts` 的 `startsWithMarkdownHeading` 将 H1 至 H6 全部视为已有主标题，`DocLayout` 和模块页因此省略 H1。[Istio 可观测性](https://docs.whuanle.cn/zh/istio/3.1.tlm)、[Kubernetes 鉴权](https://docs.whuanle.cn/zh/kubernetes/6.api_safe/1.r)、[K8S 快捷命令](https://docs.whuanle.cn/zh/kubernetes/k8s)、[AI 推荐书籍](https://docs.whuanle.cn/zh/cs_pytorch/01.base/README) 均以 H2 或 H3 开头。另有 [日志和监控](https://docs.whuanle.cn/zh/kubernetes/7.health/1.vindicate) 和 [CKAD](https://docs.whuanle.cn/zh/kubernetes/ckad) 分别有 2、3 个 H1。使用解析后的标题树统一决定主标题，同名首个 H2 可提升，其他情况补 H1，后续 H1 调整为章节，保留原有 ID。
- **空摘要**　`src/lib/doc-summary.ts` 在清洗第一条候选行后立即结束，遇到代码围栏或图片可能得到空值。[任务调度](https://docs.whuanle.cn/zh/threads/3.task/9.task_scheduler) 以代码开头，需要继续寻找说明或根据真实标题和代码主题生成简短说明。[检查](https://docs.whuanle.cn/zh/kubernetes/7.health/2.check) 是空文件，[自然语言处理](https://docs.whuanle.cn/zh/cs_pytorch/04.nlp/README) 仅有标题。确无实质内容时建议保留访问、暂时 noindex 并从 sitemap 和 AI 正文清单排除，避免编造内容。
- **失效链接**　16 个 404 目标中有 9 个可据链接文字和现有发布目录给出候选，目标均实测 200，语义与片段仍需核对。例如 `7opentelemetry.md` 对应候选 `7.opentelemetry`。站点级别名配置可兼容旧地址，未知路径不做模糊重定向。

## 实施顺序与验收

| 顺序 | 范围 | 通过条件 |
| --- | --- | --- |
| P0 | 修复 500、地址解析、错误页、站内链接 | Mutex 正常渲染，已知别名单跳，原文仍为 Markdown。重新抓取 sitemap 全部 200、无重复主地址，渲染出的文章内链无 4xx、5xx |
| P1 | 统一标题、摘要、H1、结构化数据和 AI 来源 | 每个收录页 head 只有一个有效标题、描述和 canonical，页面有一个主 H1。重复项逐组核查，模板噪声归零，API 页自指，AI 来源可直接打开 |
| P2 | 变更检测和 IndexNow | 模拟新增、修改、移动、删除、挂载故障、429 和重启重试。无变更零请求，变更去重可追踪，再用真实发布验证 Bing 接收 |
| P3 | 缓存与效果复查 | 比较缓存前后耗时和内容更新延迟。Bing 重抓后按同口径复查这 7 项，跟踪有效收录主地址、点击及可见引用，不承诺排名或收录时限 |

本次本地明细位于 `output/seo-20261217/` 下的 `sitemap-audit.csv`、`html-aliases.csv` 和 `broken-links.csv`。这些文件为本次检查生成，与 Bing 原始汇总分开保存。

## 6. P3 缓存实测（2026-12-17）

**结论：暂不引入整页缓存，维持 `force-dynamic` 与运行时可替换文档语义。** 生产构建（0.2.6）本机实测：steady-state 首字节 10–30ms，冷启动首击约 100ms，最大的已发布文章（57KB，`/zh/maomi_framework/6.i18n`）约 30ms；50 个并发请求覆盖首页、模块页、文章页、sitemap 全部 200，总耗时 1.6s。同口径对比线上：TTFB 134–643ms，其中网络往返约 100–150ms，推算部署侧渲染成本约 50–250ms。渲染不是瓶颈，新增缓存层的失效复杂度大于 50–250ms 的收益。

解析结果缓存此前已具备：`describe()` 按文件版本（dev:ino:size:mtimeNs:ctimeNs + 展示名/章节）全局缓存标题与摘要，搜索索引与统计共用 DuckDB，`llms.txt`/`llms-full.txt` 走 ETag 协商。每次请求的数据侧开销仅剩一次正文读取与目录 stat 扫描，量级可忽略。

`ServerArticleStats` 已与静态正文解耦：统计由客户端挂载时经 `/api/stats` 唯一上报并刷新计数，SSR 快照允许陈旧。若未来部署侧 CPU 成为约束，整页缓存的前提（统计解耦、IndexNow 逐页摘要可作失效信号）都已就绪，再按第 1 节"再考虑缓存"实施即可。Bing 重抓后的 7 项复查需等线上重新部署并完成抓取，属线上验证，不在本次本地范围。

## 7. 英文站迁移（2026-12-17）

**已按第 6 节方案落地英文站框架 + istio 试点模块，全部本地验证通过。** zh 的全部主地址与原文地址零改动。

- **内容**：`docs/en/` 平行树，en `map.json` 只列已翻译模块（当前仅 istio）。istio 全部 10 篇译文由模型翻译并逐字节校验代码块、图片路径、链接与 frontmatter；`config/index.en.mdx` 为英文首页；图片与 yaml 附件复制到 en 树。文件名与中文一致，slug 一一对应。
- **配置**：`site.json` 增加 `locales: [zh, en]` 与 `localeSites.en`（站名 Maomi Docs）。`isSupportedLocale` 改为配置驱动；`docAliases` 校验按已开放语言放行前缀。
- **目录解析**：`docs.ts` 的 `docsRootFor` 按 locale 解析（zh → `docs/`，en → `docs/en/<module>`）；zh 的 `markdownPath` 保持 `/docs/...`，en 为 `/docs/en/...`；`docs-asset` 的模块校验按语言树区分，`zoomable-image` 的相对图片路径同样按语言前缀解析。
- **UI**：新增 `src/lib/i18n.ts`（词典与纯函数，服务端可用）与 `i18n-context.tsx`（`LocaleProvider`，由 `[locale]` 布局注入）；12 个客户端组件改用 `useUi()`。顶栏新增语言切换（保留路径仅换首段）。
- **页面语言信号**：新增 `src/proxy.ts`（Next 16 middleware）把 URL 首段语言写入 `x-doc-locale` 请求头，根布局据此输出 `<html lang>`、WebSite schema 与默认标题模板；`og:locale`、TechArticle `siteName` 按语言输出。
- **SEO**：文章页输出 zh-CN/en/x-default 三条 hreflang（未翻译一侧不输出）；sitemap 按 slug 配对生成 xhtml:link alternates，并列出两语言入口页。
- **搜索**：索引改按完整路径（含语言前缀）收录（INDEX_VERSION → 4），查询按 `/{locale}/` 前缀过滤；en 语料的模块、章节与标题独立参与打分。旧实现会把 zh 结果改写成 en 地址，属错误行为，已由测试修正。
- **AI 出口**：`llms.txt`/`llms-full.txt` 抽出共享渲染器（`llms-render.ts`），en 路由 `/en/llms.txt`、`/en/llms-full.txt`，标签按语言输出；`/api/catalog`、`/api/content`、MCP 的 locale 参数天然支持 en；API 指南页整页双语。
- **IndexNow**：manifest 遍历全部语言，en 首次发布会作为新增 URL 提交。

**验证**：tsc 0 错误；35/35 测试通过（新增 `tests/i18n.test.ts`）；生产构建通过；本地生产服实测 `/en`、`/en/istio`、`/en/istio/3.try`、`/en/api`、`/en/llms.txt`、sitemap、en 搜索、en 图片、README/.md 的 308 折叠、REST content 全部符合预期，zh 各项回归无变化；`/en/kubernetes` 等未翻译模块按预期 404 且不出现在英文导航。待线上部署后观察 Bing 对英文 URL 的接收（IndexNow 回执）。

### 7.1 目录对称化（同日追加）

**应用户要求改为完全对称布局：`docs/zh/` 与 `docs/en/` 各自独立，docs 根只保留语言目录。** zh 的 14 个发布模块、4 个未发布模块、`map.json`、`home/` 首页资源、`README.md`、`LICENSE` 全部迁入 `docs/zh/`。

- **迁移保底**：旧原文地址（`/docs/<module>/...`、`/docs/home/...`）在原文路由单跳 308 到 `/docs/zh/...`（`resolveLegacyDocsRedirect` 判定已知 zh 条目才跳，未知路径维持 404）；页面主地址 `/zh/...` 本就不带 docs 前缀，零影响。
- **随迁移修正**：`markdownPath` 统一为 `/docs/<locale>/...`（llms.txt 里的 Markdown 原文链接随之更新）；原文响应的 `Link: rel=canonical` 头按语言树解析（en 原文对应 `/en/...` 页面）；首页 mdx 的资源引用改为 `/docs/zh/home/...` 与 `/docs/en/home/...`（home 资源在两语言树各一份）。
- **验证**：36/36 测试通过（新增旧地址跳转用例，夹具改为 zh 布局）；生产构建后实测旧地址 308、新地址 200 且 canonical 头正确、两语言页面/图片/首页资源/搜索/sitemap/llms 全部正常。README 的推荐目录结构已同步更新。

### 7.2 全站英文翻译完成（2026-12-18 凌晨收尾）

**全部 14 个发布模块的英文版完成：282 篇正文 + 41 个导航 map，覆盖 zh 发布内容的全部页面。** 低并发波次执行（5-6 agent/波，共 6 波），期间经历一次 5 小时限额中断（18:28 重置后从断点恢复）和一次用户暂停（断点与恢复方案曾记录于本节，现已完成删除）。

- **执行方式**：文件级分片（每 agent 35-50KB 源文）+ 分波派发；翻译规则全程统一（代码块/行内代码/路径锚点逐字符保留、frontmatter 值译英、LF 行尾、模块术语表、写后自验）；多数 agent 采用"逐字副本 + 仅替换自然语言行"的机械保真方案。
- **质量验证（全站）**：围栏外中文残留逐行扫描——仅剩刻意保留的字面量（模型输出样本、分片示例数据、mermaid 中文标签、作者署名）；图片引用全部可解析；21 个 map 与 zh 逐项结构比对一致；36/36 测试；生产构建通过；e2e 抽查两语言页面全部 200。
- **过程修复**：moai README/intro 内容互换（已交换回位）；en 内链旧拼写 `7opentelemetry.md` 修正；跨模块 `/zh/` 互链升级 3 处（maomi_tomarkdown → learn_ai_agent/maomi_mq）；`async_state.md`、`7.redis.md` 两篇中断残留重译；模块首页搜索标题的中文后缀按语言输出（`ROOT_DOC_TAGLINE`）；根 en map 扩至 14 模块。
- **正确保留的 404**：`learnkafka/atril.md`（83KB）作者在 zh map 中未发布，en 正确镜像 404（译文已备好，作者发布后即可用）；`7.health/2.check.md` 为 0 字节空文件跳过。
- **已知遗留（可选打磨）**：mermaid 图内中文标签按代码块规则保留；个别译文 H1 沿用源文件风格；中文锚点指向的标题已译英，页内深链跳转失效（落地页正常，无 404）。
- **部署注意**：全部改动尚未 git 提交；部署后 IndexNow 会把英文 URL 作为新增提交，英文收录从零开始积累属正常节奏。
