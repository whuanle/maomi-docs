"use client";

import { useState, useSyncExternalStore } from "react";
import { ArrowUpRight, Check, Copy, Globe, Plug, Terminal, type LucideIcon } from "lucide-react";
import {
  MCP_PROTOCOL_VERSION, mcpConfig, rpcCommand, rpcExamples, type ClientMode,
} from "@/lib/api-guide";
import { useLocale } from "@/lib/i18n-context";
import styles from "./guide.module.css";

const subscribe = () => () => {};
const browserOrigin = () => window.location.origin;

function McpSection({ origin, needsToken, L }: { origin: string; needsToken: boolean; L: (zh: string, en: string) => string }) {
  const [mode, setMode] = useState<ClientMode>("HTTP");
  const [example, setExample] = useState(0);
  const copy = (label: string) => `${L("复制", "Copy")} ${label}`;
  return (
    <section id="mcp">
      <SectionTitle icon={Plug}>{L("MCP 接入", "MCP Access")}</SectionTitle>
      <div className={styles.setup}>
        <div>
          <p>{L("在 AI 客户端中添加以下 MCP 服务地址，或复制客户端配置。只支持 stdio 的客户端可通过 mcp-remote 连接。", "Add the MCP service address below to your AI client, or copy the client configuration. Clients that only support stdio can connect through mcp-remote.")}</p>
          <div className={styles.address}>
            <span className={styles.post}>POST</span>
            <code>{origin}/mcp</code>
            <CopyButton label={L("MCP 地址", "MCP address")} value={`${origin}/mcp`} L={L} />
          </div>
          <p>
            {needsToken
              ? <>{L("本站已启用 Bearer 鉴权。把配置和请求中的", "This site requires Bearer auth. Replace")} <code>&lt;YOUR_TOKEN&gt;</code> {L("替换为你的令牌。", "in the configuration and requests with your token.")}</>
              : L("本站 MCP 服务无需令牌，可直接连接。", "The MCP service on this site needs no token; connect directly.")}
          </p>
          <a href="/mcp" target="_blank" rel="noreferrer" className={styles.service}>
            {L("查看服务信息", "View service info")} <ArrowUpRight size={15} />
          </a>
          <span className={styles.version}>{L("协议版本", "Protocol version")} {MCP_PROTOCOL_VERSION}</span>
        </div>
        <CodeSample text={mcpConfig(origin, mode, needsToken)} label={L("MCP 客户端配置", "MCP client configuration")} L={L}>
          <div className={styles.modes} role="group" aria-label={L("客户端连接方式", "Client connection mode")}>
            {(["HTTP", "stdio"] as const).map((type) => (
              <button key={type} type="button" aria-pressed={mode === type} onClick={() => setMode(type)}>{type}</button>
            ))}
          </div>
        </CodeSample>
      </div>
      <h3>{L("可用工具", "Available tools")}</h3>
      <dl className={styles.tools}>
        {tools(L).map(([name, description]) => (
          <div key={name}><dt><code>{name}</code></dt><dd>{description}</dd></div>
        ))}
      </dl>
      <details>
        <summary>{L("JSON-RPC 调用示例", "JSON-RPC call examples")}</summary>
        <p>{L("向 /mcp 发送单个 JSON-RPC 2.0 请求。选择下面的示例，在 Bash 中执行。", "Send a single JSON-RPC 2.0 request to /mcp. Pick an example below and run it in Bash.")}</p>
        <CodeSample text={rpcCommand(origin, example, needsToken)} label={L("curl 命令", "curl command")} L={L}>
          <select aria-label={L("选择调用示例", "Choose a call example")} value={example} onChange={(event) => setExample(Number(event.target.value))}>
            {rpcExamples.map(({ label, labelEn }, index) => <option value={index} key={label}>{L(label, labelEn)}</option>)}
          </select>
        </CodeSample>
      </details>
      <details>
        <summary>{L("AI 助手提示词", "AI assistant prompt")}</summary>
        <CodeSample text={prompt(L)} label={L("提示词", "Prompt")} L={L} />
      </details>
    </section>
  );
}

