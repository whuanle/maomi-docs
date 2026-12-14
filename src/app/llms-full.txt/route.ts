import { NextRequest, NextResponse } from "next/server";
import { stripFrontmatter } from "@/lib/doc-summary";
import { publishedDirectories, readDocument } from "@/lib/docs";
import { getSiteConfig } from "@/lib/site-config";
import { getSiteUrl } from "@/lib/site-url";
import {
  checkLlmRateLimit,
  createRateLimitHeaders,
  extractClientIp,
} from "@/lib/server-protection";

export const dynamic = "force-dynamic";

// 单文档正文截断上限，避免极长内容撑爆响应
const MAX_BODY_CHARS = 20_000;
const TEXT_CACHE_CONTROL =
  "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400";

export async function GET(request: NextRequest) {
  // llms-full.txt 是全量正文导出，与 llms.txt 共享限流桶，防止被廉价脚本拉垮
  const rateLimit = checkLlmRateLimit(extractClientIp(request.headers));

  if (!rateLimit.allowed) {
    return new NextResponse("Too Many Requests", {
      status: 429,
      headers: {
        ...createRateLimitHeaders(rateLimit),
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  const [baseUrl, config] = await Promise.all([getSiteUrl(), getSiteConfig()]);
  async function* exportText() {
    yield `# ${config.title}\n\n> ${config.description}\n\n`;
    for await (const { moduleMeta: module, docs } of publishedDirectories("zh")) {
      if (!docs.length) continue;
      const description = module.description ? `\n\n${module.description}` : "";
      yield `================================\n\n# 模块：${module.title}${description}\n\n`;
      for (const ref of docs) {
        if (request.signal.aborted) return;
        const doc = await readDocument(ref);
        if (!doc) continue;
        const title = doc.frontmatter.title || doc.displayName;
        const body = stripFrontmatter(doc.contentRaw);
        const trimmed = body.length > MAX_BODY_CHARS
          ? `${body.slice(0, MAX_BODY_CHARS)}\n\n[内容已截断，完整内容见来源链接]`
          : body;
        yield `--------------------------------\n\n标题：${title}\n来源：${baseUrl}${doc.urlPath}\n\n${trimmed}\n\n`;
      }
    }
  }

  const chunks = exportText();
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const chunk = await chunks.next();
      if (chunk.done) controller.close();
      else controller.enqueue(encoder.encode(chunk.value));
    },
    async cancel() {
      await chunks.return();
    },
  });
  return new NextResponse(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": TEXT_CACHE_CONTROL,
      ...createRateLimitHeaders(rateLimit),
    },
  });
}
