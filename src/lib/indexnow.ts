import { createHash } from "node:crypto";
import { beginBatch, failCheck, recordAttempt, submissionState, type Manifest } from "./analytics/indexnow";
import { setTimeout as sleep } from "node:timers/promises";

export function verificationKey() {
  const key = process.env.INDEXNOW_KEY?.trim();
  return key && /^[a-zA-Z0-9-]{8,128}$/.test(key) ? key : undefined;
}

export function digest(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

export function changes(before: Manifest, after: Manifest) {
  const removed = Object.keys(before).filter((key) => !(key in after));
  if (removed.length > Math.max(1, Object.keys(before).length * 0.25)) {
    throw new Error("目录大幅缩减，请核查挂载和发布清单");
  }
  return [...Object.keys(after).filter((key) => before[key] !== after[key]), ...removed];
}

async function submit(id: string, origin: string, key: string, urls: string[], send: typeof fetch) {
  const payload = JSON.stringify({
    host: new URL(origin).host, key, keyLocation: origin + "/" + key + ".txt", urlList: urls,
  });
  for (let attempt = 0; ; attempt++) {
    const response = await send("https://api.indexnow.org/indexnow", {
      method: "POST", headers: { "Content-Type": "application/json; charset=utf-8" },
      body: payload, redirect: "error", signal: AbortSignal.timeout(10000),
    }).catch(() => null);
    const status = response?.status ?? 0;
    await response?.body?.cancel().catch(() => undefined);
    const header = response?.headers.get("retry-after");
    const wait = header && !/^\d+$/.test(header)
      ? (Date.parse(header) - Date.now()) / 1000 : Number(header);
    const retry = (status === 0 || status === 429 || status >= 500) && attempt < 2 && !(wait > 15);
    await recordAttempt(id, attempt + 1, status, retry);
    if (status === 200 || status === 202) return status;
    if (!retry) throw new Error(`IndexNow HTTP ${status || "网络错误"}，保留未发送的差异`);
    await sleep(Math.max(1000 * 2 ** attempt, wait * 1000 || 0));
  }
}

async function verifyPages(origin: string, batch: string[], pages: Manifest, send: typeof fetch) {
  // 请求自身页面时限制并发，单独检查 404、重定向和 noindex。
  for (let offset = 0; offset < batch.length; offset += 3) {
    await Promise.all(batch.slice(offset, offset + 3).map(async (item) => {
      const res = await send(new URL(item, origin), {
        redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(15000),
      });
      const removed = !(item in pages);
      if (res.status === 200) {
        const html = await res.text();
        const blocked = /<meta\s+name=["']robots["'][^>]*\bnoindex\b/i.test(html);
        if (blocked === removed && html.includes("<html")) return;
      } else {
        await res.body?.cancel();
        if (removed && [301, 308, 404, 410].includes(res.status)) return;
      }
      throw new Error(`线上状态与清单不一致 ${item} (${res.status})`);
    }));
  }
}

export async function syncIndexNow(
  origin: string, key: string, pages: Manifest, preview: boolean, send = fetch,
) {
  const site = new URL(origin);
  if (site.protocol !== "https:" || site.origin !== origin || !Object.keys(pages).length) {
    throw new Error("需要有效的 HTTPS 站点和非空发布清单");
  }
  // 旧 JSON 只保存本地快照，无法证明哪些地址已经收到回执。
  const { pages: previous, lastBatch } = await submissionState(origin);
  const full = !Object.keys(previous).length;
  const paths = changes(previous, pages);
  for (const item of paths) {
    const url = new URL(item, origin);
    if (!item.startsWith("/zh") || url.origin !== origin || !/^\/zh(?:\/|$)/.test(url.pathname) || url.search || url.hash) {
      throw new Error("清单包含无效的站内地址");
    }
  }
  if (preview) return { preview, full, paths, submitted: 0, lastBatch };

  const batches: number[] = [];
  for (let i = 0; i < paths.length; i += 10000) {
    const batch = paths.slice(i, i + 10000);
    const id = await beginBatch(origin, batch, previous, pages, full);
    // 网络请求不占用共享写队列。先持久化清单，只有 200/202 才进入下轮比较。
    let phase = "key";
    try {
      if (i === 0) {
        const verification = await send(origin + "/" + key + ".txt", {
          redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(10000),
        });
        if (verification.status !== 200 || (await verification.text()).trim() !== key) {
          throw new Error("IndexNow 验证文件尚不可用");
        }
      }
      phase = "pages";
      await verifyPages(origin, batch, pages, send);
    } catch (error) {
      const reason = error instanceof Error && error.message.startsWith("线上状态")
        ? error.message : phase === "key" ? "IndexNow 验证文件尚不可用" : "线上页面校验失败";
      await failCheck(id, reason);
      throw new Error(reason);
    }
    batches.push(await submit(id, origin, key, batch.map((item) => new URL(item, origin).href), send));
  }
  return { preview, full, submitted: paths.length, batches,
    lastBatch: paths.length ? (await submissionState(origin)).lastBatch : lastBatch };
}