function tools(L: (zh: string, en: string) => string): Array<[string, string]> {
  return [
    ["list_modules", L("列出模块和文档路径，可传 locale，默认 zh。", "List modules and document paths. Accepts locale; defaults to zh.")],
    ["search_docs", L("用 query 搜索文档。limit 可设为 1–20，默认 8，支持 locale。", "Search documents with query. limit accepts 1–20 (default 8); locale supported.")],
    ["get_doc", L("用 path 或 moduleId 和 slug 读取正文，支持 locale。", "Read document content with path, or moduleId and slug; locale supported.")],
  ];
}

function prompt(L: (zh: string, en: string) => string) {
  return L(
    `使用 maomi-docs MCP 服务查询本站技术文档。
先用 search_docs 搜索关键词，或用 list_modules 浏览目录。
从结果中取得 path 后，用 get_doc 读取正文。回答时引用文档链接，并以工具返回的内容为准。`,
    `Use the maomi-docs MCP service to query technical documentation on this site.
Start with search_docs to search keywords, or list_modules to browse the catalog.
Take a path from the results and read the content with get_doc. Cite document links in your answers and treat the tool output as the source of truth.`,
  );
}

function endpoints(L: (zh: string, en: string) => string, locale: string): Array<[string, string, string]> {
  const lang = locale === "en" ? "en" : "zh";
  const llmsBase = lang === "en" ? "/en/llms.txt" : "/llms.txt";
  const llmsFull = lang === "en" ? "/en/llms-full.txt" : "/llms-full.txt";
  return [
    [L("文档目录", "Catalog"), `/api/catalog?locale=${lang}`, L("返回模块、标题和文档路径。每个模块最多 100 篇，总计最多 500 篇。", "Returns modules, titles and document paths. Up to 100 docs per module, 500 in total.")],
    [L("站内搜索", "Search"), `/api/search?q=kafka&locale=${lang}&offset=0`, L("q 最长 200 个字符。每页最多 20 篇，按已收到的篇数设置 offset，total 为匹配总数。", "q accepts up to 200 characters. Up to 20 results per page; set offset to the number already received, total is the match count.")],
    [L("读取正文", "Read content"), `/api/content?path=/${lang}/istio/1.start`, L("使用目录或搜索结果中的 path。返回 Markdown 正文，最多 30,000 个字符。", "Use a path from the catalog or search results. Returns Markdown content, up to 30,000 characters.")],
    [L("按模块读取", "Read by module"), `/api/content?moduleId=istio&slug=1.start&locale=${lang}`, L("也可分别传入模块名和文档路径，slug 不带 .md 后缀。", "Alternatively pass moduleId and slug separately; slug has no .md suffix.")],
    [L("文档索引", "Docs index"), llmsBase, L("导出适合 AI 阅读的模块、标题、摘要和链接清单。", "Exports an AI-friendly list of modules, titles, summaries and links.")],
    [L("全文导出", "Full-text export"), llmsFull, L("按模块导出 Markdown 正文，每篇最多 20,000 个字符。", "Exports Markdown content by module, up to 20,000 characters per document.")],
  ];
}

function CopyButton({ value, label, L }: { value: string; label: string; L: (zh: string, en: string) => string }) {
  const [status, setStatus] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus(L("已复制", "Copied"));
    } catch {
      setStatus(L("请手动复制", "Copy manually"));
    }
    window.setTimeout(() => setStatus(""), 1800);
  }
  return (
    <button type="button" className={styles.copy} onClick={copy} title={`${L("复制", "Copy")} ${label}`} aria-label={`${L("复制", "Copy")} ${label}`}>
      {status ? <Check size={16} /> : <Copy size={15} />}
      <span aria-live="polite">{status}</span>
    </button>
  );
}

