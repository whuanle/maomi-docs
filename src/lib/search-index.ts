import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { DuckDBInstance, LIST, VARCHAR, type DuckDBConnection } from "@duckdb/node-api";
import { listModules, publishedDirectories, readDocument, type DocRef, type SidebarNode } from "@/lib/docs";
import { stripFrontmatter } from "@/lib/markdown";

export interface SearchIndexEntry {
  path: string;
  title: string;
  module: string;
  titles: string[];
  categories: string[];
  headings: string[];
  contentText: string;
  contentLower: string;
}

// 页面语言只影响 URL 前缀。REST 与 MCP 共用一份索引和同一个刷新任务。
interface SearchRuntime {
  database?: Promise<DuckDBInstance>;
  refresh?: Promise<void>;
  expiresAt: number;
  active: number;
  idleTimer?: NodeJS.Timeout;
  closing?: Promise<void>;
  drained?: () => void;
}
const store = globalThis as typeof globalThis & { __maomiSearch?: SearchRuntime };
const runtime: SearchRuntime = (store.__maomiSearch ??= { expiresAt: 0, active: 0 });
const INDEX_VERSION = "2";
const VERIFY_MS = 24 * 60 * 60 * 1000;

async function openDatabase() {
  const dir = process.env.STATS_DIR || path.join(/* turbopackIgnore: true */ process.cwd(), "docs", ".stats");
  try {
    await fs.mkdir(dir, { recursive: true });
    return await DuckDBInstance.create(path.resolve(dir, "search.duckdb"), { threads: "1" });
  } catch (error) {
    console.warn("[search] 无法打开磁盘缓存，改用内存索引", error);
    return DuckDBInstance.create(":memory:", { threads: "1" });
  }
}

export function closeSearchIndex(): Promise<void> {
  if (runtime.closing) return runtime.closing;
  clearTimeout(runtime.idleTimer);
  runtime.closing = (async () => {
    if (runtime.active) await new Promise<void>((resolve) => { runtime.drained = resolve; });
    await runtime.refresh?.catch(() => undefined);
    const db = await runtime.database;
    runtime.database = undefined;
    runtime.expiresAt = 0;
    db?.closeSync();
  })().finally(() => { runtime.closing = undefined; });
  return runtime.closing;
}

export async function findCandidates(terms: string[], signal?: AbortSignal): Promise<SearchIndexEntry[]> {
  signal?.throwIfAborted();
  while (runtime.closing) await runtime.closing;
  clearTimeout(runtime.idleTimer);
  runtime.active++;
  try {
    return await queryIndex(terms, signal);
  } finally {
    if (--runtime.active === 0) {
      runtime.drained?.();
      runtime.drained = undefined;
      const idle = Number(process.env.SEARCH_IDLE_CLOSE_MS);
      if (!runtime.closing && idle > 0 && idle <= 2_147_483_647) {
        runtime.idleTimer = setTimeout(() => {
          void closeSearchIndex().catch((error) => console.error("[search] 关闭索引失败", error));
        }, idle);
        runtime.idleTimer.unref();
      }
    }
  }
}

// 每次刷新独占连接。某个浏览器取消查询时，其他等待者仍可复用刷新结果。
async function refreshDatabase(db: DuckDBInstance) {
  const conn = await db.connect();
  try {
    await refreshIndex(conn);
    const ttl = Number(process.env.SEARCH_INDEX_TTL_MS);
    runtime.expiresAt = Date.now() + (Number.isFinite(ttl) && ttl > 0 ? ttl : 300_000);
  } finally {
    conn.closeSync();
  }
}

async function waitForRefresh(task: Promise<void>, signal?: AbortSignal) {
  if (!signal) return task;
  signal.throwIfAborted();
  let abort!: () => void;
  const stopped = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
  });
  try {
    await Promise.race([task, stopped]);
  } finally {
    signal.removeEventListener("abort", abort);
  }
}

async function queryIndex(terms: string[], signal?: AbortSignal) {
  const db = await (runtime.database ??= openDatabase().catch((error) => {
    runtime.database = undefined;
    throw error;
  }));
  signal?.throwIfAborted();
  if (runtime.expiresAt <= Date.now()) {
    runtime.refresh ??= refreshDatabase(db).finally(() => { runtime.refresh = undefined; });
    await waitForRefresh(runtime.refresh, signal);
  }
  signal?.throwIfAborted();
  const conn = await db.connect();
  try {
    // 二元组只用于筛选候选，后续仍做原词校验。单字符查询没有二元组，直接查全表。
    const grams = new Set<string>();
    for (const term of terms) addGrams(grams, term);
    const filter = grams.size ? `WHERE id IN (
      SELECT id FROM (
        SELECT unnest(doc_ids) AS id FROM search_grams
        WHERE gram IN (${Array(grams.size).fill("?").join(",")})
      ) AS hits GROUP BY id HAVING count(*) = ?
    )` : "";
    const reader = await conn.runAndReadAll(
      `SELECT path, title, module, titles, categories, headings, body
       FROM search_documents ${filter} ORDER BY ordinal`,
      grams.size ? [...grams, grams.size] : [],
    );
    signal?.throwIfAborted();
    // 目录下架立即生效，不等待正文缓存的下次刷新。
    const published = new Set((await listModules()).map((item) => item.id));
    return reader.getRowsJson()
      .filter(([path]) => published.has(String(path).split("/")[1]))
      .map(([path, title, module, titles, categories, headings, body]) => ({
        path: String(path),
        title: String(title),
        module: String(module),
        titles: titles as string[],
        categories: categories as string[],
        headings: headings as string[],
        contentText: String(body),
        contentLower: String(body).toLowerCase(),
      }));
  } finally {
    conn.closeSync();
  }
}

