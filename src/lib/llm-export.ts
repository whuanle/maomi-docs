import { createHash } from "node:crypto";
import { publishedDirectories } from "./docs";
import { getSiteConfig } from "./site-config";
import { getSiteUrl } from "./site-url";

// 先验证发布清单和文件版本。命中时无需读取 Markdown，也不用缓存整站正文。
export async function prepareExport(kind: "index" | "full", request: Request) {
  const [baseUrl, siteConfig] = await Promise.all([getSiteUrl(), getSiteConfig()]);
  const hash = createHash("sha256").update(JSON.stringify([
    "v1", kind, baseUrl, siteConfig.title, siteConfig.description, siteConfig.headerLinks,
  ]));
  const directories = [];
  for await (const { moduleMeta, docs } of publishedDirectories("zh")) {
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
  return { baseUrl, siteConfig, directories, headers, unchanged };
}
