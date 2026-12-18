import { getDocMetadata, listModules, publishedDirectories } from "@/lib/docs";
import { loadHomePageMdx } from "@/lib/homepage";
import { digest, syncIndexNow, verificationKey } from "@/lib/indexnow";
import { getSiteConfig, getSiteInfo } from "@/lib/site-config";
import { getSiteUrl } from "@/lib/site-url";

async function manifest() {
  const { locales } = await getSiteConfig();
  const pages: Record<string, string> = {};
  let modulesTotal = 0;

  // 每个语言一份发布清单：入口页用语言专属站名与首页，文档用各自的标题摘要。
  for (const locale of locales) {
    const [home, site, modules] = await Promise.all([
      loadHomePageMdx(locale), getSiteInfo(locale), listModules(locale),
    ]);
    pages[`/${locale}`] = digest([home, site.title, site.description, modules]);
    pages[`/${locale}/api`] = digest([site.title, Boolean(process.env.MCP_AUTH_TOKEN)]);
    modulesTotal += modules.length;
    let count = 0;
    for await (const { docs } of publishedDirectories(locale)) {
      count++;
      for (const ref of docs) {
        const meta = await getDocMetadata(ref);
        if (!meta) throw new Error("读取文档失败，停止同步");
        if (meta.indexable) pages[ref.urlPath] = digest([
          site.title, site.siteConfig.author, meta.searchTitle, meta.summary, meta.contentHash,
        ]);
      }
    }
    if (count !== modules.length) throw new Error("发布目录不完整");
  }
  if (modulesTotal === 0 || Object.keys(pages).length <= 2 * locales.length) throw new Error("发布目录不完整");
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
    return await syncIndexNow(await getSiteUrl(), key, await manifest(), preview);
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
      if (result && (result.submitted)) console.info("[IndexNow]", result);
    } catch (error) {
      console.error("[IndexNow]", error instanceof Error ? error.message : "自动同步失败");
    } finally {
      // 从本轮结束起计时，大批量验证时不会堆积任务。
      setTimeout(tick, period).unref();
    }
  };
  setTimeout(tick, 5000).unref();
}
