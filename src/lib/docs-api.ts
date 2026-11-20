import { getDocBySlug, getModuleContent, listModules, type DocItem } from "@/lib/docs";
import { stripFrontmatter } from "@/lib/doc-summary";
import { sanitizeLocale } from "@/lib/search";

/**
 * 面向 AI 的文档读取辅助层。
 *
 * MCP 工具和 REST 接口共用这里的解析/格式化逻辑，保证：
 * - path 参数经过形态校验，绝不直接参与文件 IO（getDocBySlug 只做字符串比对）；
 * - 正文统一去掉 frontmatter 并截断，避免单次响应把内存/带宽打满。
 */

const MODULE_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/;
const LOCALE_PATTERN = /^[a-z]{2,3}(?:-[a-z0-9]{1,8})?$/;
const MAX_PATH_LENGTH = 500;
const MAX_SLUG_SEGMENTS = 10;
const MAX_SLUG_SEGMENT_LENGTH = 200;
const MAX_DOCS_PER_MODULE = 100;
const MAX_TOTAL_DOCS = 500;

/** 单篇正文返回上限，超过时截断并提示。 */
export const MAX_DOC_CONTENT_CHARS = 30_000;

export interface DocCatalogModule {
  id: string;
  title: string;
  description?: string;
  docCount: number;
  docs: Array<{ title: string; path: string }>;
}

export interface DocCatalogResult {
  locale: string;
  modules: DocCatalogModule[];
  /** 目录是否被截断（文档数超过上限时为 true）。 */
  truncated: boolean;
}

export interface DocContentResult {
  title: string;
  path: string;
  module: string;
  moduleId: string;
  locale: string;
  fileName: string;
  content: string;
  truncated: boolean;
}

/** 构建按 locale 生成的文档目录索引，供 MCP list_modules 与 REST /api/catalog 共用。 */
export async function buildDocCatalogIndex(locale: string): Promise<DocCatalogResult> {
  const modules = await listModules();
  const result: DocCatalogModule[] = [];
  let emitted = 0;
  let truncated = false;

  for (const moduleMeta of [...modules].sort((a, b) => a.order - b.order)) {
    const content = await getModuleContent(moduleMeta.id, locale);
    if (!content || content.docs.length === 0) {
      continue;
    }

    const room = Math.max(0, MAX_TOTAL_DOCS - emitted);
    const perModuleLimit = Math.min(MAX_DOCS_PER_MODULE, room);
    const docs = content.docs.slice(0, perModuleLimit).map((doc) => ({
      title: doc.frontmatter.title || doc.displayName,
      path: doc.urlPath,
    }));

    emitted += docs.length;
    if (docs.length < content.docs.length) {
      truncated = true;
    }

    result.push({
      id: moduleMeta.id,
      title: moduleMeta.title,
      ...(moduleMeta.description ? { description: moduleMeta.description } : {}),
      docCount: content.docs.length,
      docs,
    });
  }

  return { locale, modules: result, truncated };
}

function isSafeSlugSegment(segment: string) {
  return (
    segment.length > 0 &&
    segment.length <= MAX_SLUG_SEGMENT_LENGTH &&
    segment !== "." &&
    segment !== ".." &&
    !/[\\<>:"|?*\u0000-\u001f]/.test(segment)
  );
}

/** 解析 /{locale}/{moduleId}/{slug...} 形式的文档路径。 */
export function parseDocPath(
  input: string,
): { locale: string; moduleId: string; slug: string[] } | null {
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > MAX_PATH_LENGTH) {
    return null;
  }

  const parts = trimmed.replace(/^\/+|\/+$/g, "").split("/").filter(Boolean);
  if (parts.length < 3) {
    return null;
  }

  const [localeRaw, moduleId, ...slug] = parts;
  if (!LOCALE_PATTERN.test(localeRaw) || !MODULE_ID_PATTERN.test(moduleId)) {
    return null;
  }
  if (slug.length > MAX_SLUG_SEGMENTS || slug.some((item) => !isSafeSlugSegment(item))) {
    return null;
  }

  return { locale: localeRaw, moduleId, slug };
}

/**
 * 解析取参：优先用完整 path；否则用 moduleId + slug（+ 可选 locale）。
 * 这里只做形态校验和转换，真正的文档查找仍由 getDocBySlug 完成。
 */
export async function resolveDoc(args: {
  path?: unknown;
  moduleId?: unknown;
  slug?: unknown;
  locale?: unknown;
}): Promise<DocItem | null> {
  const path = typeof args.path === "string" ? args.path.trim() : "";
  if (path) {
    const parsed = parseDocPath(path);
    return parsed ? getDocBySlug(parsed.locale, parsed.moduleId, parsed.slug) : null;
  }

  const moduleId = typeof args.moduleId === "string" ? args.moduleId.trim() : "";
  const slugRaw = typeof args.slug === "string" ? args.slug.trim() : "";
  if (!MODULE_ID_PATTERN.test(moduleId) || !slugRaw || slugRaw.length > MAX_PATH_LENGTH) {
    return null;
  }

  const slug = slugRaw.split("/").filter(Boolean);
  if (slug.length > MAX_SLUG_SEGMENTS || slug.some((item) => !isSafeSlugSegment(item))) {
    return null;
  }

  return getDocBySlug(sanitizeLocale(args.locale), moduleId, slug);
}

/** 去掉 frontmatter 并截断正文，返回可直接交给 AI 的结构化结果。 */
export function formatDocContent(doc: DocItem): DocContentResult {
  const body = stripFrontmatter(doc.contentRaw).trim();
  const truncated = body.length > MAX_DOC_CONTENT_CHARS;
  const content = truncated
    ? `${body.slice(0, MAX_DOC_CONTENT_CHARS)}\n\n[内容已截断，完整内容请访问：${doc.urlPath}]`
    : body;

  return {
    title: doc.frontmatter.title || doc.displayName,
    path: doc.urlPath,
    module: doc.moduleId,
    moduleId: doc.moduleId,
    locale: doc.locale,
    fileName: doc.fileName,
    content,
    truncated,
  };
}