function SectionTitle({ icon: Icon, children }: { icon: LucideIcon; children: string }) {
  return <h2><Icon aria-hidden size={21} />{children}</h2>;
}

function CodeSample({ text, label, L, children }: {
  text: string;
  label: string;
  L: (zh: string, en: string) => string;
  children?: React.ReactNode;
}) {
  return (
    <div className={styles.sample}>
      <div className={styles.toolbar}>
        {children ?? label}
        <CopyButton label={label} value={text} L={L} />
      </div>
      <pre tabIndex={0}><code>{text}</code></pre>
    </div>
  );
}

function RestSection({ origin, L, locale }: { origin: string; L: (zh: string, en: string) => string; locale: string }) {
  return (
    <section id="rest">
      <SectionTitle icon={Terminal}>{L("REST API 与文本导出", "REST API and text exports")}</SectionTitle>
      <p>{L("点击地址查看实际响应。示例使用本站的 Istio 和 Kafka 文档，其他站点可从目录中选择自己的文档路径。", "Click an address to see the real response. Examples use the Istio and Kafka docs on this site; other deployments can pick their own paths from the catalog.")}</p>
      <div className={styles.endpoints}>
        {endpoints(L, locale).map(([name, path, description]) => (
          <div key={path}>
            <strong>{name}</strong>
            <div>
              <a href={path} target="_blank" rel="noreferrer">
                <span className={styles.get}>GET</span>
                <code>{origin}{path}</code>
                <ArrowUpRight size={15} />
              </a>
              <p>{description}</p>
            </div>
            <CopyButton label={`${name} ${L("地址", "URL")}`} value={origin + path} L={L} />
          </div>
        ))}
      </div>
      <details>
        <summary>{L("JSON 响应字段", "JSON response fields")}</summary>
        <p>{L("目录返回 locale、modules 和 truncated。每个模块包含 id、title、description、docCount 和 docs，文档条目包含 title 和 path。", "The catalog returns locale, modules and truncated. Each module has id, title, description, docCount and docs; each entry has title and path.")}</p>
        <p>{L("搜索返回 total 和 results，每条结果包含 title、path、module 和 snippet。", "Search returns total and results; each result has title, path, module and snippet.")}</p>
        <p>{L("正文返回 title、path、module、moduleId、locale、fileName、content 和 truncated。目录或正文超出限制时，truncated 为 true。", "Content returns title, path, module, moduleId, locale, fileName, content and truncated. truncated becomes true when the catalog or content exceeds the limits.")}</p>
      </details>
    </section>
  );
}

