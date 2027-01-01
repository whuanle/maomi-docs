import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, mock, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { NextRequest } from "next/server";

let root: string;
let dir: string;
const previous = { ...process.env };
const reads = mock.method(fs, "readFile");
const markdownReads = () => reads.mock.calls.filter(({ arguments: [file] }) => String(file).endsWith(".md")).length;
const query = (q: string) => new NextRequest("http://localhost/api/search?q=" + encodeURIComponent(q));
const tool = (name: string, args: Record<string, unknown>) => new NextRequest("http://localhost/mcp", {
  method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
});

before(async () => {
  root = await fs.mkdtemp(join(tmpdir(), "maomi-runtime-"));
  dir = join(root, "docs", "zh", "book");
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(join(root, "docs/zh/map.json"), '[{"directory":"book","title":"Guide"}]');
  await fs.writeFile(join(dir, "map.json"), JSON.stringify([
    { file: "first.md", title: "一" }, { file: "second.md", title: "二" },
  ]));
  await fs.writeFile(join(dir, "first.md"), "---\ntitle: 开始\nprivate: secret\n---\nshared alpha");
  await fs.writeFile(join(dir, "second.md"), "shared bravo");
  mock.method(process, "cwd", () => root);
  process.env.STATS_DIR = join(root, "data");
  process.env.SEARCH_MAX_CONCURRENT_REQUESTS = "4";
  process.env.DOCS_MAX_CONCURRENT_READS = "4";
  process.env.SEARCH_INDEX_TTL_MS = "5";
  delete process.env.MCP_AUTH_TOKEN;
});

after(async () => {
  const { closeSearchIndex } = await import("../src/lib/search-index");
  const { closeStats } = await import("../src/lib/analytics/store");
  await Promise.all([closeSearchIndex(), closeStats()]);
  mock.restoreAll();
  for (const key of ["STATS_DIR", "SEARCH_INDEX_TTL_MS", "SEARCH_IDLE_CLOSE_MS", "MCP_AUTH_TOKEN",
    "SEARCH_MAX_CONCURRENT_REQUESTS", "DOCS_MAX_CONCURRENT_READS"]) {
    if (previous[key] === undefined) delete process.env[key];
    else process.env[key] = previous[key];
  }
  await fs.rm(root, { recursive: true, force: true });
});

test("单篇只读取一份原文，目录跨入口复用元数据且不加载原生库", async () => {
  const { GET: content } = await import("../src/app/api/content/route");
  const { GET: catalog } = await import("../src/app/api/catalog/route");
  const { POST } = await import("../src/app/mcp/route");
  reads.mock.resetCalls();
  const path = "/zh/book/first";
  const result = await content(new NextRequest("http://localhost/api/content?path=" + path));
  const doc = await result.json();
  assert.equal(doc.title, "开始");
  assert.equal(doc.content, "shared alpha");
  assert.equal(markdownReads(), 1);
  const listing = await (await catalog(new NextRequest("http://localhost/api/catalog"))).json();
  assert.equal(listing.modules[0].docCount, 2);
  assert.equal(markdownReads(), 2);
  reads.mock.resetCalls();
  const listRpc = await (await POST(tool("list_modules", {}))).json();
  assert.deepEqual(listRpc.result.structuredContent, listing);
  assert.equal(markdownReads(), 0);
  assert.deepEqual((await (await POST(tool("get_doc", { path }))).json()).result.structuredContent, doc);
  assert.equal(markdownReads(), 1);
  assert.equal((await POST(tool("get_doc", { path: "/zh/book/../first" }))).status, 404);
  assert.ok(!Object.keys(require.cache).some((file) => file.includes("duckdb") && file.endsWith(".node")));
});

