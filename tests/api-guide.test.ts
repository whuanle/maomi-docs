import assert from "node:assert/strict";
import { test } from "node:test";
import { mcpConfig, requestOrigin, rpcCommand, rpcExamples } from "../src/lib/api-guide";

test("地址保留本机端口、IPv6 和代理公开的协议及域名", () => {
  assert.equal(requestOrigin(new Headers({ host: "localhost:3008" })), "http://localhost:3008");
  assert.equal(requestOrigin(new Headers({ host: "[::1]:8000" })), "http://[::1]:8000");
  assert.equal(requestOrigin(new Headers({
    host: "internal:3000",
    "x-forwarded-host": "docs.example.org:8443, internal",
    "x-forwarded-proto": "https, http",
  })), "https://docs.example.org:8443");
  assert.equal(requestOrigin(new Headers({ host: "localhost", "x-forwarded-host": "a/path" })), "http://localhost");
});

test("两种客户端配置和全部调用示例使用本站地址，按鉴权状态添加令牌占位符", () => {
  const origin = "https://docs.example.org:8443";
  for (const auth of [true, false]) {
    const http = JSON.parse(mcpConfig(origin, "HTTP", auth)).mcpServers["maomi-docs"];
    const stdio = JSON.parse(mcpConfig(origin, "stdio", auth)).mcpServers["maomi-docs"];
    assert.equal(http.url, origin + "/mcp");
    assert.equal(http.headers?.Authorization, auth ? "Bearer <YOUR_TOKEN>" : undefined);
    assert.equal(stdio.args[2], http.url);
    assert.equal(stdio.args.includes("--header"), auth);
    for (const [i, example] of rpcExamples.entries()) {
      const command = rpcCommand(origin, i, auth);
      assert.ok(command.startsWith(`curl '${http.url}'`));
      assert.equal(command.includes("Authorization: Bearer <YOUR_TOKEN>"), auth);
      const payload = JSON.parse(command.split("-d '")[1].slice(0, -1));
      assert.equal(payload.method, example.method);
    }
  }
});
