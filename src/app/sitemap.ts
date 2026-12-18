import type { MetadataRoute } from "next";
import { getDocMetadata, publishedDirectories } from "@/lib/docs";
import { getSiteUrl } from "@/lib/site-url";
import { getSiteConfig } from "@/lib/site-config";
import { htmlLang, type Locale } from "@/lib/i18n";

export const dynamic = "force-dynamic";

interface SitemapRow {
  url: string;
  lastModified?: Date;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = await getSiteUrl();
  if (!base) return [];
  const { locales } = await getSiteConfig();
  const entries: MetadataRoute.Sitemap = [];
  const seen = new Set<string>();

  // 按语言收集可发布文档，去掉语言前缀的 slug 相同时互为 hreflang 翻译。
  const bySlug = new Map<string, Partial<Record<Locale, SitemapRow>>>();
  for (const locale of locales) {
    for await (const { docs } of publishedDirectories(locale)) {
      for (const doc of docs) {
        const url = base + doc.urlPath;
        if (seen.has(url)) continue;
        const meta = await getDocMetadata(doc);
        if (!meta?.indexable) continue;
        const modified = Date.parse(meta.frontmatter.updatedAt ?? "");
        const slug = doc.sourcePath.slice(locale.length + 1);
        const row = bySlug.get(slug) ?? {};
        row[locale] = { url, lastModified: Number.isFinite(modified) ? new Date(modified) : doc.mtime };
        bySlug.set(slug, row);
        seen.add(url);
      }
    }
  }

  const multi = locales.length > 1;

  // 各语言的首页与 API 说明页是固定入口。
  for (const locale of locales) {
    const languages = multi
      ? { languages: Object.fromEntries(locales.map((l) => [htmlLang(l), `${base}/${l}`])) }
      : undefined;
    entries.push({ url: `${base}/${locale}`, alternates: languages });
    entries.push({ url: `${base}/${locale}/api`, alternates: languages });
  }

  for (const row of bySlug.values()) {
    for (const locale of locales) {
      const entry = row[locale];
      if (!entry) continue;
      const languages = multi
        ? { languages: Object.fromEntries(locales.filter((l) => row[l]).map((l) => [htmlLang(l), row[l]!.url])) }
        : undefined;
      entries.push({ url: entry.url, lastModified: entry.lastModified, alternates: languages });
    }
  }
  return entries;
}
