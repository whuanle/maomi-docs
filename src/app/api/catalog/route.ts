import { NextRequest, NextResponse } from "next/server";
import { buildDocCatalogIndex } from "@/lib/docs-api";
import { sanitizeLocale } from "@/lib/search";
import {
  checkDocsApiRateLimit,
  createRateLimitHeaders,
  extractClientIp,
  runDocReadTask,
  ServerBusyError,
} from "@/lib/server-protection";

export const dynamic = "force-dynamic";

/**
 * AI 友好的文档目录接口。
 * 与 /api/content 共享 docs-api 限流桶，返回全部模块与文档路径，方便 AI 先发现再取正文。
 */
export async function GET(request: NextRequest) {
  const rateLimit = checkDocsApiRateLimit(extractClientIp(request.headers));
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "rate_limited" },
      { status: 429, headers: createRateLimitHeaders(rateLimit) },
    );
  }

  const locale = sanitizeLocale(new URL(request.url).searchParams.get("locale"));

  try {
    const catalog = await runDocReadTask(() => buildDocCatalogIndex(locale));
    return NextResponse.json(catalog, {
      headers: createRateLimitHeaders(rateLimit),
    });
  } catch (error) {
    if (error instanceof ServerBusyError) {
      return NextResponse.json(
        { error: "server_busy" },
        {
          status: 503,
          headers: { ...createRateLimitHeaders(rateLimit), "Retry-After": "1" },
        },
      );
    }

    console.error("catalog error:", error);
    return NextResponse.json(
      { error: "internal_error" },
      { status: 500, headers: createRateLimitHeaders(rateLimit) },
    );
  }
}