interface Source {
  ref: DocRef;
  path: string;
  module: string;
  categories: string[];
  stamp: string;
}

async function readSources() {
  const sources = new Map<string, Source>();
  for await (const { moduleMeta, sidebarTree, docs } of publishedDirectories("zh")) {
    const groups = new Map<string, string[]>();
    collectGroups(sidebarTree, [], groups);
    for (const ref of docs) {
      const path = ref.urlPath.slice("/zh".length);
      const categories = [moduleMeta.title, moduleMeta.id, ...(groups.get(ref.urlPath) ?? [])];
      const stamp = createHash("sha256").update(JSON.stringify([
        ref.filePath, ref.version, ref.displayName, categories,
      ])).digest("hex");
      if (!sources.has(path)) sources.set(path, { ref, path, module: moduleMeta.title, categories, stamp });
    }
  }
  return sources;
}

async function refreshIndex(conn: DuckDBConnection) {
  const sources = await readSources();
  await conn.run("CREATE TABLE IF NOT EXISTS search_meta (digest VARCHAR)");
  const meta = await conn.runAndReadAll("SELECT digest FROM search_meta");
  const [version, lastCheck] = String(meta.getRows()[0]?.[0] ?? "").split(":");
  const rebuild = version !== INDEX_VERSION;
  const now = Date.now();
  // 即使挂载卷没有可靠的时间戳，也在有搜索请求时定期核对内容。
  const verify = rebuild || !Number(lastCheck) || now - Number(lastCheck) >= VERIFY_MS;
  await conn.run("BEGIN TRANSACTION");
  try {
    if (rebuild) {
      await conn.run(`CREATE OR REPLACE TABLE search_documents (
        id INTEGER PRIMARY KEY, path VARCHAR, title VARCHAR, module VARCHAR,
        titles VARCHAR[], categories VARCHAR[], headings VARCHAR[], body VARCHAR,
        ordinal INTEGER, stamp VARCHAR, digest VARCHAR
      )`);
      await conn.run("CREATE OR REPLACE TABLE search_grams (gram VARCHAR PRIMARY KEY, doc_ids INTEGER[])");
    }
    await updateDocuments(conn, sources, verify);
    if (verify) {
      await conn.run("DELETE FROM search_meta");
      await conn.run("INSERT INTO search_meta VALUES (?)", [`${INDEX_VERSION}:${now}`]);
    }
    await conn.run("COMMIT");
  } catch (error) {
    await conn.run("ROLLBACK");
    throw error;
  }
}

function addGrams(grams: Set<string>, value: string) {
  let previous = "";
  for (const char of value) {
    if (previous && previous > " " && char > " ") grams.add(previous + char);
    previous = char;
  }
}

