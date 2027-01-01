import { createHash } from "node:crypto";
import { getModuleContent, publishedDirectories } from "./docs";
import { getSiteInfo } from "./site-config";
import { getSiteUrl } from "./site-url";
import { normalizeLocale } from "./i18n";
import { formatAttribution } from "./document-attribution";

// 先验证发布清单和文件版本。命中时无需读取 Markdown，也不用缓存整站正文。
export async function prepareExport(kind: "index" | "full", request: Request, localeInput?: string, moduleId?: string) {
  const locale = normalizeLocale(localeInput);
  const [site, baseUrl] = await Promise.all([getSiteInfo(locale), getSiteUrl()]);
  const { author, documentLicense } = site.siteConfig;
  const notice = documentLicense ? formatAttribution(locale, author || site.title, documentLicense) : "";
  const hash = createHash("sha256").update(JSON.stringify(moduleId === undefined
    ? ["v2", kind, locale, baseUrl, site.title, site.description, site.siteConfig.headerLinks]
    : ["module-v1", kind, locale, baseUrl, moduleId]));
  hash.update(notice);
  const directories = [];
  const source = moduleId === undefined ? publishedDirectories(locale) : [await getModuleContent(moduleId, locale)];
  for await (const directory of source) {
    if (!directory) continue;
    const { moduleMeta, docs } = directory;
    hash.update(JSON.stringify(moduleMeta));
    for (const doc of docs) hash.update(JSON.stringify([
      doc.markdownPath, doc.version, doc.displayName, doc.sections,
    ]));
    directories.push({ moduleMeta, docs });
  }
  const etag = 'W/"' + hash.digest("hex") + '"';
  const tags = request.headers.get("if-none-match")?.split(",").map((tag) => tag.trim());
  const unchanged = tags?.includes(etag) || tags?.includes("*");
  const headers = { ETag: etag, "Cache-Control": "public, max-age=0, must-revalidate" };
  return { baseUrl, siteConfig: site.siteConfig, siteTitle: site.title, siteDescription: site.description, notice, directories, headers, unchanged };
}

/** 导出文本里的段落标签按语言输出。 */
export const EXPORT_LABELS = {
  zh: {
    full: (base: string) => `全量内容（含正文）：[llms-full.txt](${base}/llms-full.txt)`,
    related: "相关链接",
    module: (title: string) => `模块：${title}`,
    entry: (title: string, url: string, raw: string) => `标题：${title}\n来源：${url}\n原文：${raw}`,
    truncated: "[内容已截断，完整内容见来源链接]",
  },
  en: {
    full: (base: string) => `Full content (with bodies): [llms-full.txt](${base}/en/llms-full.txt)`,
    related: "Related links",
    module: (title: string) => `Module: ${title}`,
    entry: (title: string, url: string, raw: string) => `Title: ${title}\nSource: ${url}\nMarkdown: ${raw}`,
    truncated: "[Content truncated; see the source link for the full text]",
  },
} as const;

export function exportLabels(locale: string) {
  return EXPORT_LABELS[normalizeLocale(locale)];
}
