import { verificationKey } from "@/lib/indexnow";

export async function GET(_: Request, context: { params: Promise<{ key: string }> }) {
  const key = verificationKey();
  if (!key || (await context.params).key !== key) return new Response(null, { status: 404 });
  return new Response(key, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
