import type { NextRequest } from "next/server";
import { handleLlmsIndex } from "@/lib/llms-render";
import { isSupportedLocale } from "@/lib/site-config";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ locale: string; moduleId: string }> },
) {
  const { locale, moduleId } = await params;
  if (!(await isSupportedLocale(locale))) return new Response("Not Found", { status: 404 });
  return handleLlmsIndex(request, locale, moduleId);
}
