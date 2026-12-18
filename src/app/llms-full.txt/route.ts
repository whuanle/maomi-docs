import { handleLlmsFull } from "@/lib/llms-render";
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return handleLlmsFull(request, "zh");
}
