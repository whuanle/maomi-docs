import path from "node:path";
import { getDocMetadata, listModules, publishedDirectories } from "@/lib/docs";
import { loadHomePageMdx } from "@/lib/homepage";
import { digest, syncIndexNow, verificationKey } from "@/lib/indexnow";
import { getSiteConfig } from "@/lib/site-config";
import { getSiteUrl } from "@/lib/site-url";

async function manifest() {
  const [home, site, modules] = await Promise.all([loadHomePageMdx(), getSiteConfig(), listModules()]);
  const pages: Record<string, string> = {
    "/zh": digest([home, site.title, site.description, modules]),
    "/zh/api": digest([site.title, Boolean(process.env.MCP_AUTH_TOKEN)]),
  };
  let count = 0;
  for await (const { docs } of publishedDirectories("zh")) {
    count++;
    for (const ref of docs) {
      const meta = await getDocMetadata(ref);
      if (!meta) throw new Error("读取文档失败，停止同步");
      if (meta.indexable) pages[ref.urlPath] = digest([
        site.title, site.author, meta.searchTitle, meta.summary, meta.contentHash,
      ]);
    }
  }
  if (count !== modules.length || Object.keys(pages).length <= 2) throw new Error("发布目录不完整");
  return pages;
}

// Next.js 启动钩子与 API 路由可能分属不同的服务端 bundle，共享进程内状态。
const runtime = globalThis as typeof globalThis & {
  __maomiIndexNow?: { busy: boolean; started: boolean };
};
const publisher = (runtime.__maomiIndexNow ??= { busy: false, started: false });

export async function publishIndexNow(key: string, preview: boolean) {
  if (publisher.busy) return null;
  publisher.busy = true;
  try {
    const dir = process.env.STATS_DIR || path.join(process.cwd(), "data");
    return await syncIndexNow(await getSiteUrl(), key, await manifest(), dir, preview);
  } finally {
    publisher.busy = false;
  }
}

export function syncInterval(value: string | undefined) {
  const seconds = Number(value);
  return Number.isSafeInteger(seconds) && seconds >= 60 && seconds <= 86400 ? seconds * 1000 : 0;
}

export function startIndexNow() {
  const key = verificationKey();
  const period = syncInterval(process.env.INDEXNOW_INTERVAL_SECONDS);
  if (publisher.started || !key || !period) return;
  publisher.started = true;

  const tick = async () => {
    try {
      const result = await publishIndexNow(key, false);
      if (result && (result.baseline || result.submitted)) console.info("[IndexNow]", result);
    } catch (error) {
      console.error("[IndexNow]", error instanceof Error ? error.message : "自动同步失败");
    } finally {
      // 从本轮结束起计时，大批量验证时不会堆积任务。
      setTimeout(tick, period).unref();
    }
  };
  setTimeout(tick, 5000).unref();
}