test("授权声明覆盖 AI 接口、导出和 Markdown 下载，修改配置使旧缓存失效", async () => {
  const { GET: raw } = await import("../src/app/api/docs/[...path]/route");
  const { GET: content } = await import("../src/app/api/content/route");
  const { POST } = await import("../src/app/mcp/route");
  const { handleLlmsIndex, handleLlmsFull } = await import("../src/lib/llms-render");
  const config = join(root, "config/site.json");
  await fs.mkdir(join(root, "config"), { recursive: true });
  const license = { name: "Example License", url: "https://example.org/license" };
  const write = (documentLicense: object) => fs.writeFile(config, JSON.stringify({
    author: "Ada", url: "https://docs.example.org/", documentLicense,
  }));
  const path = "/zh/book/first";
  const request = (tag = "") => new NextRequest("http://localhost/llms.txt", {
    headers: { "If-None-Match": tag, "If-Modified-Since": "Fri, 01 Jan 2100 00:00:00 GMT" },
  });
  const download = (tag = "") => raw(request(tag), { params: Promise.resolve({ path: ["zh", "book", "first.md"] }) });
  try {
    await write(license);
    const doc = await (await content(new NextRequest("http://localhost/api/content?path=" + path))).json();
    assert.deepEqual(doc.license, license);
    assert.equal(doc.author, "Ada");
    assert.equal(doc.content, "shared alpha");
    const rpc = await (await POST(tool("get_doc", { path }))).json();
    assert.deepEqual(rpc.result.structuredContent, doc);
    const index = await handleLlmsIndex(request(), "zh", "book");
    const tag = index.headers.get("etag")!;
    for (const response of [index, await handleLlmsIndex(request(), "zh"), await handleLlmsFull(request(), "zh")]) {
      assert.match(await response.text(), /作者：Ada  \n授权协议：Example License/);
    }
    const file = await download();
    const fileTag = file.headers.get("etag")!;
    assert.match(file.headers.get("link")!, /rel="canonical".*rel="license"/);
    assert.ok((await file.text()).endsWith("授权协议：Example License <https://example.org/license>\n"));
    assert.equal((await download(fileTag)).status, 304);
    await write({ ...license, enabled: false });
    const changed = await handleLlmsIndex(request(tag), "zh", "book");
    assert.equal(changed.status, 200);
    assert.doesNotMatch(await changed.text(), /授权协议/);
    assert.equal(await (await download(fileTag)).text(), await fs.readFile(join(dir, "first.md"), "utf8"));
    await write({ name: "No link", url: "javascript:alert(1)" });
    const { getSiteConfig } = await import("../src/lib/site-config");
    assert.deepEqual((await getSiteConfig()).documentLicense, { name: "No link" });
  } finally {
    await fs.rm(config, { force: true });
  }
});

test("按需复制只读取已发布页面，长文不截断，遵守配置并按 IP 限流", async () => {
  const { GET } = await import("../src/app/api/markdown/route");
  const { GET: raw } = await import("../src/app/api/docs/[...path]/route");
  const config = join(root, "config/site.json");
  await fs.mkdir(join(root, "config"), { recursive: true });
  const file = join(dir, "first.md");
  const original = await fs.readFile(file, "utf8");
  const source = original + "x".repeat(31000) + "END";
  const path = "/zh/book/first";
  const ip = "192.0.2.77";
  const copy = (page: string, client = ip) => GET(new NextRequest(
    "https://example.org/api/markdown?" + new URLSearchParams({ path: page }),
    { headers: { "x-forwarded-for": client } },
  ));
  try {
    await fs.writeFile(file, source);
    await fs.writeFile(config, JSON.stringify({ author: "Ada", documentLicense: { name: "Test" } }));
    assert.equal((await copy("/zh/book/../first")).status, 400);
    assert.equal((await copy("/zh/book/first.md")).status, 404);
    assert.equal((await copy("/zh/book/unpublished")).status, 404);
    assert.equal((await copy("/en/book/first")).status, 404);
    const response = await copy(path);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.match(response.headers.get("content-type")!, /^text\/markdown/);
    assert.equal(await response.text(), source + "\n\n---\n\n作者：Ada  \n文档链接：<https://example.org/zh/book/first>  \n授权协议：Test\n");
    await fs.writeFile(config, '{"copyMarkdownAttribution":false}');
    const second = await copy(path);
    assert.equal(await second.text(), source);
    const remaining = Number(second.headers.get("x-ratelimit-remaining"));
    for (let i = 0; i < remaining; i++) await copy("");
    assert.equal((await copy(path)).status, 429);
    assert.equal((await raw(new NextRequest("https://example.org/docs/zh/book/first.md", {
      headers: { "x-forwarded-for": ip },
    }), { params: Promise.resolve({ path: ["zh", "book", "first.md"] }) })).status, 429);
    assert.equal((await copy(path, "192.0.2.78")).status, 200);
  } finally {
    await fs.writeFile(file, original);
    await fs.rm(config, { force: true });
  }
});

