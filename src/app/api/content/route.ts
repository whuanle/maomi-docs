import { NextRequest, NextResponse } from "next/server";
import { formatDocContent, resolveDoc } from "@/lib/docs-api";
import {
  checkDocsApiRateLimit,
  createRateLimitHeaders,
  extractClientIp,
  runDocReadTask,
  ServerBusyError,
} from "@/lib/server-protection";

export const dynamic = "force-dynamic";

/**
 * AI 友好的单篇文档正文接口。
 * 传 path=/{locale}/{moduleId}/{slug}，或 moduleId + slug (+ 可选 locale)。
 */
export async function GET(request: NextRequest) {
  const rateLimit = checkDocsApiRateLimit(extractClientIp(request.headers));
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "rate_limited" },
      { status: 429, headers: createRateLimitHeaders(rateLimit) },
    );
  }

  const { searchParams } = new URL(request.url);
  const path = (searchParams.get("path") ?? "").trim();
  const moduleId = searchParams.get("moduleId");
  const slug = searchParams.get("slug");
  const locale = searchParams.get("locale");

  if (!path && !(moduleId && slug)) {
    return NextResponse.json(
      { error: "missing_path", message: "Provide path, or moduleId + slug." },
      { status: 400, headers: createRateLimitHeaders(rateLimit) },
    );
  }

  try {
    const doc = await runDocReadTask(() =>
      resolveDoc({ path, moduleId, slug, locale }),
    );

    if (!doc) {
      return NextResponse.json(
        { error: "not_found" },
        { status: 404, headers: createRateLimitHeaders(rateLimit) },
      );
    }

    return NextResponse.json(formatDocContent(doc), {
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

    console.error("content error:", error);
    return NextResponse.json(
      { error: "internal_error" },
      { status: 500, headers: createRateLimitHeaders(rateLimit) },
    );
  }
}
