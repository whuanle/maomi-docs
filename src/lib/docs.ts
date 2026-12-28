import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import matter from "gray-matter";
import { canonicalPath } from "./doc-links";
import { cache } from "react";
import { MODULE_ID_PATTERN } from "@/contracts/docs";
import { summarize, truncateSummary } from "./doc-summary";
import { GENERIC_TITLE_PATTERN, ROOT_DOC_TAGLINE, normalizeLocale, type Locale } from "./i18n";

const docsRoot = path.join(process.cwd(), "docs");

/**
 * 对称布局：每种语言一个目录 docs/<locale>/，模块 map.json 在各自语言树下。
 * 旧版 zh 内容在 docs 根的原文地址由原文路由单跳 308 到 docs/zh。
 */
function docsRootFor(locale: string) {
  return path.join(docsRoot, locale);
}

export interface DocRef {
  moduleId: string;
  hideHeader: boolean;
  locale: string;
  displayName: string;
  urlPath: string;
  sourcePath: string;
  markdownPath: string;
  moduleTitle: string;
  sections: string[];
  version: string;
  mtime: Date;
  fileName: string;
  order: number;
  filePath: string;
}

interface DocMetadata {
  frontmatter: { title?: string; updatedAt?: string };
  title: string;
  searchTitle: string;
  indexable: boolean;
  contentHash: string;
  summary: string;
  shortSummary: string;
}
export type DocItem = DocRef & DocMetadata & { contentRaw: string };

export interface SidebarNode {
  type: "doc" | "group";
  guide?: string;
  name: string;
  displayName: string;
  urlPath?: string;
  order?: number;
  children?: SidebarNode[];
}

export interface ModuleMeta {
  id: string;
  title: string;
  hideHeader?: boolean;
  description?: string;
  icon?: string;
  order: number;
}

interface MapJsonItem {
  file?: string;
  guide?: string;
  hideHeader?: boolean;
  title: string;
  order: number;
  children?: MapJsonItem[];
}

interface BuildMapContext {
  moduleId: string;
  hideHeader: boolean;
  locale: string;
  currentDirPath: string;
  currentSlugSegments: string[];
  docs: DocRef[];
  ancestors: Set<string>;
  moduleTitle: string;
  sections: string[];
}

export function normalizeSlugForLookup(slug: string[]) {
  if (slug.length === 0) {
    return "";
  }

  const normalized = [...slug];
  const lastIndex = normalized.length - 1;
  normalized[lastIndex] = normalized[lastIndex].replace(/\.md$/i, "");
  return normalized.join("/");
}

export const listModules = cache(async function listModules(locale: Locale | string): Promise<ModuleMeta[]> {
  try {
    const raw = await readMapFile(path.join(docsRootFor(locale), "map.json"));
    const items = JSON.parse(raw);
    // /[locale]/api 已是系统页面，兼容仍含旧 api 条目的挂载目录。
    return items.filter((item: { directory: string }) => item.directory !== "api").map(
      (item: {
        directory: string;
        title: string;
        hideHeader?: boolean;
        order?: number;
        description?: string;
        icon?: string;
      }) => ({
        id: item.directory,
        title: item.title,
        hideHeader: item.hideHeader === true,
        description: item.description,
        icon: item.icon,
        order: item.order ?? 0,
      })
    );
  } catch {
    return [];
  }
});

/**
 * map.json 里的 file 会参与 path.join，必须卡住形态：
 * 拒绝绝对路径、盘符、反斜杠、`.`/`..` 段与控制字符，
 * 避免被篡改的 map.json 变成目录穿越的入口。
 */
function isSafeMapFile(value: string) {
  if (!value || value.length > 255) {
    return false;
  }
  if (path.isAbsolute(value) || /^[a-zA-Z]:/.test(value) || value.includes("\\")) {
    return false;
  }
  if (/[\u0000-\u001f]/.test(value)) {
    return false;
  }
  return value
    .split("/")
    .every((segment) => segment !== "" && segment !== "." && segment !== "..");
}

/** 解析后的路径必须落在 docs 根目录内（带分隔符边界，避免 docs-evil 这类同级目录误判）。 */
function isInsideDocsRoot(filePath: string) {
  const normalizedRoot = path.resolve(docsRoot);
  const normalizedTarget = path.resolve(filePath);
  if (normalizedTarget === normalizedRoot) {
    return false;
  }
  return normalizedTarget.startsWith(normalizedRoot + path.sep);
}

