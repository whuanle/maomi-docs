import type { NextRequest } from "next/server";
import { parseDocPath } from "@/contracts/docs";
import { getDocBySlug } from "@/lib/docs";
import { appendNotice, copyNotice } from "@/lib/document-attribution";
import { getSiteInfo } from "@/lib/site-config";
import { getSiteUrl } from "@/lib/site-url";
import {
  checkDocsApiRateLimit, createRateLimitHeaders, extractClientIp, runDocReadTask, ServerBusyError,
} from "@/lib/server-protection";

// 复制需要完整原文，不能复用会截断长文、移除 frontmatter 的 AI 正文接口。
export async function GET(request: NextRequest) {
  const limit = checkDocsApiRateLimit(extractClientIp(request.headers));
  const headers = {
    ...createRateLimitHeaders(limit),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  };
  const reject = (status: number) => new Response(null, { status, headers });
  if (!limit.allowed) return reject(429);

  const path = request.nextUrl.searchParams.get("path") ?? "";
  const parsed = parseDocPath(path);
  if (!parsed) return reject(400);
  const { locale, moduleId, slug } = parsed;
  try {
    return await runDocReadTask(async () => {
      const site = await getSiteInfo(locale);
      const { locales, author, copyMarkdownAttribution, documentLicense } = site.siteConfig;
      if (!locales.some(value => value === locale)) return reject(404);
      const doc = await getDocBySlug(locale, moduleId, slug);
      if (!doc || doc.urlPath !== path) return reject(404);

      const notice = copyNotice({
        author: author || site.title,
        url: (await getSiteUrl()) + doc.urlPath,
        license: documentLicense,
        copy: copyMarkdownAttribution,
      }, locale, request.nextUrl.origin);
      return new Response(appendNotice(doc.contentRaw, notice), {
        headers: { ...headers, "Content-Type": "text/markdown; charset=utf-8" },
      });
    });
  } catch (error) {
    if (error instanceof ServerBusyError) return reject(503);
    throw error;
  }
}
