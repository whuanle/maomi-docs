import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

export function verificationKey() {
  const key = process.env.INDEXNOW_KEY?.trim();
  return key && /^[a-zA-Z0-9-]{8,128}$/.test(key) ? key : undefined;
}

export function digest(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

type Manifest = Record<string, string>;
interface State {
  pages: Manifest;
  lastBatch?: { at: string; count: number; status: number };
}

export function changes(before: Manifest, after: Manifest) {
  const removed = Object.keys(before).filter((key) => !(key in after));
  if (removed.length > Math.max(1, Object.keys(before).length * 0.25)) {
    throw new Error("目录大幅缩减，请核查挂载和发布清单");
  }
  return [...Object.keys(after).filter((key) => before[key] !== after[key]), ...removed];
}

async function submit(origin: string, key: string, urls: string[], send: typeof fetch) {
  const payload = JSON.stringify({
    host: new URL(origin).host, key, keyLocation: origin + "/" + key + ".txt", urlList: urls,
  });
  for (let attempt = 0; ; attempt++) {
    const response = await send("https://api.indexnow.org/indexnow", {
      method: "POST", headers: { "Content-Type": "application/json; charset=utf-8" },
      body: payload, redirect: "error", signal: AbortSignal.timeout(10000),
    }).catch(() => null);
    const status = response?.status ?? 0;
    await response?.body?.cancel();
    if (status === 200 || status === 202) return status;
    const wait = Number(response?.headers.get("retry-after"));
    if ((status && status < 500 && status !== 429) || attempt >= 2 || wait > 15) {
      throw new Error(`IndexNow HTTP ${status || "网络错误"}，保留未发送的差异`);
    }
    await sleep(Math.max(1000 * 2 ** attempt, wait * 1000 || 0));
  }
}

// 已接收的批次才写回基线。失败后重新执行时从未确认的差异继续。
export async function syncIndexNow(
  origin: string, key: string, pages: Manifest, dir: string, preview: boolean, send = fetch,
) {
  const site = new URL(origin);
  if (site.protocol !== "https:" || site.origin !== origin || !Object.keys(pages).length) {
    throw new Error("需要有效的 HTTPS 站点和非空发布清单");
  }
  const file = path.join(dir, "indexnow-" + digest(origin) + ".json");
  let state: State | undefined;
  try {
    state = JSON.parse(await fs.readFile(file, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  async function save(data: State) {
    await fs.mkdir(dir, { recursive: true });
    const temp = file + "." + randomUUID();
    await fs.writeFile(temp, JSON.stringify(data), "utf8");
    await fs.rename(temp, file);
  }
  if (!state) {
    if (!preview) await save({ pages });
    return { baseline: true, preview, count: Object.keys(pages).length, submitted: 0 };
  }
  const paths = changes(state.pages, pages);
  for (const item of paths) {
    const url = new URL(item, origin);
    if (url.origin !== origin || !/^\/zh(?:\/|$)/.test(url.pathname) || url.search || url.hash) {
      throw new Error("清单包含无效的站内地址");
    }
  }
  if (preview) return { preview, paths, submitted: 0 };

  // 目录变更应当已经对公网生效。验证失败时保留基线，等待下一次发布任务。
  if (paths.length) {
    const verification = await send(origin + "/" + key + ".txt", {
      redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(10000),
    });
    if (verification.status !== 200 || (await verification.text()).trim() !== key) {
      throw new Error("IndexNow 验证文件尚不可用");
    }
  }
  const batches: number[] = [];
  for (let i = 0; i < paths.length; i += 10000) {
    const batch = paths.slice(i, i + 10000);
    for (let offset = 0; offset < batch.length; offset += 4) {
      await Promise.all(batch.slice(offset, offset + 4).map(async (item) => {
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
    const status = await submit(origin, key, batch.map((item) => new URL(item, origin).href), send);
    for (const item of batch) {
      if (item in pages) state.pages[item] = pages[item];
      else delete state.pages[item];
    }
    state.lastBatch = { at: new Date().toISOString(), count: batch.length, status };
    await save(state);
    batches.push(status);
  }
  return { preview, submitted: paths.length, batches, lastBatch: state.lastBatch };
}
