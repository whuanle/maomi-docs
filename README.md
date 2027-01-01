# 猫咪文档

猫咪文档是一个基于 Next.js 构建的文档站点镜像，运行时读取 `config/` 和 `docs/` 目录内容来生成可自定义的文档网站。适合通过 Docker 直接部署，并把站点配置、首页内容和文档内容与程序镜像分离维护。

## Docker 部署

- Docker Hub 镜像仓库：[https://hub.docker.com/r/whuanle/maomi-docs/tags](https://hub.docker.com/r/whuanle/maomi-docs/tags)
- 示例项目地址：[https://docs.whuanle.cn](https://docs.whuanle.cn)
- 默认镜像标签：`whuanle/maomi-docs:latest`

最常见的部署方式是同时挂载 `site.json` 和 `docs`。这样镜像可以保持固定，配置和文档由宿主机管理，无需因为文档更新而重新构建镜像。

> 注意：镜像内 `STATS_DIR=/app/data`，统计库写入该独立目录，因此 `docs` 与 `config` 可以用 `:ro` 只读挂载；本地 `npm run dev` 未设置该变量时统计写入 `docs/.stats`，需保持可写。

Linux / macOS：

```bash
docker run --rm -p 3000:3000 \
  -v "$(pwd)/config:/app/config" \
  -v "$(pwd)/docs:/app/docs" \
  whuanle/maomi-docs:latest
```



Windows PowerShell：

```powershell
docker run --rm -p 3000:3000 `
  -v "${PWD}\config:/app/config" `
  -v "${PWD}\docs:/app/docs" `
  whuanle/maomi-docs:latest
```



启动后访问：

```text
http://localhost:3000
```

如果站点部署在 Nginx、Ingress、CDN 等反向代理后面，务必把原始协议和主机头透传给应用，否则页面里的图片请求可能会被防盗链误判为跨站请求，表现为“地址栏直接打开图片正常，但页面内 `<img>` 返回 403”。

Nginx 示例：

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

如果你确实需要允许其它站点引用文档图片，可以额外设置环境变量 `ALLOWED_HOTLINK_ORIGINS`，多个来源用逗号分隔，例如：

```bash
ALLOWED_HOTLINK_ORIGINS=https://www.whuanle.cn,https://example.com
```



## 使用方法

### 效果示例

自定义首页：

![image-20260517161805261](images/image-20260517161805261.png)

Markdown 渲染：

![image-20260517161900565](images/image-20260517161900565.png)

![image-20260517161943611](images/image-20260517161943611.png)

### 推荐目录结构

推荐把宿主机上的内容组织成下面这样，然后将 `config/` 和 `docs/` 挂载到容器内。每种语言一个目录，`site.json` 的 `locales` 决定开放哪些语言：

```text
your-doc-site/
├── config/
│   ├── site.json
│   ├── index.mdx          # 中文首页；英文首页为 index.en.mdx
│   └── custom-head.html
└── docs/
    ├── zh/
    │   ├── map.json
    │   └── kubernetes/
    │       ├── README.md
    │       ├── map.json
    │       ├── 01.quick-start.md
    │       ├── 02.install.md
    │       └── advanced/
    │           ├── map.json
    │           ├── README.md
    │           └── 01.scheduler.md
    └── en/                # 只放已翻译的模块，未翻译模块不出现在英文导航
        ├── map.json
        └── kubernetes/
            ├── map.json
            └── 01.quick-start.md
```

> 注意：旧版布局把中文内容直接放在 `docs/` 根下（`docs/kubernetes/...`、`docs/map.json`）。升级到新布局后，旧的原文件地址（如 `/docs/kubernetes/01.quick-start.md`）会自动 308 跳转到 `/docs/zh/...`，页面主地址 `/zh/...` 不受影响。



容器运行时读取的路径是：

```text
/app/config/site.json
/app/docs
```



其中：

- `config/site.json` 控制站点标题、头部链接、页脚链接、备案信息和开放的语言（`locales`）
- `config/index.mdx` 可选，用于覆盖中文首页内容；`config/index.en.mdx` 覆盖英文首页
- `config/custom-head.html` 可选，用于放统计代码或站点验证标签
- `docs/<locale>/map.json` 控制该语言的模块列表
- 每个模块目录下的 `map.json` 控制左侧导航顺序和分组



### 站点配置 `config/site.json`

`config/site.json` 是站点的主配置文件。一个最小可用示例如下：

```json
{
  "title": "猫咪文档",
  "description": "探索技术文档和教程",
  "headerLinks": [
    {
      "label": "GitHub",
      "href": "https://github.com/whuanle",
      "icon": "github",
      "newTab": true
    }
  ],
  "footerLinks": [],
  "beian": {
    "icp": {
      "text": "粤ICP备18051778号",
      "href": "https://beian.miit.gov.cn/"
    },
    "police": {
      "text": "粤公网安备 44030902003257号",
      "href": "http://www.beian.gov.cn/portal/registerSystemInfo"
    }
  }
}
```



常用字段说明：

- `title`：站点名称
- `description`：站点描述，用于页面元信息
- `headerGroups`：将多个文档模块合并为一个顶部下拉菜单
- `headerLinks`：顶部右侧链接
- `footerLinks`：底部链接
- `beian`：备案信息
- `customHeadHtml`：直接插入到页面 `<head>` 的 HTML 片段
- `customHeadHtmlFile`：外部 HTML 文件路径，适合存放统计代码和验证标签

其中 `headerLinks` 和 `footerLinks` 的每一项都支持：

- `label`：显示文字
- `href`：跳转地址
- `icon`：可选，支持 Lucide 图标名或图片路径，例如 `github`、`book-open`、`/icons/github.svg`
- `newTab`：可选，是否在新标签页打开



### 文档署名和授权协议

在 `config/site.json` 中设置作者、公开站点地址和文档协议。例如本站使用 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)。

```json
{
  "author": "whuanle",
  "url": "https://docs.whuanle.cn",
  "copyMarkdownAttribution": true,
  "documentLicense": {
    "enabled": true,
    "name": "CC BY-NC-SA 4.0",
    "url": "https://creativecommons.org/licenses/by-nc-sa/4.0/"
  }
}
```

文档页面由服务端渲染，不随页面下发完整 Markdown 源文件。点击“复制 Markdown”时，浏览器才请求 `GET /api/markdown?path=/zh/istio/3.try`，取得带署名的完整原文。接口按当前发布目录校验页面路径，响应不缓存。选中正文复制在浏览器内完成，单独复制代码保持原样。

两种正文复制方式都会在末尾附上作者、当前语言的文档地址和已启用的协议。作者留空时使用当前语言的站名。文档地址优先使用 `NEXT_PUBLIC_SITE_URL`，其次使用站点 `url`，两者都未设置时使用请求来源的站点地址。

- `copyMarkdownAttribution` 默认开启。设为 `false` 仅关闭复制时追加的信息。
- `documentLicense` 适用于全站文档。填写 `name` 即可启用，`url` 可选，仅支持 HTTP 和 HTTPS。删除配置或将 `enabled` 设为 `false` 可关闭协议声明，复制时仍可保留作者和文档链接。
- 启用协议后，文档末尾和 AI 文档索引、全文导出会显示授权信息。REST 和 MCP 的目录及正文结果提供 `author`、`license` 字段。`.md` 下载响应末尾也会附上声明，磁盘源文件保持原样。

### 顶部导航分组

在 `config/site.json` 中配置 `headerGroups`，每组的 `label` 是菜单名，`modules` 按下拉菜单的显示顺序填写 `docs/<locale>/map.json` 中的 `directory`。

每组还可以用 `labels` 给子菜单设置简称，例如 `"labels": { "maomi_runtime": "模型运行时" }`。文档页和搜索结果仍使用原始模块名。

```json
{
  "headerGroups": [
    {
      "label": "C#",
      "description": "通过 C# 示例学习多线程、反射、表达式树和深度学习。",
      "modules": ["threads", "csharp_reflect", "cs_expression", "cs_pytorch"]
    }
  ]
}
```

分组占用原导航中最靠前的成员位置，不改变文档地址和侧栏。可用 `labelEn` 设置英文菜单名，默认沿用 `label`。只配置一个模块也会显示下拉菜单，例如「中间件」下的 Kafka。不存在的模块会跳过，同一模块只归入第一个有效分组。配置多个模块时，若最终只剩一个有效成员，则保留普通链接。删除 `headerGroups` 或设为 `[]` 即可恢复平铺导航。

鼠标悬停或键盘聚焦时，顶栏和下拉菜单中的模块会显示 `docs/<locale>/map.json` 里的 `description`。分组按钮使用上例中的 `description`，留空时列出组内模块名。按 Esc 可关闭介绍。

### 首页内容 `config/index.mdx`

如果你希望首页显示自定义内容，可以提供 `config/index.mdx`。只要这个文件存在，站点首页就会优先渲染它；如果没有提供，则回退到镜像内置首页。

适合放在首页里的内容通常包括：

- 项目简介
- 模块导航
- 更新记录
- 联系方式
- 外部链接



也就是说，首页内容完全是你自定义渲染的，mdx 格式支持 markdown 和自定义 html 标签，需要渲染出优美的首页。



### 文档模块入口 `docs/<locale>/map.json`

每种语言单独配置模块列表和顶部导航顺序。例如，中文站使用 `docs/zh/map.json`。

```json
[
  {
    "directory": "kubernetes",
    "title": "Kubernetes",
    "order": 1
  },
  {
    "directory": "maomiagent",
    "title": "MaomiAgent",
    "order": 2
  }
]
```

字段说明：

- `directory`：模块目录名，必须和 `docs/<locale>/` 下的实际文件夹一致
- `title`：顶部导航显示名称
- `order`：排序值，数字越小越靠前
- `description`：可选，顶部菜单悬停时显示的模块介绍，留空时不显示提示
- `icon`：可选，预留的模块元信息
- `hideHeader` 可选。设为 `true` 后，进入该模块时隐藏全站页头，其他页面的导航仍保留这个模块的入口。



### 文档目录怎么放

每个模块都建议是一个独立目录，例如：

```text
docs/zh/
├── map.json
└── kubernetes/
    ├── README.md
    ├── map.json
    ├── 01.quick-start.md
    ├── 02.install.md
    └── advanced/
        ├── map.json
        ├── README.md
        └── 01.scheduler.md
```



规则如下：

- 模块根目录建议放一个 `README.md`，访问 `/zh/<模块名>` 时会优先显示它
- 如果模块根目录没有 `README.md`，系统会回退到该模块 `map.json` 中的第一篇文档
- 子目录如果需要分章节，必须在子目录里再放一个 `map.json`
- 子目录里的 `README.md` 适合当成该章节的导读页，并在子目录 `map.json` 里排到第一位



### 模块导航 `docs/<locale>/<module>/map.json`

模块目录下的 `map.json` 控制左侧导航的显示名称、顺序和分组。一个常见示例如下：

```json
[
  {
    "file": "README.md",
    "title": "导读",
    "order": 1
  },
  {
    "title": "入门",
    "order": 2,
    "children": [
      {
        "file": "01.quick-start.md",
        "title": "快速开始",
        "order": 1
      },
      {
        "file": "02.install.md",
        "title": "安装",
        "order": 2
      }
    ]
  },
  {
    "file": "advanced",
    "title": "进阶主题",
    "order": 3
  }
]
```



目录支持三种条目。

- `file` 指向 `.md` 文件：表示一篇实际文档
- `children`：表示一个纯分组节点，可以把多个文件组织在同一组下面
- `file` 指向目录：表示一个物理子目录，这个目录里必须再提供自己的 `map.json`

如果某个 `file` 指向了目录，但目录里没有 `map.json`，该目录不会出现在导航中。

### 为文档目录隐藏全站页头

如果一个模块要用自己的导航，在 `docs/zh/map.json` 中给它的菜单条目加上 `"hideHeader": true` 即可。比如以下配置只影响中文站的 `/zh/guide` 及其下的文档。

```json
[
  { "directory": "guide", "title": "开发指南", "hideHeader": true },
  { "directory": "reference", "title": "参考手册" }
]
```

也可以只改模块或子目录自己的 `map.json`。把原数组放进 `items`，在同一层设置 `hideHeader`。例如在 `docs/zh/guide/map.json` 中，导读和教程会隐藏页头，常见问题页恢复全站导航。

```json
{
  "hideHeader": true,
  "items": [
    { "file": "README.md", "title": "导读" },
    { "file": "tutorial", "title": "教程" },
    { "file": "faq.md", "title": "常见问题", "hideHeader": false }
  ]
}
```

默认显示全站页头。目录、`children` 分组和单篇文档继承上级配置，离文档最近的布尔值生效。原有数组格式仍可使用，字符串 `"true"` 和 `"false"` 会被忽略。

隐藏时，页面不渲染全站页头及其占位，侧栏、文章目录和页脚照常显示。站点不会自动生成替代导航。可以在 Markdown 正文中加入自己的导航，例如在标题下写入以下内容。

```html
<nav aria-label="开发指南">
  <a href="/zh/guide">开发指南</a> · <a href="/zh">更多文档</a>
</nav>
```


### Markdown 文档怎么写

当前最稳妥的写法是使用 `README.md` 和普通 `*.md` 文件。单篇文档可以这样写：

```md
---
title: 安装说明
updatedAt: 2026-05-17
---

# 安装说明

先阅读 [快速开始](01.quick-start.md)。

![架构图](images/architecture.png)
```

当前会生效的常用 Frontmatter：

- `title` 提供文章名称，目录仍可保留“导读”等短标签
- `seoTitle` 可选，指定搜索标题，服务自动追加站名
- `description` 可选，未填写时从正文自动提取摘要
- `updatedAt` 提供页面更新时间和站点地图的修改时间

文档内容里的相对路径也会自动处理：

- 相对 Markdown 链接，例如 `[下一篇](02.install.md)`，会自动解析成站内路由
- 相对图片路径，例如 `![图示](images/arch.png)`，会自动解析成当前文档目录下的静态资源



### 页面收录与 AI 读取

把 `config/site.json` 的 `url` 或 `NEXT_PUBLIC_SITE_URL` 设为公开站点根地址。首页可以在 `config/index.mdx` 的 frontmatter 设置完整的 `title` 和 `description`。没有配置域名时省略绝对 canonical 链接，站点地图为空。

| 请求 | 结果 |
| --- | --- |
| `/zh/book/README.md`、`/zh/book/README` | 永久跳转到 `/zh/book`，沿用原来的统计键 |
| `/zh/book/intro.md` | 永久跳转到 `/zh/book/intro` |
| `/zh/book/part/README` | 保留章节地址 |
| `/docs/book/intro.md` | Markdown 原文，响应头提供 HTML 主地址 |

历史链接可在站点配置中加入 `"docAliases": { "/zh/book/old": "/zh/book/intro" }`。使用同模块的无后缀路径，原地址已有文档时优先展示原文。没有对应目标的模块内 Markdown 链接仅显示文字。空文件、只有标题或占位说明的页面仍可阅读，输出 `noindex`，不进入站点地图和 AI 导出。

`/llms.txt`（也可用 `/llm.txt`）提供全站主地址、摘要和原文链接，`/llms-full.txt` 每篇最多 20,000 字符。只需要一个项目时，读取 `/{locale}/{moduleId}/llm.txt`。例如 `/zh/nsh__maomiui/llm.txt` 按目录列出 Maomi UI 已发布的文档和摘要，链接直接指向 Markdown 原文。

客户端可带上上次响应的 `ETag` 作为 `If-None-Match`，未变化时返回 304。REST 和 MCP 的目录与正文返回 `canonicalUrl`、`markdownUrl`、`searchTitle` 和 `summary`。`/api/content?path=/zh/book` 可读取模块首页，超过 30,000 字符时可从 `markdownUrl` 继续读取。

### IndexNow 发布通知

默认关闭。部署时设置公开的 HTTPS 站点根地址，持久挂载 `STATS_DIR`。多副本部署只在一个实例上启用同步。

- `INDEXNOW_KEY` 是公开验证值，建议使用 32 位随机十六进制字符串。`https://你的站点/<INDEXNOW_KEY>.txt` 必须返回 200 和对应的纯文本。
- `INDEXNOW_INTERVAL_SECONDS=300` 启用自动同步。生产服务启动 5 秒后首次检查，此后每轮结束再等 300 秒。支持 60 至 86400 的整数，留空或设为 0 关闭。仅自动同步时无需配置发布凭据。
- 手动触发需要 `INDEXNOW_TOKEN`。这是独立的发布凭据，至少 24 个字符，只保存在服务端与部署环境。不要把验证值当成发布凭据。

在容器内或部署主机上运行以下命令，端口按实际映射调整。预览不会写入基线或提交 URL。

```sh
# 预览当前变更
curl -fsS -X POST -H "Authorization: Bearer $INDEXNOW_TOKEN" \
  http://127.0.0.1:3000/api/indexnow

# 在文档同步完成且站点健康后执行
curl -fsS -X POST -H "Authorization: Bearer $INDEXNOW_TOKEN" \
  'http://127.0.0.1:3000/api/indexnow?mode=sync'
```

首次同步将站点地图内的所有可收录主地址分批提交，每批最多 10,000 个。升级时，旧版 JSON 快照没有逐页回执，因此首次仍会全量提交。后续自动检查或手动同步时，服务按正文、标题和摘要等变化计算差异，验证线上状态，向 IndexNow 通知新增、修改和移除的主地址。移动文章时新旧地址均进入差异。200 表示已接收，202 表示等待密钥验证，均不保证收录。失败时检查服务日志并重新运行，已接收的批次会保留。遇到目录大幅缩减会暂停同步，请先排查挂载和发布清单。协议见 [IndexNow 官方文档](https://www.indexnow.org/documentation)。

IndexNow 使用现有的 `stats.duckdb`。预览返回待提交地址、是否为首次全量和最近一批的结果。预检和 HTTP 请求期间会释放数据库写队列。失败批次保留明细，下一轮重新比较，已接收的页面不会重复提交。表中不保存验证密钥或发布凭据。

| 表或视图 | 内容 |
| --- | --- |
| `indexnow_batches` | 域名、批次 ID、全量或增量、起止时间、数量、状态、错误与 HTTP 回执 |
| `indexnow_urls` | 每批的页面路径、变更类型及正文与元数据的摘要值 |
| `indexnow_attempts` | 每次 HTTP 提交和重试的时间、状态码。网络错误的状态码为空 |
| `indexnow_current` | 每个页面最近一次 200 或 202 的结果，已删除的页面摘要值为空 |

可在数据库备份上查询最近的提交记录。

```sql
SELECT origin, mode, started_at, finished_at, state, http_status, url_count, error
FROM indexnow_batches ORDER BY started_at DESC LIMIT 10;

SELECT origin || doc_path AS url, finished_at, http_status
FROM indexnow_current WHERE content_hash IS NOT NULL ORDER BY finished_at DESC;
```

### 插入统计代码和验证标签

如果你需要添加 Google 统计、Microsoft Clarity 或 Google Search Console 验证标签，有两种方式。

方式一：直接在 `site.json` 中写 `customHeadHtml`。

```json
{
  "title": "猫咪文档",
  "description": "探索技术文档和教程",
  "customHeadHtml": "<meta name=\"google-site-verification\" content=\"your-code\" />\n<script type=\"text/javascript\">(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src=\"https://www.clarity.ms/tag/\"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window, document, \"clarity\", \"script\", \"your-clarity-id\");</script>"
}
```



方式二：把原始代码放到单独文件中，再由 `site.json` 引用。

`config/site.json`：

```json
{
  "title": "猫咪文档",
  "description": "探索技术文档和教程",
  "customHeadHtmlFile": "config/custom-head.html"
}
```

`config/custom-head.html`：

```html
<meta name="google-site-verification" content="your-code" />
<script type="text/javascript">
  (function(c,l,a,r,i,t,y){
    c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
    t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
    y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
  })(window, document, "clarity", "script", "your-clarity-id");
</script>
```



如果同时配置了 `customHeadHtmlFile` 和 `customHeadHtml`，系统会先读取文件内容，再追加内联内容。

### 说明

- `Dockerfile` 使用 Next.js `standalone` 输出
- 镜像默认监听 `3000` 端口
- 镜像默认只内置应用代码、静态资源和 `config/`，不内置 `docs/`
- 示例中的 `:ro` 表示只读挂载，推荐保留



## 开发者

### 本地开发

安装依赖：

```bash
npm install
```

启动开发环境：

```bash
npm run dev
```

构建生产版本：

```bash
npm run build
npm run start
```

### 本地构建镜像

项目已提供根目录 `Dockerfile`，可以直接本地构建镜像：

```bash
docker build -t maomi-docs:latest .
```

### 推送到 Docker Hub

如果你需要手动构建并推送到 Docker Hub，可以使用根目录脚本：

```bash
./docker-publish.sh 0.0.3
```

默认镜像名是 `whuanle/maomi-docs`，脚本会依次执行：

```text
docker build -t whuanle/maomi-docs:latest .
docker tag whuanle/maomi-docs:latest whuanle/maomi-docs:0.0.3
docker push whuanle/maomi-docs:0.0.3
docker push whuanle/maomi-docs:latest
```

如果以后要改镜像名，可以额外传入第二个参数：

```bash
./docker-publish.sh 0.0.3 yourname/maomi-docs
```

如果你当前只方便用 PowerShell，也可以使用：

```powershell
.\docker-publish.ps1 -Version 0.0.3
```

### MCP 接入

站点提供一个标准 JSON-RPC 风格的 MCP 搜索端点：

```text
POST /mcp
```

当前提供的工具：

- `search_docs`：搜索文档内容，参数支持 `query`、`locale`、`limit`
- `list_modules`：列出全部模块与文档路径，方便 AI 先发现再读取
- `get_doc`：读取单篇文档正文，支持 `path` 或 `moduleId` + `slug`

此外还提供 REST 接口 `GET /api/catalog`（文档目录）、`GET /api/content`（正文）、`GET /api/search`（搜索）。

站内搜索和 MCP 只收录 `docs/map.json` 及各级目录中已发布的文档。搜索范围包括模块、分组、标题、正文和代码示例。多个关键词需要同时命中，可以输入 `Kafka消费者` 或 `Kafka 消费者`。请求 `GET /api/search?q=C%23&locale=zh&offset=0` 可搜索 `C#`，响应中的 `total` 是匹配总数，`results` 每次最多返回 20 篇，下一次将 `offset` 设为已收到的篇数。

统计、搜索和 IndexNow 共用 `$STATS_DIR/stats.duckdb` 及全局读写连接，本地默认路径为 `docs/.stats/stats.duckdb`。旧版独立搜索索引停止使用，升级后首次查询会在共享库里重建搜索表。第一次建库读取已发布文档。重启或缓存到期后，下次搜索检查目录和文件版本，仅更新变化的文档和倒排记录。删除、改名和目录排序也会同步。至少间隔 24 小时，在下一次索引校验时核对全文摘要，以应对挂载卷时间戳不可靠的情况。请确保挂载目录可写。

搜索按需刷新。低频搜索的站点可设置 `SEARCH_IDLE_CLOSE_MS=600000`，在最后一次查询结束 10 分钟后使搜索缓存过期，下次搜索重新检查目录。这个操作不会关闭共享数据库。

### 运行时与验证

- 一个 Next.js standalone 进程提供页面、REST 和 MCP。服务端共用文档和搜索函数，浏览器仍使用原有 HTTP 接口。
- `GET /healthz` 返回 204，供容器检查 HTTP 存活状态。它不读取文档和数据库。发布验证还应检查实际文档和搜索。
- 目录每次核对挂载的发布名单、目录表和文件版本，最多缓存 4096 份标题、更新时间和摘要。正文按需读取，`llms-full.txt` 逐篇输出。
- 使用 `npx tsx --test tests/api-guide.test.ts tests/header-navigation.test.ts tests/search.test.ts tests/runtime.test.ts tests/indexnow.test.ts tests/seo.test.ts` 验证目录、搜索、REST、MCP 和统计生命周期。测试在临时目录中构造数据。

点击右上角 **API** 打开系统内置的「API 与 MCP」页面（`/zh/api`）。页面会根据访问地址生成 Host、MCP 配置和请求示例，保留协议和端口。启用 MCP 鉴权时，示例只显示令牌占位符。该页面独立于文档卷，`api` 为保留模块名，旧版目录中的同名模块会自动忽略。

最小初始化请求示例：

```bash
curl http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"demo-client","version":"1.0.0"}}}'
```

列出工具：

```bash
curl http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}'
```

调用搜索工具：

```bash
curl http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"search_docs","arguments":{"query":"kafka consumer","locale":"zh","limit":5}}}'
```

如果 MCP 客户端支持远程 HTTP MCP，可以将服务地址配置为：

```text
http://your-host/mcp
```

### MCP 安全与限流

为了避免恶意流量和并发搜索把服务器拖垮，MCP、搜索、统计、llms 导出都加了服务端保护：

- 按客户端 IP 固定窗口限流（各接口独立限流桶）
- 搜索任务全局并发上限
- 搜索索引由所有语言路径共享，合并并发刷新请求
- JSON 请求体读取带体积上限（先看 Content-Length，再流式二次校验）
- 图片/音视频 Referer/Origin 防盗链
- 可选 Bearer Token 鉴权

支持的环境变量：

| 变量 | 说明 | 默认值 |
| --- | --- | --- |
| `MCP_AUTH_TOKEN` | 设置后，调用 `/mcp` 必须带 `Authorization: Bearer <token>`；站点对外提供服务时应设置 | 空 |
| `TRUSTED_PROXY_HOPS` | 可信反代层数，决定从 `X-Forwarded-For` 右侧第几段取客户端 IP；直连公网应设 `0` | `1` |
| `ALLOWED_HOTLINK_ORIGINS` | 允许外站引用图片的来源，逗号分隔（可写完整 origin 或裸 host）；同源始终放行，无 Referer/Origin 的直接访问也放行 | 空 |
| `MCP_RATE_LIMIT_WINDOW_MS` | MCP 限流窗口 | `60000` |
| `MCP_RATE_LIMIT_MAX_REQUESTS` | 每个 IP 在窗口内最大 MCP 请求数 | `30` |
| `SEARCH_RATE_LIMIT_WINDOW_MS` | 普通搜索接口限流窗口 | `60000` |
| `SEARCH_RATE_LIMIT_MAX_REQUESTS` | 每个 IP 在窗口内最大搜索请求数 | `90` |
| `SEARCH_MAX_CONCURRENT_REQUESTS` | 搜索最大并发数 | `4` |
| `SEARCH_INDEX_TTL_MS` | 搜索索引重新校验间隔（毫秒） | `300000` |
| `SEARCH_IDLE_CLOSE_MS` | 搜索库空闲关闭时间（毫秒），0 表示保持打开 | `0` |
| `DOCS_API_RATE_LIMIT_WINDOW_MS` | `/api/catalog`、`/api/content`、`/api/markdown` 和 Markdown 下载共享限流窗口 | `60000` |
| `DOCS_API_RATE_LIMIT_MAX_REQUESTS` | 每 IP 每窗口最大文档接口请求数 | `60` |
| `DOCS_MAX_CONCURRENT_READS` | 文档读取全局并发上限 | `4` |
| `STATS_RATE_LIMIT_WINDOW_MS` | 统计接口限流窗口 | `60000` |
| `STATS_RATE_LIMIT_MAX_REQUESTS` | 每个 IP 在窗口内最大统计请求数 | `120` |
| `LLM_RATE_LIMIT_WINDOW_MS` | `llms.txt` / `llms-full.txt` 共享限流窗口 | `60000` |
| `LLM_RATE_LIMIT_MAX_REQUESTS` | 每个 IP 在窗口内最大 llms 导出请求数 | `20` |

站点对外提供服务时，至少设置 `MCP_AUTH_TOKEN`，并按实际反代层数核对 `TRUSTED_PROXY_HOPS`（配错会让按 IP 限流失效）。更大流量的攻击需要在部署侧的 CDN/WAF 处理，本项目代码不覆盖这一层。

## 应用层安全加固

本项目代码内置的防护，按入口收敛如下：

| 位置 | 措施 |
| --- | --- |
| `next.config.ts` | CSP / HSTS / X-Frame-Options / nosniff / Referrer-Policy / Permissions-Policy、`poweredByHeader: false`、静态资源长缓存 |
| `src/lib/server-protection.ts` | 按 IP 固定窗口限流（MCP / 搜索 / 统计 / llms 各自独立）、搜索全局并发上限、请求体流式读取上限、从 XFF 右侧取 IP 防伪造、恒定时间 Token 比较 |
| `src/lib/hotlink.ts`、`src/app/api/docs/[...path]/route.ts` | 图片/音视频 Referer/Origin 防盗链；`Origin: null` 与非法 Referer 拦截；403 响应 `no-store` |
| `src/lib/docs-asset.ts` | 路径穿越、扩展名白名单、软链 realpath 边界校验、隐藏目录拒绝、超大文件上限 |
| `src/contracts/docs.ts` | locale、文档路径、搜索上限和响应类型 |
| `src/lib/search.ts`、`src/lib/search-index.ts` | 并发控制、分页排序、DuckDB 参数化查询和增量索引刷新 |
| `src/app/llms.txt`、`src/app/llms-full.txt` | 全量导出接口按 IP 限流，正文截断上限 |
| `src/app/api/stats/route.ts` | 请求体 4KB 上限、docPath/visitorId 形态校验、去重键哈希化 |

### 本地自检

先 `npm run dev`，然后在本机验证：

```bash
# 1) 外站引用图片应被 403；直接打开（无 Referer）应 200
curl -s -o /dev/null -w '%{http_code}\n' -H 'Referer: https://evil.example.com/' \
  http://localhost:3000/docs/maomi_framework/images/1708249302076.png
curl -s -o /dev/null -w '%{http_code}\n' \
  http://localhost:3000/docs/maomi_framework/images/1708249302076.png

# 2) 非法 locale 回退 zh（200），超长 query 被 400 拒绝
curl -s -o /dev/null -w '%{http_code}\n' 'http://localhost:3000/api/search?q=test&locale=aaaaaaaaaaaaaaaaaaaa'
curl -s -o /dev/null -w '%{http_code}\n' "http://localhost:3000/api/search?q=$(python -c 'print("a"*500)')"

# 3) 连续请求 llms-full.txt 触发 429，并带 X-RateLimit-* / Retry-After
for i in $(seq 1 25); do curl -s -o /dev/null -w '%{http_code} ' http://localhost:3000/llms-full.txt; done

# 4) 设置 MCP_AUTH_TOKEN 后，不带 Token 调用 /mcp 应 401
MCP_AUTH_TOKEN=test-token npm run dev
curl -s -o /dev/null -w '%{http_code}\n' -X POST http://localhost:3000/mcp \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

> 说明：限流是**单实例内存计数**，多副本部署时每个副本各自计数；带宽型 DDoS 需要上游清洗，应用层配置挡不住。
