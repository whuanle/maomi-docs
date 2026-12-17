import { timingSafeEqual } from "node:crypto";
import { verificationKey } from "@/lib/indexnow";
import { publishIndexNow } from "@/lib/indexnow-publisher";

export const dynamic = "force-dynamic";

// 仅由部署任务主动触发，拒绝调用者提供目标主机或 URL 列表。
export async function POST(request: Request) {
  const key = verificationKey();
  const token = process.env.INDEXNOW_TOKEN;
  if (!key || !token || token.length < 24 || key === token) return new Response(null, { status: 404 });
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from("Bearer " + token);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return new Response(null, { status: 403 });
  }
  try {
    const preview = new URL(request.url).searchParams.get("mode") !== "sync";
    const result = await publishIndexNow(key, preview);
    return result ? Response.json(result) : new Response(null, { status: 409 });
  } catch (error) {
    console.error("[IndexNow]", error instanceof Error ? error.message : "同步失败");
    return Response.json({ error: "indexnow_sync_failed" }, { status: 503 });
  }
}
