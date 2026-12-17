import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { syncInterval } from "../src/lib/indexnow-publisher";
import { getAnalyticsHandle, runWithReader } from "../src/lib/analytics/duckdb";
import { closeStats, recordLike, getStats } from "../src/lib/analytics/store";
import { changes, digest, syncIndexNow } from "../src/lib/indexnow";
import { GET } from "../src/app/api/indexnow/[key]/route";
import { POST } from "../src/app/api/indexnow/route";

test("公开验证值无法触发推送，未配置时关闭", async () => {
  const key = randomBytes(16).toString("hex");
  delete process.env.INDEXNOW_KEY;
  const get = (value: string) => GET(new Request("https://example.org"), { params: Promise.resolve({ key: value }) });
  assert.equal((await get(key)).status, 404);
  process.env.INDEXNOW_KEY = key;
  process.env.INDEXNOW_TOKEN = randomBytes(32).toString("hex");
  assert.equal((await get(key)).status, 200);
  assert.equal(await (await get(key)).text(), key);
  assert.equal((await get("other")).status, 404);
  assert.equal((await POST(new Request("https://example.org", {
    method: "POST", headers: { Authorization: "Bearer " + key },
  }))).status, 403);
});

test("旧快照首次全量，失败重试、跨重启去重、增删改和统计共用一库", async () => {
  const dir = await mkdtemp(join(tmpdir(), "indexnow-"));
  const oldDir = process.env.STATS_DIR;
  process.env.STATS_DIR = dir;
  const site = "https://example.org";
  const key = randomBytes(16).toString("hex");
  const sent: string[][] = [];
  let online = false;
  const statuses = [403, 429, 202, 200, 200];
  const mockFetch: typeof fetch = async (url, init) => {
    if (String(url) === site + "/" + key + ".txt") {
      // 若持有全局写队列等待网络，这里会死锁。
      await recordLike("/zh", "same-visitor");
      return new Response(key);
    }
    if (String(url).startsWith(site + "/zh")) {
      if (!online) return new Response(null, { status: 500 });
      if (String(url).endsWith("/old") && sent.length >= 3) return new Response(null, { status: 308 });
      return new Response("<html><body>article</body></html>");
    }
    assert.equal(String(url), "https://api.indexnow.org/indexnow");
    const payload = JSON.parse(String(init?.body));
    assert.equal(payload.host, "example.org");
    assert.equal(payload.keyLocation, site + "/" + key + ".txt");
    sent.push(payload.urlList);
    return new Response(null, { status: statuses.shift() });
  };
  const sync = (pages: Record<string, string>, preview = false) => syncIndexNow(site, key, pages, preview, mockFetch);
  try {
    const before = { "/zh": "a", "/zh/old": "b" };
    const after = { "/zh": "c", "/zh/new": "b" };
    await writeFile(join(dir, "indexnow-" + digest(site) + ".json"), JSON.stringify({ pages: before }));
    const preview = await sync(before, true);
    assert.deepEqual(preview.paths, ["/zh", "/zh/old"]);
    assert.equal(preview.lastBatch, null);
    assert.equal(sent.length, 0);
    await assert.rejects(sync(before), /线上状态/);
    online = true;
    await assert.rejects(sync(before), /403/);
    const initial = await sync(before);
    assert.equal(initial.full, true);
    assert.deepEqual(initial.batches, [202]);
    assert.deepEqual(sent[2], [site + "/zh", site + "/zh/old"]);
    await closeStats();
    assert.equal((await sync(before)).submitted, 0);
    assert.equal((await sync(before, true)).lastBatch?.state, "pending_verification");
    assert.equal(sent.length, 3);
    assert.equal((await sync(after)).submitted, 3);
    assert.deepEqual(sent[3], [site + "/zh", site + "/zh/new", site + "/zh/old"]);
    assert.equal((await sync(after)).submitted, 0);
    assert.equal((await sync({ ...after, "/zh/new": "different" })).submitted, 1);
    assert.equal((await getStats("/zh")).like, 1);
    assert.equal((await getAnalyticsHandle()).dbPath, join(dir, "stats.duckdb"));
    assert.deepEqual((await readdir(dir)).filter((f) => f.endsWith(".duckdb")), ["stats.duckdb"]);
    await runWithReader(async (conn) => {
      const query = async (sql: string) => (await conn.runAndReadAll(sql)).getRowsJson();
      assert.deepEqual(await query("SELECT http_status FROM indexnow_attempts ORDER BY recorded_at, attempt"),
        [[403], [429], [202], [200], [200]]);
      assert.deepEqual(await query("SELECT state, url_count FROM indexnow_batches ORDER BY started_at"),
        [["failed", 2], ["failed", 2], ["pending_verification", 2], ["accepted", 3], ["accepted", 1]]);
      assert.deepEqual(await query("SELECT doc_path, content_hash FROM indexnow_current ORDER BY doc_path"),
        [["/zh", "c"], ["/zh/new", "different"], ["/zh/old", null]]);
      assert.deepEqual(await query("SELECT change_type FROM indexnow_urls WHERE content_hash IS NULL"), [["deleted"]]);
    });
    await assert.rejects(sync({ ...after, "//bad.org/zh": "x" }), /站内地址/);
    assert.throws(() => changes(before, {}), /大幅缩减/);
  } finally {
    await closeStats();
    if (oldDir === undefined) delete process.env.STATS_DIR;
    else process.env.STATS_DIR = oldDir;
    await rm(dir, { recursive: true, force: true });
  }
});

test("自动同步需显式配置且限制检查频率", () => {
  for (const value of [undefined, "", "0", "59", "-1", "60.5", "86401", "invalid"]) {
    assert.equal(syncInterval(value), 0);
  }
  assert.equal(syncInterval("60"), 60000);
  assert.equal(syncInterval("300"), 300000);
  assert.equal(syncInterval("86400"), 86400000);
});
