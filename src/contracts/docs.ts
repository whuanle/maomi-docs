export interface SearchResultItem {
  title: string;
  path: string;
  module: string;
  snippet: string;
}

const LOCALE_PATTERN = /^[a-z]{2,3}(?:-[a-z0-9]{1,8})?$/;

export function sanitizeLocale(value: unknown): string {
  const raw = typeof value === "string" ? value.trim().toLowerCase() : "";
  return LOCALE_PATTERN.test(raw) ? raw : "zh";
}

export const MAX_QUERY_LENGTH = 200;
export const SEARCH_PAGE_SIZE = 20;
export const MCP_SEARCH_LIMIT = 8;

export interface SearchPage {
  results: SearchResultItem[];
  total: number;
}

export function searchLimit(value: unknown, fallback: number) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(Math.max(Math.trunc(n), 1), SEARCH_PAGE_SIZE) : fallback;
}

export const MODULE_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/;
const MAX_PATH_LENGTH = 500;
const MAX_SLUG_SEGMENTS = 10;
const MAX_SLUG_SEGMENT_LENGTH = 200;
export const MAX_DOCS_PER_MODULE = 100;
export const MAX_TOTAL_DOCS = 500;

/** 单篇正文返回上限，超过时截断并提示。 */
export const MAX_DOC_CONTENT_CHARS = 30_000;

export interface DocCatalogModule {
  id: string;
  title: string;
  description?: string;
  docCount: number;
  docs: Array<Pick<DocContentResult, "title" | "searchTitle" | "path" | "summary" | "canonicalUrl" | "markdownUrl">>;
}

export interface DocumentLicense {
  name: string;
  url?: string;
}

export interface DocCatalogResult {
  author?: string;
  license?: DocumentLicense;
  locale: string;
  modules: DocCatalogModule[];
  /** 目录是否被截断（文档数超过上限时为 true）。 */
  truncated: boolean;
}

export interface DocContentResult {
  author?: string;
  license?: DocumentLicense;
  searchTitle: string;
  canonicalUrl: string;
  markdownUrl: string;
  summary: string;
  title: string;
  path: string;
  module: string;
  moduleId: string;
  locale: string;
  fileName: string;
  content: string;
  truncated: boolean;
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
  if (parts.length < 2) {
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

export interface DocInput {
  path?: unknown;
  moduleId?: unknown;
  slug?: unknown;
  locale?: unknown;
}

export function parseDocInput(args: DocInput) {
  const path = typeof args.path === "string" ? args.path.trim() : "";
  if (path) return parseDocPath(path);
  const moduleId = typeof args.moduleId === "string" ? args.moduleId.trim() : "";
  const raw = typeof args.slug === "string" ? args.slug.trim() : "";
  if (!MODULE_ID_PATTERN.test(moduleId) || !raw || raw.length > MAX_PATH_LENGTH) return null;
  const slug = raw.split("/").filter(Boolean);
  if (!slug.length || slug.length > MAX_SLUG_SEGMENTS || !slug.every(isSafeSlugSegment)) return null;
  return { moduleId, slug, locale: sanitizeLocale(args.locale) };
}