test("REST 与 MCP 的空查询、超长查询和搜索结果兼容", async () => {
  const { GET } = await import("../src/app/api/search/route");
  const { POST } = await import("../src/app/mcp/route");
  assert.deepEqual(await (await GET(query(""))).json(), { results: [], total: 0 });
  assert.equal((await POST(tool("search_docs", {}))).status, 400);
  const long = "a".repeat(201);
  assert.equal((await GET(query(long))).status, 400);
  assert.equal((await POST(tool("search_docs", { query: long }))).status, 400);
  const result = await (await GET(query("shared"))).json();
  const rpc = await (await POST(tool("search_docs", { query: "shared" }))).json();
  assert.equal(result.total, 2);
  assert.deepEqual(rpc.result.structuredContent.results, result.results);
});

test("两个协议共享并发额度，保留各自的繁忙响应", async () => {
  const { runDocReadTask, runSearchTask } = await import("../src/lib/server-protection");
  const { GET } = await import("../src/app/api/search/route");
  const { POST } = await import("../src/app/mcp/route");
  const { GET: content } = await import("../src/app/api/content/route");
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const active = Array.from({ length: 4 }, () => [
    runSearchTask(() => gate), runDocReadTask(() => gate),
  ]).flat();
  try {
    const search = await GET(query("shared"));
    assert.equal(search.status, 503);
    assert.equal((await search.json()).error, "server_busy");
    const read = await content(new NextRequest("http://localhost/api/content?path=/zh/book/first"));
    assert.equal(read.status, 503);
    for (const [name, args] of [["list_modules", {}], ["search_docs", { query: "shared" }]] as const) {
      const response = await POST(tool(name, args));
      assert.equal(response.status, 503);
      assert.equal((await response.json()).error.code, -32001);
    }
  } finally {
    release();
    await Promise.all(active);
  }
});

test("无变动不读正文，同大小替换只读一篇，重排、删除和改名同步更新倒排表", async () => {
  const { searchDocs } = await import("../src/lib/search");
  const { listCatalog } = await import("../src/lib/docs-api");
  const { closeSearchIndex } = await import("../src/lib/search-index");
  const paths = async (query = "shared") => (await searchDocs({ query })).map((d) => d.path);
  await paths();
  await closeSearchIndex();
  reads.mock.resetCalls();
  assert.deepEqual(await paths(), ["/zh/book/first", "/zh/book/second"]);
  assert.equal(markdownReads(), 0);
  await delay(15);
  await fs.writeFile(join(dir, "second.md"), "shared gamma");
  reads.mock.resetCalls();
  assert.deepEqual(await paths("gamma"), ["/zh/book/second"]);
  assert.equal(markdownReads(), 1);
  assert.deepEqual(await paths("bravo"), []);
  await fs.writeFile(join(dir, "map.json"), '[{"file":"second.md","title":"二"},{"file":"first.md","title":"一"}]');
  await delay(15);
  reads.mock.resetCalls();
  assert.deepEqual(await paths(), ["/zh/book/second", "/zh/book/first"]);
  assert.equal(markdownReads(), 0);
  await fs.rename(join(dir, "second.md"), join(dir, "third.md"));
  await fs.writeFile(join(dir, "map.json"), '[{"file":"third.md","title":"新标题"}]');
  await delay(15);
  assert.deepEqual(await paths(), ["/zh/book/third"]);
  assert.deepEqual(await paths("alpha"), []);
  assert.deepEqual(await paths("新标题"), ["/zh/book/third"]);
  assert.equal((await listCatalog("zh")).modules[0].docs[0].title, "新标题");
});

