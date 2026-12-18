import { handleLlmsIndex } from "@/lib/llms-render";

export const dynamic = "force-dynamic";

export async function GET(request: Parameters<typeof handleLlmsIndex>[0]) {
  return handleLlmsIndex(request, "zh");
}
