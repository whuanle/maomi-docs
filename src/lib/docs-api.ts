import { getDocBySlug, getDocMetadata, publishedDirectories, type DocItem } from "@/lib/docs";
import { getSiteUrl } from "./site-url";
import { getSiteInfo } from "./site-config";
import { stripFrontmatter } from "@/lib/doc-summary";
import {
  MAX_DOC_CONTENT_CHARS, MAX_DOCS_PER_MODULE, MAX_TOTAL_DOCS,
  parseDocInput, type DocInput,
  type DocCatalogModule, type DocCatalogResult, type DocContentResult,
} from "@/contracts/docs";
import { runDocReadTask } from "@/lib/server-protection";

/**
 * 面向 AI 的文档读取辅助层。
 *
 * MCP 工具和 REST 接口共用这里的解析/格式化逻辑，保证：
 * - path 参数经过形态校验，绝不直接参与文件 IO（getDocBySlug 只做字符串比对）；
 * - 正文统一去掉 frontmatter 并截断，避免单次响应把内存/带宽打满。
 */

/** 构建按 locale 生成的文档目录索引，供 MCP list_modules 与 REST /api/catalog 共用。 */
export function listCatalog(locale: string) {
  return runDocReadTask(() => buildDocCatalogIndex(locale));
}

async function buildDocCatalogIndex(locale: string): Promise<DocCatalogResult> {
  const [base, site] = await Promise.all([getSiteUrl(), getSiteInfo(locale)]);
  const result: DocCatalogModule[] = [];
  let emitted = 0;
  let truncated = false;

  for await (const { moduleMeta, docs: refs } of publishedDirectories(locale, true)) {
    if (!refs.length) continue;
    const room = Math.min(MAX_DOCS_PER_MODULE, MAX_TOTAL_DOCS - emitted);
    const docs: DocCatalogModule["docs"] = [];
    for (const ref of refs) {
      if (docs.length === room) { truncated = true; break; }
      const meta = await getDocMetadata(ref);
      if (meta?.indexable) docs.push({
        title: meta.title, searchTitle: meta.searchTitle, path: ref.urlPath, summary: meta.shortSummary,
        canonicalUrl: base + ref.urlPath, markdownUrl: base + ref.markdownPath,
      });
    }
    emitted += docs.length;

    result.push({
      id: moduleMeta.id,
      title: moduleMeta.title,
      ...(moduleMeta.description ? { description: moduleMeta.description } : {}),
      docCount: docs.length,
      docs,
    });
  }

  return { locale, modules: result, truncated,
    author: site.siteConfig.author || site.title, license: site.siteConfig.documentLicense };
}

async function formatDocContent(doc: DocItem): Promise<DocContentResult> {
  const [base, site] = await Promise.all([getSiteUrl(), getSiteInfo(doc.locale)]);
  const body = stripFrontmatter(doc.contentRaw).trim();
  const truncated = body.length > MAX_DOC_CONTENT_CHARS;
  const content = truncated
    ? `${body.slice(0, MAX_DOC_CONTENT_CHARS)}\n\n[内容已截断，完整内容请访问：${base + doc.markdownPath}]`
    : body;

  return {
    author: site.siteConfig.author || site.title, license: site.siteConfig.documentLicense,
    title: doc.title, searchTitle: doc.searchTitle,
    summary: doc.summary, canonicalUrl: base + doc.urlPath, markdownUrl: base + doc.markdownPath,
    path: doc.urlPath,
    module: doc.moduleId,
    moduleId: doc.moduleId,
    locale: doc.locale,
    fileName: doc.fileName,
    content,
    truncated,
  };
}

export function readDoc(args: DocInput) {
  return runDocReadTask(async () => {
    const parsed = parseDocInput(args);
    if (!parsed) return null;
    const doc = await getDocBySlug(parsed.locale, parsed.moduleId, parsed.slug);
    return doc ? formatDocContent(doc) : null;
  });
}
