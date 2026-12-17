import type { MetadataRoute } from "next";
import { getDocMetadata, publishedDirectories } from "@/lib/docs";
import { getSiteUrl } from "@/lib/site-url";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = await getSiteUrl();
  if (!base) return [];
  const entries: MetadataRoute.Sitemap = [{ url: base + "/zh" }, { url: base + "/zh/api" }];
  const seen = new Set(entries.map((entry) => entry.url));
  for await (const { docs } of publishedDirectories("zh")) {
    for (const doc of docs) {
      const url = base + doc.urlPath;
      if (seen.has(url)) continue;
      const meta = await getDocMetadata(doc);
      if (!meta?.indexable) continue;
      const modified = Date.parse(meta.frontmatter.updatedAt ?? "");
      entries.push({ url, lastModified: Number.isFinite(modified) ? new Date(modified) : doc.mtime });
      seen.add(url);
    }
  }
  return entries;
}
