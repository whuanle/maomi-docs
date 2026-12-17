import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { syncInterval } from "../src/lib/indexnow-publisher";
import { changes, syncIndexNow } from "../src/lib/indexnow";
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

test("首发只建基线，变更去重，错误可恢复，202 不重复推送", async () => {
  const dir = await mkdtemp(join(tmpdir(), "indexnow-"));
  const site = "https://example.org";
  const key = randomBytes(16).toString("hex");
  const sent: string[][] = [];
  let online = false;
  const statuses = [403, 429, 202, 200];
  const mockFetch: typeof fetch = async (url, init) => {
    if (String(url) === site + "/" + key + ".txt") return new Response(key);
    if (String(url).startsWith(site + "/zh")) {
      if (!online) return new Response(null, { status: 500 });
      if (String(url).endsWith("/old")) return new Response(null, { status: 308 });
      return new Response("<html><body>article</body></html>");
    }
    assert.equal(String(url), "https://api.indexnow.org/indexnow");
    const payload = JSON.parse(String(init?.body));
    assert.equal(payload.host, "example.org");
    assert.equal(payload.keyLocation, site + "/" + key + ".txt");
    sent.push(payload.urlList);
    return new Response(null, { status: statuses.shift() });
  };
  const sync = (pages: Record<string, string>, preview = false) => syncIndexNow(site, key, pages, dir, preview, mockFetch);
  try {
    const before = { "/zh": "a", "/zh/old": "b" };
    const after = { "/zh": "c", "/zh/new": "b" };
    assert.equal((await sync(before)).submitted, 0);
    assert.equal((await sync(after, true)).submitted, 0);
    await assert.rejects(sync(after), /线上状态/);
    assert.equal(sent.length, 0);
    online = true;
    await assert.rejects(sync(after), /403/);
    assert.deepEqual((await sync(after)).batches, [202]);
    assert.deepEqual(sent[2], [site + "/zh", site + "/zh/new", site + "/zh/old"]);
    assert.equal((await sync(after)).submitted, 0);
    assert.equal(sent.length, 3);
    assert.equal((await sync({ ...after, "/zh/new": "different" })).submitted, 1);
    await assert.rejects(sync({ ...after, "//bad.org/zh": "x" }), /站内地址/);
    assert.throws(() => changes(before, {}), /大幅缩减/);
  } finally {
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