test("中途取消搜索不影响并发等待同一刷新的请求", async () => {
  const { searchDocs } = await import("../src/lib/search");
  const { closeSearchIndex } = await import("../src/lib/search-index");
  await closeSearchIndex();
  const controller = new AbortController();
  // 在刷新读取根目录表时取消第一个调用，避免靠机器速度猜测取消时机。
  const original = fs.readFile;
  const intercept = mock.method(fs, "readFile", async (...args: Parameters<typeof fs.readFile>) => {
    if (String(args[0]) === join(root, "docs/zh/map.json")) controller.abort();
    return original(...args);
  });
  try {
    const cancelled = searchDocs({ query: "shared", signal: controller.signal });
    const other = searchDocs({ query: "shared" });
    await assert.rejects(cancelled, { name: "AbortError" });
    assert.ok((await other).length);
  } finally {
    intercept.mock.restore();
  }
});

test("搜索缓存闲时释放，统计和搜索保持同一个全局实例", async () => {
  const { searchDocs } = await import("../src/lib/search");
  const { closeSearchIndex } = await import("../src/lib/search-index");
  process.env.SEARCH_IDLE_CLOSE_MS = "20";
  const request = () => searchDocs({ query: "shared" });
  const [before, , after] = await Promise.all([request(), closeSearchIndex(), request()]);
  assert.ok(before.length);
  assert.deepEqual(after, before);
  await delay(80);
  const { getAnalyticsHandle } = await import("../src/lib/analytics/duckdb");
  const shared = await getAnalyticsHandle();
  assert.equal(shared.dbPath, join(root, "data", "stats.duckdb"));
  assert.deepEqual(await request(), before);
  assert.equal(await getAnalyticsHandle(), shared);
  assert.deepEqual((await fs.readdir(join(root, "data"))).filter((name) => name.endsWith(".duckdb")), ["stats.duckdb"]);
});

test("关闭统计前排空缓冲，重复打开保留计数与投票去重", async () => {
  const { closeStats, getStats, recordLike, recordView } = await import("../src/lib/analytics/store");
  const path = "/zh/book/first";
  await recordView(path, "reader");
  await recordLike(path, "voter");
  await Promise.all([closeStats(), closeStats()]);
  assert.deepEqual(await getStats(path), { view: 1, like: 1 });
  assert.deepEqual(await recordLike(path, "voter"), { view: 1, like: 1 });
  await recordView(path, "another");
  await closeStats();
  assert.deepEqual(await getStats(path), { view: 2, like: 1 });
});

test("清除 iframe 的原始回退文本，保留可用的播放器属性", async () => {
  const { rehypeSanitizeHtml } = await import("../src/lib/rehype-sanitize-html");
  const properties = { src: "//player.example.org", srcdoc: "unsafe" };
  const frame = { type: "element", tagName: "iframe", properties, children: [{ type: "text", value: "<span>" }] };
  rehypeSanitizeHtml()({ type: "root", children: [frame] });
  assert.deepEqual(frame.children, []);
  assert.deepEqual(frame.properties, {
    src: "//player.example.org", loading: "lazy", referrerPolicy: "no-referrer",
  });
});

