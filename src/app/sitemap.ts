import type { MetadataRoute } from "next";
import { getDocMetadata, publishedDirectories } from "@/lib/docs";
import { getSiteUrl } from "@/lib/site-url";

export const dynamic = "force-dynamic";

function parseDate(value: unknown): Date | undefined {
  if (typeof value !== "string" && typeof value !== "number") {
    return undefined;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = await getSiteUrl();
  const now = new Date();
  const entries: MetadataRoute.Sitemap = [];

  // 首页
  entries.push({
    url: baseUrl ? `${baseUrl}/zh` : "/zh",
    lastModified: now,
    changeFrequency: "daily",
    priority: 1.0,
  });

  entries.push({ url: `${baseUrl}/zh/api`, changeFrequency: "monthly", priority: 0.8 });

  for await (const content of publishedDirectories("zh")) {
    const { moduleMeta } = content;
    // 模块落地页
    const readmeDoc = content.docs.find(
      (d) => d.fileName.toLowerCase() === "readme.md",
    );
    const readme = readmeDoc ? await getDocMetadata(readmeDoc) : null;
    entries.push({
      url: baseUrl ? `${baseUrl}/zh/${moduleMeta.id}` : `/zh/${moduleMeta.id}`,
      lastModified: parseDate(readme?.frontmatter.updatedAt) ?? readmeDoc?.mtime ?? now,
      changeFrequency: "weekly",
      priority: 0.8,
    });

    // 各文档页
    for (const doc of content.docs) {
      const meta = await getDocMetadata(doc);
      entries.push({
        url: baseUrl ? `${baseUrl}${doc.urlPath}` : doc.urlPath,
        lastModified: parseDate(meta?.frontmatter.updatedAt) ?? doc.mtime,
        changeFrequency: "monthly",
        priority: 0.6,
      });
    }
  }

  return entries;
}
