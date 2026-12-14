import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { setImmediate } from "node:timers/promises";
import { DuckDBInstance, LIST, VARCHAR, type DuckDBConnection } from "@duckdb/node-api";
import { getModuleContent, listModules, type SidebarNode } from "@/lib/docs";
import { stripFrontmatter } from "@/lib/markdown";

interface SourceDocument {
  path: string;
  title: string;
  module: string;
  titles: string[];
  categories: string[];
  raw: string;
}

export interface SearchIndexEntry extends Omit<SourceDocument, "raw"> {
  headings: string[];
  contentText: string;
  contentLower: string;
}

// 页面语言只影响 URL 前缀。REST 与 MCP 共用一份索引和同一个刷新任务。
interface SearchRuntime {
  database?: Promise<DuckDBInstance>;
  refresh?: Promise<void>;
  expiresAt: number;
}
const store = globalThis as typeof globalThis & { __maomiSearch?: SearchRuntime };
const runtime: SearchRuntime = (store.__maomiSearch ??= { expiresAt: 0 });
const INDEX_VERSION = "1";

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

export async function closeSearchIndex() {
  await runtime.refresh;
  const db = await runtime.database;
  db?.closeSync();
  runtime.database = undefined;
  runtime.expiresAt = 0;
}

export async function findCandidates(terms: string[]): Promise<SearchIndexEntry[]> {
  const db = await (runtime.database ??= openDatabase().catch((error) => {
    runtime.database = undefined;
    throw error;
  }));
  const conn = await db.connect();
  try {
    if (runtime.expiresAt <= Date.now()) {
      runtime.refresh ??= refreshIndex(conn).then(() => {
        const ttl = Number(process.env.SEARCH_INDEX_TTL_MS);
        runtime.expiresAt = Date.now() + (Number.isFinite(ttl) && ttl > 0 ? ttl : 300_000);
      }).finally(() => { runtime.refresh = undefined; });
      await runtime.refresh;
    }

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
       FROM search_documents ${filter} ORDER BY id`,
      grams.size ? [...grams, grams.size] : [],
    );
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

async function refreshIndex(conn: DuckDBConnection) {
  const docs = await readSources();
  const hash = createHash("sha256").update(INDEX_VERSION);
  for (const doc of docs) hash.update(JSON.stringify(doc));
  const digest = hash.digest("hex");
  await conn.run("CREATE TABLE IF NOT EXISTS search_meta (digest VARCHAR)");
  const meta = await conn.runAndReadAll("SELECT digest FROM search_meta");
  if (meta.getRows()[0]?.[0] === digest) return;

  // 原文、目录顺序与版本共同决定缓存是否可重用。文档与倒排表在同一事务中切换。
  await conn.run("BEGIN TRANSACTION");
  try {
    await conn.run(`CREATE OR REPLACE TABLE search_documents (
      id INTEGER PRIMARY KEY, path VARCHAR, title VARCHAR, module VARCHAR,
      titles VARCHAR[], categories VARCHAR[], headings VARCHAR[], body VARCHAR
    )`);
    await writeIndex(conn, docs);
    await conn.run("DELETE FROM search_meta");
    await conn.run("INSERT INTO search_meta VALUES (?)", [digest]);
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

async function writeIndex(conn: DuckDBConnection, docs: SourceDocument[]) {
  // 分文档写入去重后的二元组，由 DuckDB 聚合倒排表，避免逐词跨 JS / 原生边界写入。
  await conn.run("CREATE TEMP TABLE doc_grams (id INTEGER, grams VARCHAR)");
  const terms = await conn.createAppender("doc_grams");
  const rows = await conn.createAppender("search_documents");
  try {
    for (const [id, doc] of docs.entries()) {
      if (id % 16 === 0) await setImmediate();
      const { contentText, headings } = normalizeSearchText(doc.raw);
      rows.appendInteger(id);
      rows.appendVarchar(doc.path);
      rows.appendVarchar(doc.title);
      rows.appendVarchar(doc.module);
      rows.appendList(doc.titles, LIST(VARCHAR));
      rows.appendList(doc.categories, LIST(VARCHAR));
      rows.appendList(headings, LIST(VARCHAR));
      rows.appendVarchar(contentText);
      rows.endRow();

      const grams = new Set<string>();
      for (const field of [...doc.titles, ...doc.categories, contentText.toLowerCase()]) {
        addGrams(grams, field);
      }
      terms.appendInteger(id);
      terms.appendVarchar([...grams].join("\n"));
      terms.endRow();
    }
  } finally {
    rows.closeSync();
    terms.closeSync();
  }
  await conn.run("CREATE OR REPLACE TABLE search_grams (gram VARCHAR PRIMARY KEY, doc_ids INTEGER[])");
  await conn.run(`INSERT INTO search_grams
    SELECT gram, list(id) FROM (
      SELECT id, unnest(string_split(grams, chr(10))) AS gram FROM doc_grams
    ) AS pairs GROUP BY gram`);
}

async function readSources() {
  const docs: SourceDocument[] = [];
  for (const item of await listModules()) {
    const content = await getModuleContent(item.id, "zh");
    if (!content) continue;
    const groups = new Map<string, string[]>();
    collectGroups(content.sidebarTree, [], groups);
    for (const doc of content.docs) {
      const title = doc.frontmatter.title || doc.displayName;
      docs.push({
        title,
        titles: [title, doc.displayName].map((name) => name.toLowerCase()),
        categories: [item.title, item.id, ...(groups.get(doc.urlPath) ?? [])]
          .map((name) => name.toLowerCase()),
        path: doc.urlPath.slice("/zh".length),
        module: item.title,
        raw: doc.contentRaw,
      });
    }
  }
  return docs;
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
