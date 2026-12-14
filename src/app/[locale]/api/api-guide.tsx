"use client";

import { useState, useSyncExternalStore } from "react";
import { ArrowUpRight, Check, Copy, Globe, Plug, Terminal, type LucideIcon } from "lucide-react";
import {
  MCP_PROTOCOL_VERSION, mcpConfig, rpcCommand, rpcExamples, type ClientMode,
} from "@/lib/api-guide";
import styles from "./guide.module.css";

const subscribe = () => () => {};
const browserOrigin = () => window.location.origin;

const endpoints = [
  ["文档目录", "/api/catalog?locale=zh", "返回模块、标题和文档路径。每个模块最多 100 篇，总计最多 500 篇。"],
  ["站内搜索", "/api/search?q=kafka&locale=zh&offset=0", "q 最长 200 个字符。每页最多 20 篇，按已收到的篇数设置 offset，total 为匹配总数。"],
  ["读取正文", "/api/content?path=/zh/istio/1.start", "使用目录或搜索结果中的 path。返回 Markdown 正文，最多 30,000 个字符。"],
  ["按模块读取", "/api/content?moduleId=istio&slug=1.start&locale=zh", "也可分别传入模块名和文档路径，slug 不带 .md 后缀。"],
  ["文档索引", "/llms.txt", "导出适合 AI 阅读的模块、标题、摘要和链接清单。"],
  ["全文导出", "/llms-full.txt", "按模块导出 Markdown 正文，每篇最多 20,000 个字符。"],
];

const tools = [
  ["list_modules", "列出模块和文档路径，可传 locale，默认 zh。"],
  ["search_docs", "用 query 搜索文档。limit 可设为 1–20，默认 8，支持 locale。"],
  ["get_doc", "用 path 或 moduleId 和 slug 读取正文，支持 locale。"],
];

const prompt = `使用 maomi-docs MCP 服务查询本站技术文档。
先用 search_docs 搜索关键词，或用 list_modules 浏览目录。
从结果中取得 path 后，用 get_doc 读取正文。回答时引用文档链接，并以工具返回的内容为准。`;

function CopyButton({ value, label }: { value: string; label: string }) {
  const [status, setStatus] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus("已复制");
    } catch {
      setStatus("请手动复制");
    }
    window.setTimeout(() => setStatus(""), 1800);
  }
  return (
    <button type="button" className={styles.copy} onClick={copy} title={`复制${label}`} aria-label={`复制${label}`}>
      {status === "已复制" ? <Check size={16} /> : <Copy size={15} />}
      <span aria-live="polite">{status}</span>
    </button>
  );
}

function SectionTitle({ icon: Icon, children }: { icon: LucideIcon; children: string }) {
  return <h2><Icon aria-hidden size={21} />{children}</h2>;
}

function CodeSample({ text, label, children }: {
  text: string;
  label: string;
  children?: React.ReactNode;
}) {
  return (
    <div className={styles.sample}>
      <div className={styles.toolbar}>
        {children ?? label}
        <CopyButton label={label} value={text} />
      </div>
      <pre tabIndex={0}><code>{text}</code></pre>
    </div>
  );
}

function McpSection({ origin, needsToken }: { origin: string; needsToken: boolean }) {
  const [mode, setMode] = useState<ClientMode>("HTTP");
  const [example, setExample] = useState(0);
  return (
    <section id="mcp">
      <SectionTitle icon={Plug}>MCP 接入</SectionTitle>
      <div className={styles.setup}>
        <div>
          <p>在 AI 客户端中添加以下 MCP 服务地址，或复制客户端配置。只支持 stdio 的客户端可通过 mcp-remote 连接。</p>
          <div className={styles.address}>
            <span className={styles.post}>POST</span>
            <code>{origin}/mcp</code>
            <CopyButton label="MCP 地址" value={`${origin}/mcp`} />
          </div>
          <p>
            {needsToken
              ? <>本站已启用 Bearer 鉴权。把配置和请求中的 <code>&lt;YOUR_TOKEN&gt;</code> 替换为你的令牌。</>
              : "本站 MCP 服务无需令牌，可直接连接。"}
          </p>
          <a href="/mcp" target="_blank" rel="noreferrer" className={styles.service}>
            查看服务信息 <ArrowUpRight size={15} />
          </a>
          <span className={styles.version}>协议版本 {MCP_PROTOCOL_VERSION}</span>
        </div>
        <CodeSample text={mcpConfig(origin, mode, needsToken)} label="MCP 客户端配置">
          <div className={styles.modes} role="group" aria-label="客户端连接方式">
            {(["HTTP", "stdio"] as const).map((type) => (
              <button key={type} type="button" aria-pressed={mode === type} onClick={() => setMode(type)}>{type}</button>
            ))}
          </div>
        </CodeSample>
      </div>
      <h3>可用工具</h3>
      <dl className={styles.tools}>
        {tools.map(([name, description]) => (
          <div key={name}><dt><code>{name}</code></dt><dd>{description}</dd></div>
        ))}
      </dl>
      <details>
        <summary>JSON-RPC 调用示例</summary>
        <p>向 /mcp 发送单个 JSON-RPC 2.0 请求。选择下面的示例，在 Bash 中执行。</p>
        <CodeSample text={rpcCommand(origin, example, needsToken)} label="curl 命令">
          <select aria-label="选择调用示例" value={example} onChange={(event) => setExample(Number(event.target.value))}>
            {rpcExamples.map(({ label }, index) => <option value={index} key={label}>{label}</option>)}
          </select>
        </CodeSample>
      </details>
      <details>
        <summary>AI 助手提示词</summary>
        <CodeSample text={prompt} label="提示词" />
      </details>
    </section>
  );
}