async function updateDocuments(conn: DuckDBConnection, sources: Map<string, Source>, verify: boolean) {
  const state = await conn.runAndReadAll("SELECT id, path, stamp, ordinal, digest FROM search_documents");
  const existing = new Map<string, { id: number; stamp: string; ordinal: number; digest: string }>();
  let nextId = 0;
  const stored = state.getRowsJson();
  for (const [id, path, stamp, ordinal, digest] of stored) {
    existing.set(String(path), {
      id: Number(id), stamp: String(stamp), ordinal: Number(ordinal), digest: String(digest),
    });
    nextId = Math.max(nextId, Number(id) + 1);
  }

  const pending: { source: Source; id: number; ordinal: number; digest?: string }[] = [];
  let ordinal = 0;
  for (const source of sources.values()) {
    const old = existing.get(source.path);
    if (old && old.ordinal !== ordinal) {
      await conn.run("UPDATE search_documents SET ordinal = ? WHERE id = ?", [ordinal, old.id]);
    }
    if (verify || old?.stamp !== source.stamp) {
      pending.push({
        source, ordinal, id: old?.id ?? nextId++,
        digest: old?.stamp === source.stamp ? old.digest : undefined,
      });
    }
    existing.delete(source.path);
    ordinal++;
  }
  const removed = [...existing.values()].map((row) => row.id);
  if (!removed.length && !pending.length) return;

  // 用稳定 id 维护倒排表。新正文逐篇送入临时表，避免在 JS 中保留全站正文。
  const incremental = stored.length > 0;
  if (incremental) await conn.run("CREATE TEMP TABLE changed AS SELECT * FROM search_documents LIMIT 0");
  await conn.run("CREATE TEMP TABLE doc_grams (id INTEGER, grams VARCHAR)");
  const terms = await conn.createAppender("doc_grams");
  const rows = await conn.createAppender(incremental ? "changed" : "search_documents");
  try {
    for (let start = 0; start < pending.length; start += 8) {
      const batch = pending.slice(start, start + 8);
      const docs = await Promise.all(batch.map(({ source }) => readDocument(source.ref)));
      for (const [index, doc] of docs.entries()) {
        const { source, id, ordinal, digest } = batch[index];
        if (!doc) {
          removed.push(id);
          continue;
        }
        const hash = createHash("sha256").update(doc.contentRaw).digest("hex");
        if (hash === digest) continue;
        const title = doc.frontmatter.title || doc.displayName;
        const titles = [title, doc.displayName].map((name) => name.toLowerCase());
        const categories = source.categories.map((name) => name.toLowerCase());
        const { contentText, headings } = normalizeSearchText(doc.contentRaw);
        rows.appendInteger(id);
        rows.appendVarchar(source.path);
        rows.appendVarchar(title);
        rows.appendVarchar(source.module);
        rows.appendList(titles, LIST(VARCHAR));
        rows.appendList(categories, LIST(VARCHAR));
        rows.appendList(headings, LIST(VARCHAR));
        rows.appendVarchar(contentText);
        rows.appendInteger(ordinal);
        rows.appendVarchar(source.stamp);
        rows.appendVarchar(hash);
        rows.endRow();

        const grams = new Set<string>();
        for (const field of [...titles, ...categories, contentText.toLowerCase()]) addGrams(grams, field);
        terms.appendInteger(id);
        terms.appendVarchar([...grams].join("\n"));
        terms.endRow();
      }
    }
  } finally {
    rows.closeSync();
    terms.closeSync();
  }

  // 先清除删除及替换文档的旧关联，再合并新关联。所有更新在同一事务内可见。
  if (incremental) {
    const deleted = removed.length ? `OR id IN (${removed.join(",")})` : "";
    await conn.run(`CREATE TEMP TABLE obsolete AS SELECT id FROM search_documents
      WHERE id IN (SELECT id FROM changed) ${deleted}`);
    await conn.run("DELETE FROM search_documents WHERE id IN (SELECT id FROM obsolete)");
    await conn.run(`UPDATE search_grams SET doc_ids = list_filter(doc_ids, x -> NOT list_contains(ids, x))
      FROM (SELECT list(id) AS ids FROM obsolete) WHERE list_has_any(doc_ids, ids)`);
    await conn.run("DELETE FROM search_grams WHERE len(doc_ids) = 0");
    await conn.run("INSERT INTO search_documents SELECT * FROM changed");
  }
  const merge = incremental
    ? "ON CONFLICT (gram) DO UPDATE SET doc_ids = list_concat(search_grams.doc_ids, excluded.doc_ids)"
    : "";
  await conn.run(`INSERT INTO search_grams
    SELECT gram, list(id) FROM (
      SELECT id, unnest(string_split(grams, chr(10))) AS gram FROM doc_grams
    ) AS pairs GROUP BY gram
    ${merge}`);
}

function collectGroups(nodes: SidebarNode[], parents: string[], groups: Map<string, string[]>) {
  for (const node of nodes) {
    if (node.urlPath) groups.set(node.urlPath, parents);
    if (node.children) collectGroups(node.children, [...parents, node.displayName], groups);
  }
}

function normalizeSearchText(raw: string) {
  const headings: string[] = [];
  const lines: string[] = [];
  let fence = "";
  for (const line of stripFrontmatter(raw).split(/\r?\n/)) {
    const text = line.trim();
    if (fence) {
      if (text.startsWith(fence)) fence = "";
      else lines.push(text);
      continue;
    }
    const marker = text.match(/^`{3,}|^~{3,}/);
    if (marker) {
      fence = marker[0];
      continue;
    }
    const heading = /^#{1,6}\s+/;
    const cleaned = text
      .replace(heading, "")
      .replace(/^>\s+/, "")
      .replace(/!?\[([^\]]*)\]\([^)]+\)/g, "$1")
      .replace(/`+|\*\*|<br\s*\/?>/gi, "");
    if (heading.test(text)) headings.push(cleaned.toLowerCase());
    lines.push(cleaned);
  }
  return { contentText: lines.join(" ").replace(/\s+/g, " ").trim(), headings };
}