function normalizeMapJsonItem(item: unknown): MapJsonItem | null {
  if (!item || typeof item !== "object" || Array.isArray(item)) {
    return null;
  }

  const record = item as Record<string, unknown>;
  const title = typeof record.title === "string" ? record.title : "";
  const fileRaw = typeof record.file === "string" ? record.file : undefined;
  const file = fileRaw && isSafeMapFile(fileRaw) ? fileRaw : undefined;
  const order = typeof record.order === "number" ? record.order : 999;
  const childrenInput = Array.isArray(record.children) ? record.children : undefined;
  const children = childrenInput
    ?.map((child) => normalizeMapJsonItem(child))
    .filter((child): child is MapJsonItem => child !== null);

  if (!title) {
    return null;
  }

  if (!file && !children?.length) {
    return null;
  }

  return {
    file,
    title,
    guide: typeof record.guide === "string" ? record.guide : undefined,
    hideHeader: typeof record.hideHeader === "boolean" ? record.hideHeader : undefined,
    order,
    children: children?.length ? children : undefined,
  };
}

async function readMapFile(file: string) {
  const resolved = await fs.realpath(file);
  if (!isInsideDocsRoot(resolved)) throw new Error("Map outside docs root");
  return fs.readFile(resolved, "utf8");
}

async function readMapJson(mapPath: string, inheritedHideHeader: boolean) {
  try {
    const content = await readMapFile(mapPath);
    const data = JSON.parse(content);
    // 旧目录直接使用数组。对象格式可为整个目录指定默认值。
    const items: unknown = Array.isArray(data) ? data : data?.items;
    if (!Array.isArray(items)) return null;
    return {
      hideHeader: typeof data.hideHeader === "boolean" ? data.hideHeader : inheritedHideHeader,
      items: items.map(normalizeMapJsonItem).filter((item) => item !== null),
    };
  } catch {
    return null;
  }
}

// 只并行探测同一层的文件。按 map 顺序组装树，保证导航和搜索同分排序一致。
async function inspectFile(dir: string, file?: string) {
  if (!file) return null;
  const candidate = path.resolve(dir, file);
  if (!isInsideDocsRoot(candidate)) return null;
  try {
    const filePath = await fs.realpath(candidate);
    if (!isInsideDocsRoot(filePath)) return null;
    const stat = await fs.stat(filePath, { bigint: true });
    return { filePath, stat };
  } catch {
    return null;
  }
}