function RestSection({ origin }: { origin: string }) {
  return (
    <section id="rest">
      <SectionTitle icon={Terminal}>REST API 与文本导出</SectionTitle>
      <p>点击地址查看实际响应。示例使用本站的 Istio 和 Kafka 文档，其他站点可从目录中选择自己的文档路径。</p>
      <div className={styles.endpoints}>
        {endpoints.map(([name, path, description]) => (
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
            <CopyButton label={`${name}地址`} value={origin + path} />
          </div>
        ))}
      </div>
      <details>
        <summary>JSON 响应字段</summary>
        <p>目录返回 locale、modules 和 truncated。每个模块包含 id、title、description、docCount 和 docs，文档条目包含 title 和 path。</p>
        <p>搜索返回 total 和 results，每条结果包含 title、path、module 和 snippet。</p>
        <p>正文返回 title、path、module、moduleId、locale、fileName、content 和 truncated。目录或正文超出限制时，truncated 为 true。</p>
      </details>
    </section>
  );
}

const limits = [
  ["MCP_RATE_LIMIT", "MCP POST", 30],
  ["DOCS_API_RATE_LIMIT", "目录和正文共享", 60],
  ["SEARCH_RATE_LIMIT", "站内搜索", 90],
  ["LLM_RATE_LIMIT", "两种文本导出共享", 20],
];

function Reference() {
  return (
    <section id="limits">
      <h2>鉴权与请求限制</h2>
      <p>设置 <code>MCP_AUTH_TOKEN</code> 后，POST /mcp 需要 <code>Authorization: Bearer &lt;token&gt;</code>。GET /mcp 提供公开的服务信息。上述 REST 和文本接口不使用 MCP 令牌。</p>
      <p>每个实例按客户端 IP 计数。响应头 X-RateLimit-Limit、X-RateLimit-Remaining 和 X-RateLimit-Reset 分别表示窗口限额、剩余次数和重置时间戳（秒）。遇到 429 时，按 Retry-After 指定的秒数等待后重试。</p>
      <details>
        <summary>部署参数与默认值</summary>
        <ul>
          {limits.map(([prefix, name, value]) => (
            <li key={prefix}>{name}，默认每分钟 {value} 次。<code>{prefix}_MAX_REQUESTS</code> 控制次数，<code>{prefix}_WINDOW_MS</code> 默认 60000 毫秒。</li>
          ))}
          <li>搜索与读取的并发上限分别由 <code>SEARCH_MAX_CONCURRENT_REQUESTS</code> 和 <code>DOCS_MAX_CONCURRENT_READS</code> 控制，均默认为 4。</li>
          <li><code>SEARCH_INDEX_TTL_MS</code> 控制索引校验间隔，默认 300000 毫秒。</li>
          <li><code>TRUSTED_PROXY_HOPS</code> 为可信反向代理层数，默认 1，直连时设为 0。</li>
          <li>MCP 请求体上限为 64 KiB，不支持批量请求。</li>
        </ul>
      </details>
      <details>
        <summary>HTTP 状态码与 JSON-RPC 错误码</summary>
        <p>HTTP 400 表示参数或请求格式错误，401 表示令牌缺失或无效，404 表示资源不存在，413 表示请求体过大，429 表示请求过多，500 表示内部错误，503 表示服务繁忙。</p>
        <p>JSON-RPC 的 -32700 表示 JSON 解析失败，-32600 表示请求无效，-32601 表示方法不存在，-32602 表示参数错误或文档不存在，-32603 表示内部错误。</p>
        <p>本站使用 -32001 表示服务繁忙，-32002 表示触发限流，-32003 表示未授权。</p>
      </details>
    </section>
  );
}

export function ApiGuide({ initialOrigin, needsToken }: { initialOrigin: string; needsToken: boolean }) {
  const origin = useSyncExternalStore(subscribe, browserOrigin, () => initialOrigin);
  return (
    <main className={styles.guide}>
      <div className={styles.heading}>
        <div>
          <h1>API 与 MCP</h1>
          <p>让 AI 助手或应用搜索本站文档、浏览目录并读取 Markdown 原文。</p>
        </div>
        <div className={styles.address}>
          <Globe size={16} aria-hidden /> Host <code>{origin}</code>
          <CopyButton label="Host" value={origin} />
        </div>
      </div>
      <McpSection origin={origin} needsToken={needsToken} />
      <RestSection origin={origin} />
      <Reference />
    </main>
  );
}