function Reference({ L }: { L: (zh: string, en: string) => string }) {
  const limits = [
    ["MCP_RATE_LIMIT", L("MCP POST", "MCP POST"), 30],
    ["DOCS_API_RATE_LIMIT", L("目录和正文共享", "shared by catalog and content"), 60],
    ["SEARCH_RATE_LIMIT", L("站内搜索", "site search"), 90],
    ["LLM_RATE_LIMIT", L("两种文本导出共享", "shared by both text exports"), 20],
  ];
  return (
    <section id="limits">
      <h2>{L("鉴权与请求限制", "Auth and rate limits")}</h2>
      <p>{L("设置", "After setting")} <code>MCP_AUTH_TOKEN</code>{L("后，POST /mcp 需要", ", POST /mcp requires")} <code>Authorization: Bearer &lt;token&gt;</code>{L("。", ".")} {L("GET /mcp 提供公开的服务信息。上述 REST 和文本接口不使用 MCP 令牌。", "GET /mcp serves public service info. The REST and text endpoints above do not use the MCP token.")}</p>
      <p>{L("每个实例按客户端 IP 计数。响应头 X-RateLimit-Limit、X-RateLimit-Remaining 和 X-RateLimit-Reset 分别表示窗口限额、剩余次数和重置时间戳（秒）。遇到 429 时，按 Retry-After 指定的秒数等待后重试。", "Each instance counts per client IP. The X-RateLimit-Limit, X-RateLimit-Remaining and X-RateLimit-Reset headers give the window quota, remaining calls and reset timestamp (seconds). On 429, wait for the seconds given by Retry-After and retry.")}</p>
      <details>
        <summary>{L("部署参数与默认值", "Deployment parameters and defaults")}</summary>
        <ul>
          {limits.map(([prefix, name, value]) => (
            <li key={prefix}>{L("，默认每分钟", " — default ")}{value}{L(" 次。", " per minute.")} <code>{prefix}_MAX_REQUESTS</code> {L("控制次数，", "controls the count,")} <code>{prefix}_WINDOW_MS</code> {L("默认 60000 毫秒。", "defaults to 60000 ms.")}</li>
          ))}
          <li>{L("搜索与读取的并发上限分别由", "Search and read concurrency caps are controlled by")} <code>SEARCH_MAX_CONCURRENT_REQUESTS</code> {L("和", "and")} <code>DOCS_MAX_CONCURRENT_READS</code>{L("控制，均默认为 4。", ", both defaulting to 4.")}</li>
          <li><code>SEARCH_INDEX_TTL_MS</code> {L("控制索引校验间隔，默认 300000 毫秒。", "controls the index verification interval, defaulting to 300000 ms.")}</li>
          <li><code>TRUSTED_PROXY_HOPS</code> {L("为可信反向代理层数，默认 1，直连时设为 0。", "is the number of trusted reverse-proxy hops, defaulting to 1; set 0 for direct connections.")}</li>
          <li>{L("MCP 请求体上限为 64 KiB，不支持批量请求。", "MCP request bodies are capped at 64 KiB; batch requests are not supported.")}</li>
        </ul>
      </details>
      <details>
        <summary>{L("HTTP 状态码与 JSON-RPC 错误码", "HTTP status codes and JSON-RPC error codes")}</summary>
        <p>{L("HTTP 400 表示参数或请求格式错误，401 表示令牌缺失或无效，404 表示资源不存在，413 表示请求体过大，429 表示请求过多，500 表示内部错误，503 表示服务繁忙。", "HTTP 400 means invalid parameters or request format, 401 a missing or invalid token, 404 a missing resource, 413 an oversized body, 429 too many requests, 500 an internal error and 503 a busy service.")}</p>
        <p>{L("JSON-RPC 的 -32700 表示 JSON 解析失败，-32600 表示请求无效，-32601 表示方法不存在，-32602 表示参数错误或文档不存在，-32603 表示内部错误。", "JSON-RPC -32700 means JSON parse failure, -32600 an invalid request, -32601 an unknown method, -32602 invalid parameters or a missing document, and -32603 an internal error.")}</p>
        <p>{L("本站使用 -32001 表示服务繁忙，-32002 表示触发限流，-32003 表示未授权。", "This site uses -32001 for a busy service, -32002 for rate limiting and -32003 for unauthorized access.")}</p>
      </details>
    </section>
  );
}

export function ApiGuide({ initialOrigin, needsToken }: { initialOrigin: string; needsToken: boolean }) {
  const origin = useSyncExternalStore(subscribe, browserOrigin, () => initialOrigin);
  const locale = useLocale();
  const L = (zh: string, en: string) => (locale === "en" ? en : zh);
  return (
    <main className={styles.guide}>
      <div className={styles.heading}>
        <div>
          <h1>{L("API 与 MCP", "API & MCP")}</h1>
          <p>{L("让 AI 助手或应用搜索本站文档、浏览目录并读取 Markdown 原文。", "Let AI assistants and apps search this site's documents, browse the catalog and read the Markdown source.")}</p>
        </div>
        <div className={styles.address}>
          <Globe size={16} aria-hidden /> Host <code>{origin}</code>
          <CopyButton label="Host" value={origin} L={L} />
        </div>
      </div>
      <McpSection origin={origin} needsToken={needsToken} L={L} />
      <RestSection origin={origin} L={L} locale={locale} />
      <Reference L={L} />
    </main>
  );
}
