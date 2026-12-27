import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, mock, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

// docs 是运行时挂载的独立目录，测试不依赖本机的文档或其版本。
let search: typeof import("../src/lib/search");
const originalStatsDir = process.env.STATS_DIR;
const originalTtl = process.env.SEARCH_INDEX_TTL_MS;
let root: string;

before(async () => {
  root = await mkdtemp(join(tmpdir(), "maomi-search-"));
  const dir = join(root, "docs", "zh", "mq");
  await mkdir(dir, { recursive: true });
  await writeFile(join(root, "docs/zh/map.json"), JSON.stringify([{ directory: "mq", title: "Maomi.MQ" }]));
  await writeFile(join(dir, "map.json"), JSON.stringify([
    { title: "消费者模式", children: [{ file: "retry.md", title: "重试" }] },
    { file: "intro.md", title: "入门" },
  ]));
  await writeFile(join(dir, "retry.md"), [
    "---", "title: 消息重试", "private: hiddenMetadata", "---",
    "# 消息重试", "C# 接口 `IConsumer<TEvent>`", "参考 [队列指南](hiddenTarget.md)",
    '<div class="nsh-example" id="hiddenDemo">',
    '<iframe src="/hiddenDemo.html" title="重试演示"></iframe>', '</div>',
    '<a href="/hiddenDemo.html" target="_blank">独立打开</a>',
    "---", "## 失败处理", "使用 kube-apiserver", "---",
    "```csharp", "builder.Services.AddMaomiMQ();", "string queue_name;", "```",
  ].join("\n"));
  await writeFile(join(dir, "intro.md"), "消息重试简介 " + "入门".repeat(80) + " 失败处理的详细说明 abc bcd");
  await writeFile(join(dir, "draft.md"), "unlistedDraft");
  mock.method(process, "cwd", () => root);
  process.env.STATS_DIR = join(root, "data");
  search = await import("../src/lib/search");
});

after(async () => {
  const { closeSearchIndex } = await import("../src/lib/search-index");
  await closeSearchIndex();
  const { closeStats } = await import("../src/lib/analytics/store");
  await closeStats();
  mock.restoreAll();
  if (originalStatsDir === undefined) delete process.env.STATS_DIR;
  else process.env.STATS_DIR = originalStatsDir;
  if (originalTtl === undefined) delete process.env.SEARCH_INDEX_TTL_MS;
  else process.env.SEARCH_INDEX_TTL_MS = originalTtl;
  if (root) await rm(root, { recursive: true, force: true });
});

test("保留代码、技术符号、链接文字和分隔线之间的正文", async () => {
  for (const query of ["C#", "IConsumer<TEvent>", "队列指南", "独立打开", "kube-apiserver", "builder.Services.AddMaomiMQ", "queue_name"]) {
    const results = await search.searchDocs({ query });
    assert.equal(results[0]?.path, "/zh/mq/retry", query);
    assert.ok(results[0].snippet.includes(query), query);
  }
});

test("不收录元数据、链接地址和未发布文件", async () => {
  for (const query of ["hiddenMetadata", "hiddenTarget", "hiddenDemo", "iframe", "nsh-example", "unlistedDraft", "  "]) {
    assert.deepEqual(await search.searchDocs({ query }), [], query);
  }
});

test("模块、目录和标题可组合查询，优先返回标题及小节命中", async () => {
  for (const query of ["maomi.mq重试", "Maomi MQ 重试", "消费者模式", "消息重试", "失败处理"]) {
    const results = await search.searchDocs({ query });
    assert.equal(results[0]?.title, "消息重试", query);
  }
  assert.deepEqual(await search.searchDocs({ query: "Maomi.MQ 不存在的关键词" }), []);
  const results = await search.searchDocs({ query: "Maomi.MQ 失败处理" });
  assert.ok(results.find((item) => item.title === "入门")?.snippet.includes("失败处理"));
});

test("翻页保持总数和顺序，MCP 仍返回限长数组", async () => {
  const query = "Maomi.MQ";
  const first = await search.searchDocs({ query, limit: 1 });
  const second = await search.searchDocsPage({ query, limit: 1, offset: 1 });
  assert.equal(second.total, 2);
  assert.equal(first.length, 1);
  assert.equal(second.results.length, 1);
  assert.deepEqual([...first, ...second.results], await search.searchDocs({ query }));
});

test("支持单字查询及字面量符号，二元组存在但不连续时不误报", async () => {
  assert.equal((await search.searchDocs({ query: "重" })).length, 2);
  assert.equal((await search.searchDocs({ query: "#" })).length, 1);
  assert.deepEqual(await search.searchDocs({ query: "abcd" }), []);
  assert.deepEqual(await search.searchDocs({ query: "%%" }), []);
});

test("模块下架后，旧链接、附件和热缓存搜索同时失效", async () => {
  const { getModuleContent } = await import("../src/lib/docs");
  const { resolveDocAsset } = await import("../src/lib/docs-asset");
  const catalog = join(root, "docs/zh/map.json");
  await mkdir(join(root, "docs/zh/images"), { recursive: true });
  await writeFile(join(root, "docs/zh/images/logo.png"), "shared");
  await writeFile(join(root, "docs/zh/mq/chart.png"), "chart");
  assert.equal((await search.searchDocs({ query: "C#" })).length, 1);
  assert.equal((await resolveDocAsset(["zh", "mq", "retry.md"])).status, "ok");
  await writeFile(catalog, "[]");
  try {
    assert.equal(await getModuleContent("mq", "zh"), null);
    assert.deepEqual(await search.searchDocs({ query: "C#" }), []);
    // 模块下架后语言树里的文件与附件立即失效，共享图片不受影响。
    assert.equal((await resolveDocAsset(["zh", "mq", "retry.md"])).status, "not_found");
    assert.equal((await resolveDocAsset(["zh", "mq", "chart.png"])).status, "not_found");
    assert.equal((await resolveDocAsset(["zh", "images", "logo.png"])).status, "ok");
  } finally {
    await writeFile(catalog, JSON.stringify([{ directory: "mq", title: "Maomi.MQ" }]));
  }
});

test("DuckDB 索引可重开，过期后并发查询使用更新后的同一份文档", async () => {
  const { closeSearchIndex } = await import("../src/lib/search-index");
  await closeSearchIndex();
  const { closeStats } = await import("../src/lib/analytics/store");
  const { runWithReader } = await import("../src/lib/analytics/duckdb");
  await closeStats();
  await runWithReader(async (conn) => {
    const rows = await conn.runAndReadAll("SELECT list_sort(doc_ids) FROM search_grams WHERE gram = '重试'");
    assert.deepEqual(rows.getRowsJson(), [[[0, 1]]]);
  });
  process.env.SEARCH_INDEX_TTL_MS = "10";
  assert.equal((await search.searchDocs({ query: "详细说明" })).length, 1);
  await writeFile(join(root, "docs/zh/mq/intro.md"), "更新后的章节");
  await delay(20);
  // 索引按完整路径（含语言前缀）收录：zh 命中，en 语料没有该模块时返回空，不再把 zh 文档改写成 en 地址。
  const results = await Promise.all(["zh", "en", "zh", "zh"].map((locale) =>
    search.searchDocs({ query: "更新后的章节", locale })));
  assert.equal(results[0][0].path, "/zh/mq/intro");
  assert.deepEqual(results[1], []);
  assert.deepEqual(await search.searchDocs({ query: "详细说明" }), []);
});