async function buildSidebarNodesFromMap(items: MapJsonItem[], ctx: BuildMapContext) {
  const nodes: SidebarNode[] = [];
  const sorted = [...items].sort((a, b) => a.order - b.order);
  for (let i = 0; i < sorted.length; i += 16) {
    const batch = sorted.slice(i, i + 16);
    const files = await Promise.all(batch.map((item) =>
      inspectFile(ctx.currentDirPath, item.children ? undefined : item.file)));
    for (const [index, item] of batch.entries()) {
      const name = item.file ?? `__group__${item.order}_${item.title}`;
      const node = { name, displayName: item.title, order: item.order };
      const hideHeader = item.hideHeader ?? ctx.hideHeader;
      if (item.children) {
        const children = await buildSidebarNodesFromMap(item.children, {
          ...ctx, hideHeader, sections: [...ctx.sections, item.title],
        });
        if (children.length) nodes.push({ ...node, type: "group", guide: item.guide, children });
        continue;
      }
      const file = files[index];
      if (!file || !item.file) continue;
      const { filePath, stat } = file;
      if (stat.isDirectory()) {
        if (ctx.ancestors.has(filePath)) continue;
        const subMap = await readMapJson(path.join(filePath, "map.json"), hideHeader);
        if (!subMap) continue;
        const children = await buildSidebarNodesFromMap(subMap.items, {
          ...ctx,
          hideHeader: subMap.hideHeader,
          currentDirPath: filePath, sections: [...ctx.sections, item.title],
          currentSlugSegments: [...ctx.currentSlugSegments, item.file],
          ancestors: new Set(ctx.ancestors).add(filePath),
        });
        if (children.length) nodes.push({ ...node, type: "group", children });
      } else if (stat.isFile()) {
        const source = [...ctx.currentSlugSegments, item.file].join("/");
        const slug = source.replace(/\.md$/i, "");
        const sourcePath = `/${ctx.locale}/${ctx.moduleId}/${slug}`;
        const urlPath = canonicalPath(`/${ctx.locale}/${ctx.moduleId}/${source}`);
        ctx.docs.push({
          hideHeader,
          moduleId: ctx.moduleId, locale: ctx.locale, displayName: item.title, urlPath, sourcePath,
          markdownPath: `/docs/${ctx.locale}/${ctx.moduleId}/${source.split("/").map(encodeURIComponent).join("/")}`,
          moduleTitle: ctx.moduleTitle, sections: ctx.sections,
          fileName: item.file, filePath, order: ctx.docs.length + 1, mtime: stat.mtime,
          version: [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(":"),
        });
        nodes.push({ ...node, type: "doc", urlPath });
      }
    }
  }
  return nodes;
}

// 不跨请求缓存发布状态和目录树。只接受本次根目录表中的模块。
export const getModuleContent = cache(async (moduleId: string, locale: string) => {
  const meta = (await listModules(locale)).find((item) => item.id === moduleId);
  return meta ? loadDirectory(meta, locale) : null;
});

async function loadDirectory(moduleMeta: ModuleMeta, locale: string) {
  const moduleId = moduleMeta.id;
  if (!MODULE_ID_PATTERN.test(moduleId)) return null;
  const dir = path.join(docsRootFor(locale), moduleId);
  const map = await readMapJson(path.join(dir, "map.json"), moduleMeta.hideHeader ?? false);
  if (!map) return null;
  const docs: DocRef[] = [];
  const sidebarTree = await buildSidebarNodesFromMap(map.items, {
    hideHeader: map.hideHeader,
    moduleId, locale, currentDirPath: dir, currentSlugSegments: [], docs,
    ancestors: new Set([dir]), moduleTitle: moduleMeta.title, sections: [],
  });
  return { moduleMeta, sidebarTree, docs };
}

export async function* publishedDirectories(locale: string, sorted = false) {
  const modules = await listModules(locale);
  for (const meta of sorted ? [...modules].sort((a, b) => a.order - b.order) : modules) {
    const directory = await loadDirectory(meta, locale);
    if (directory) yield directory;
  }
}

interface MetadataEntry { version: string; data: DocMetadata }
const globalDocs = globalThis as typeof globalThis & { __maomiMetadata?: Map<string, MetadataEntry> };
const metadata = (globalDocs.__maomiMetadata ??= new Map<string, MetadataEntry>());
const MAX_METADATA = 4096;

function versionKey(doc: DocRef) {
  return JSON.stringify([doc.version, doc.displayName, doc.sections, doc.moduleTitle, doc.sourcePath]);
}

function describe(doc: DocRef, raw: string): DocMetadata {
  const version = versionKey(doc);
  const contentHash = createHash("sha256").update(raw).digest("hex");
  const cached = metadata.get(doc.filePath);
  if (cached?.version === version && cached.data.contentHash === contentHash) return cached.data;
  const fields = raw.startsWith("---") || raw.startsWith("\uFEFF---") ? matter(raw, {}).data : {};
  const field = (key: string) => typeof fields[key] === "string" ? fields[key].trim() : "";
  const result = summarize(raw, field("description"));
  const root = doc.urlPath !== doc.sourcePath;
  const section = doc.sections.at(-1)?.replace(/^第[一二三四五六七八九十\d]+章[：:\s]*/, "");
  const generic = GENERIC_TITLE_PATTERN;
  const name = field("title") || doc.displayName;
  const title = root ? doc.moduleTitle : generic.test(name)
    ? section || (result.heading && !generic.test(result.heading) ? result.heading : doc.moduleTitle)
    : name;
  const context = section && !generic.test(name) && !title.includes(section) && !section.includes(title)
    ? section : "";
  const parts = root ? [doc.moduleTitle + " " + ROOT_DOC_TAGLINE[normalizeLocale(doc.locale)]]
    : [title, title.length < 22 ? context : "", doc.moduleTitle].filter(Boolean);
  const label = parts.filter((part, i) =>
    !parts.slice(0, i).some((prior) => prior.toLowerCase().includes(part.toLowerCase()))).join(" - ");
  const topic = label.length < 13 && result.topics.find((item) => !label.includes(item));
  const searchTitle = field("seoTitle") || (topic ? `${label} · ${topic}` : label);
  const summary = result.summary || (result.indexable ? searchTitle : "");
  const data = {
    frontmatter: {
      title: field("title") || undefined,
      updatedAt: fields.updatedAt instanceof Date ? fields.updatedAt.toISOString() : field("updatedAt") || undefined,
    },
    title, searchTitle, contentHash, indexable: result.indexable,
    summary: Buffer.from(summary).toString(),
    shortSummary: truncateSummary(summary, 80),
  };
  if (!metadata.has(doc.filePath) && metadata.size >= MAX_METADATA) {
    const oldest = metadata.keys().next().value;
    if (oldest) metadata.delete(oldest);
  }
  metadata.set(doc.filePath, { version, data });
  return data;
}

export async function readDocument(doc: DocRef): Promise<DocItem | null> {
  try {
    // 目录扫描和正文读取之间挂载内容可能已替换，重新确认目标。
    const target = await fs.realpath(doc.filePath);
    if (target !== doc.filePath || !isInsideDocsRoot(target)) return null;
    const contentRaw = await fs.readFile(target, "utf8");
    return { ...doc, ...describe(doc, contentRaw), contentRaw };
  } catch {
    return null;
  }
}

export async function getDocMetadata(doc: DocRef): Promise<DocMetadata | null> {
  const cached = metadata.get(doc.filePath);
  if (cached?.version === versionKey(doc)) return cached.data;
  const loaded = await readDocument(doc);
  if (!loaded) return null;
  const { frontmatter, summary, shortSummary, title, searchTitle, indexable, contentHash } = loaded;
  return { frontmatter, summary, shortSummary, title, searchTitle, indexable, contentHash };
}

export function documentDirectory(filePath: string) {
  return path.relative(docsRoot, path.dirname(filePath)).split(path.sep).join("/");
}

async function navigationLink(ref?: DocRef) {
  if (!ref) return null;
  const meta = await getDocMetadata(ref);
  return meta ? { title: meta.title, urlPath: ref.urlPath } : null;
}

// 用规范化后的字符串作缓存键，避免 metadata 和页面各自的 slug 数组导致未命中。
export const loadDocPage = cache(async (locale: string, moduleId: string, slug?: string) => {
  const directory = await getModuleContent(moduleId, locale);
  if (!directory) return null;
  const { docs, moduleMeta, sidebarTree } = directory;
  const ref = slug === undefined
    ? docs.find((d) => d.sourcePath !== d.urlPath) ?? docs[0]
    : docs.find((d) => d.sourcePath === `/${locale}/${moduleId}/${slug}`);
  const doc = ref ? await readDocument(ref) : null;
  return { doc, moduleMeta, sidebarTree, published: docs.map((entry) => entry.urlPath) };
});

// 与 docs/tools/maomi-ui-header.mjs 保持一致：相同 guide 共享一个栏目，
// 未指定 guide 的组件分组和组件总览属于同一栏。首页仍使用完整目录。
function maomiUiSection(items: SidebarNode[], currentPath: string) {
  const guide = items.find(group => group.children?.some(item => item.urlPath === currentPath))?.guide;
  return items.filter(item => item.type === "group"
    ? item.guide === guide
    : !guide && item.name === "overview.md");
}

export async function getDocNavigation(doc: DocItem) {
  const directory = await getModuleContent(doc.moduleId, doc.locale);
  let items = directory?.sidebarTree ?? [];
  let pages = directory?.docs ?? [];
  let index = doc.order - 1;
  if (doc.moduleId === "nsh__maomiui") {
    items = maomiUiSection(items, doc.urlPath);
    const paths = new Set(items.flatMap(item => (item.children ?? [item]).map(page => page.urlPath)));
    pages = pages.filter(page => paths.has(page.urlPath));
    index = pages.findIndex(page => page.urlPath === doc.urlPath);
  }
  const [prev, next] = await Promise.all([
    navigationLink(pages[index - 1]),
    navigationLink(pages[index + 1]),
  ]);
  return { items, prev, next };
}

export async function getDocBySlug(locale: string, moduleId: string, slug: string[]) {
  const page = await loadDocPage(locale, moduleId, slug.length ? normalizeSlugForLookup(slug) : undefined);
  return page?.doc ?? null;
}