test("llm.txt 按模块列出已发布的 Markdown，缓存和其他项目独立", async () => {
  const { GET } = await import("../src/app/[locale]/[moduleId]/llm.txt/route");
  const { GET: siteIndex } = await import("../src/app/llm.txt/route");
  const manifest = join(dir, "../map.json");
  const original = await fs.readFile(manifest);
  const ui = join(dir, "../nsh__maomiui");
  await fs.mkdir(ui);
  await fs.writeFile(join(ui, "map.json"), JSON.stringify([
    { title: "通用", children: [{ file: "Button.md", title: "Button 按钮" }] },
  ]));
  const button = join(ui, "Button.md");
  await fs.writeFile(button, "# Button 按钮\n\n提交订单。\n\n[在独立窗口中运行](./quick-start.md)");
  await fs.writeFile(join(ui, "draft.md"), "未发布草稿");
  const request = (moduleId: string, etag = "", locale = "zh") => GET(
    new NextRequest(`http://localhost/${locale}/${moduleId}/llm.txt`, { headers: { "If-None-Match": etag } }),
    { params: Promise.resolve({ locale, moduleId }) },
  );
  try {
    await fs.writeFile(manifest, JSON.stringify([
      { directory: "book", title: "Guide" }, { directory: "nsh__maomiui", title: "Maomi UI" },
    ]));
    const first = await request("nsh__maomiui");
    const tag = first.headers.get("etag")!;
    assert.ok(tag);
    assert.match(first.headers.get("content-type")!, /^text\/plain/);
    const index = await first.text();
    assert.match(index, /^# Maomi UI\n\n## 通用\n\n- \[Button 按钮\]\(.*\/docs\/zh\/nsh__maomiui\/Button\.md\): 提交订单。\n$/);
    const site = await siteIndex(new NextRequest("http://localhost/llm.txt"));
    assert.match(await site.text(), /## Guide/);
    assert.notEqual(site.headers.get("etag"), tag);
    await fs.writeFile(manifest, '[{"directory":"nsh__maomiui","title":"Maomi UI"}]');
    assert.equal((await request("nsh__maomiui", tag)).status, 304);
    assert.equal((await request("book", "*")).status, 404);
    assert.equal((await request("nsh__maomiui", "", "xx")).status, 404);
    await fs.writeFile(button, "# Button 按钮\n\n添加操作。");
    const changed = await request("nsh__maomiui", tag);
    assert.equal(changed.status, 200);
    assert.match(await changed.text(), /添加操作/);
  } finally {
    await fs.writeFile(manifest, original);
  }
});

test("模块根与章节 README 分离，AI 目录、原文、缓存随发布内容更新", async () => {
  const { listCatalog, readDoc } = await import("../src/lib/docs-api");
  const { GET } = await import("../src/app/llms.txt/route");
  const { loadDocPage } = await import("../src/lib/docs");
  const saved = await fs.readFile(join(dir, "map.json"));
  try {
    await fs.mkdir(join(dir, "part"));
    await fs.writeFile(join(dir, "part/map.json"), '[{"file":"README.md","title":"导读"}]');
    await fs.writeFile(join(dir, "part/README.md"), "# 章节简介\n\n阅读章节。");
    await fs.writeFile(join(dir, "README.md"), "# 文档说明\n\n这是模块介绍。");
    await fs.writeFile(join(dir, "map.json"), '[{"file":"part","title":"第一章：章节简介"},{"file":"README.md","title":"文档说明"}]');
    const home = await loadDocPage("zh", "book");
    assert.equal(home?.doc?.sourcePath, "/zh/book/README");
    assert.equal(home?.doc?.urlPath, "/zh/book");
    assert.equal((await readDoc({ path: "/zh/book" }))?.markdownUrl.endsWith("/docs/zh/book/README.md"), true);
    const listing = await listCatalog("zh");
    assert.deepEqual(listing.modules[0].docs.map((d) => d.path), ["/zh/book/part/README", "/zh/book"]);
    const request = (etag = "") => new NextRequest("http://localhost/llms.txt", { headers: { "If-None-Match": etag } });
    const first = await GET(request());
    const tag = first.headers.get("etag")!;
    assert.ok(tag);
    assert.match(await first.text(), /章节简介 - Guide/);
    reads.mock.resetCalls();
    assert.equal((await GET(request(tag))).status, 304);
    assert.equal(markdownReads(), 0);
    await fs.writeFile(join(dir, "README.md"), "# 文档说明\n\n更新后的介绍。");
    const changed = await GET(request(tag));
    assert.equal(changed.status, 200);
    assert.match(await changed.text(), /更新后的介绍/);
    assert.notEqual(changed.headers.get("etag"), tag);
  } finally {
    await fs.writeFile(join(dir, "map.json"), saved);
  }
});
