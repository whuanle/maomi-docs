import { NextRequest, NextResponse } from "next/server";
import { MAX_QUERY_LENGTH, sanitizeLocale, SEARCH_PAGE_SIZE } from "@/contracts/docs";
import { searchDocsPage } from "@/lib/search";
import {
  checkSearchRateLimit,
  createRateLimitHeaders,
  extractClientIp,
  ServerBusyError,
} from "@/lib/server-protection";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q")?.trim() || "";
  const locale = sanitizeLocale(searchParams.get("locale"));
  const clientIp = extractClientIp(request.headers);
  const rateLimit = checkSearchRateLimit(clientIp);

  if (!query) {
    return NextResponse.json({ results: [], total: 0 });
  }

  if (query.length > MAX_QUERY_LENGTH) {
    return NextResponse.json({ results: [], error: "query_too_long" }, { status: 400 });
  }

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { results: [], error: "rate_limited" },
      {
        status: 429,
        headers: createRateLimitHeaders(rateLimit),
      },
    );
  }

  try {
    const page = await searchDocsPage({
      query,
      locale,
      offset: Number(searchParams.get("offset")),
      limit: SEARCH_PAGE_SIZE,
      signal: request.signal,
    });

    return NextResponse.json(
      page,
      {
        headers: createRateLimitHeaders(rateLimit),
      },
    );
  } catch (error) {
    if (request.signal.aborted) return new NextResponse(null, { status: 499 });
    if (error instanceof ServerBusyError) {
      return NextResponse.json(
        { results: [], error: "server_busy" },
        {
          status: 503,
          headers: {
            ...createRateLimitHeaders(rateLimit),
            "Retry-After": "1",
          },
        },
      );
    }

    console.error("搜索错误:", error);
    return NextResponse.json(
      { results: [] },
      {
        status: 500,
        headers: createRateLimitHeaders(rateLimit),
      },
    );
  }
}
