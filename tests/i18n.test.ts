import assert from "node:assert/strict";
import { test } from "node:test";
import { listModules, getModuleContent, loadDocPage } from "../src/lib/docs";
import { isSupportedLocale, getSiteConfig } from "../src/lib/site-config";
import { resolveLegacyDocsRedirect } from "../src/lib/docs-asset";
import { uiStrings, normalizeLocale, GENERIC_TITLE_PATTERN, htmlLang, ogLocale } from "../src/lib/i18n";
import { summarize } from "../src/lib/doc-summary";
import { previewUrl } from "../src/lib/maomi-ui";
import { appendNotice, copyNotice } from "../src/lib/document-attribution";

test("复制 Markdown 按语言附上作者、页面地址和可选协议，关闭时保留原文", () => {
  const origin = "http://localhost:3000";
  const source = "# Guide\n\n正文\n";
  const license = { name: "Example License", url: "https://example.org/license" };
  const attribution = { author: "Ada", url: "https://docs.example.org/zh/book/intro", copy: true, license };
  const notice = copyNotice(attribution, "zh", origin);
  assert.equal(appendNotice(source, notice), "# Guide\n\n正文\n\n---\n\n作者：Ada  \n" +
    "文档链接：<https://docs.example.org/zh/book/intro>  \n授权协议：Example License <https://example.org/license>\n");
  assert.equal(copyNotice({ ...attribution, url: "/en/book/intro", license: undefined }, "en", origin),
    "Author: Ada  \nDocument link: <http://localhost:3000/en/book/intro>");
  assert.equal(appendNotice(source, copyNotice({ ...attribution, copy: false }, "zh", origin)), source);
});

test("Maomi UI 两种语言共用示例，切换语言保留章节和栏目", async () => {
  assert.equal(previewUrl("Button", "zh"), "/nsh__maomiui/Button.html");
  assert.equal(previewUrl("Button", "en"), "/nsh__maomiui/Button.html?lang=en");
  const zh = await getModuleContent("nsh__maomiui", "zh");
  const en = await getModuleContent("nsh__maomiui", "en");
  assert.ok(zh?.docs.length && en?.docs.length);
  assert.deepEqual(en.docs.map(doc => doc.fileName), zh.docs.map(doc => doc.fileName));
  assert.deepEqual(en.sidebarTree.map(item => item.guide), zh.sidebarTree.map(item => item.guide));
  const page = await loadDocPage("en", "nsh__maomiui", "Button");
  assert.ok(page?.doc);
  assert.match(page.doc.contentRaw, /href="\/zh\/nsh__maomiui\/Button"/);
  assert.match(page.doc.contentRaw, /href="\/en\/nsh__maomiui\/llm\.txt"/);
  assert.match(page.doc.contentRaw, /ButtonSelection\.html\?lang=en/);
  assert.doesNotMatch(page.doc.contentRaw, /previewText\(/);
});

test("站点配置开放 zh 与 en，未知语言不支持", async () => {
  const config = await getSiteConfig();
  assert.deepEqual(config.locales, ["zh", "en"]);
  assert.equal(config.localeSites.en?.title, "Maomi Docs");
  assert.equal(await isSupportedLocale("zh"), true);
  assert.equal(await isSupportedLocale("en"), true);
  assert.equal(await isSupportedLocale("xx"), false);
  assert.equal(await isSupportedLocale("../zh"), false);
});

test("语言树按各自的 map.json 解析模块", async () => {
  const zh = await listModules("zh");
  const en = await listModules("en");
  assert.ok(zh.length > 1, "zh 读取 docs/zh 的全部模块");
  const enIds = en.map((m) => m.id);
  assert.ok(zh.some((m) => m.id === "nsh__maomiui"));
  for (const m of zh) {
    assert.ok(enIds.includes(m.id), `en 缺少模块 ${m.id}`);
  }
  assert.equal(en.find((m) => m.id === "maomi_mq")?.title, "Maomi.MQ");
});

test("en 模块文档的主地址与原文路径带语言前缀", async () => {
  const directory = await getModuleContent("istio", "en");
  assert.ok(directory);
  const doc = directory.docs.find((d) => d.fileName === "3.try.md");
  assert.ok(doc);
  assert.equal(doc.urlPath, "/en/istio/3.try");
  assert.equal(doc.markdownPath, "/docs/en/istio/3.try.md");
  const page = await loadDocPage("en", "istio", "3.try");
  assert.ok(page?.doc);
  assert.equal(page.doc.sourcePath, "/en/istio/3.try");
  // 未发布的模块（不在 map.json 中）任何语言都没有内容。
  assert.equal(await getModuleContent("interview", "en"), null);
  assert.equal(await getModuleContent("interview", "zh"), null);
});

test("对称布局下两种语言的原文地址都带语言前缀", async () => {
  const directory = await getModuleContent("istio", "zh");
  const doc = directory?.docs.find((d) => d.fileName === "3.try.md");
  assert.equal(doc?.markdownPath, "/docs/zh/istio/3.try.md");
  assert.equal(doc?.urlPath, "/zh/istio/3.try");
});

test("UI 文案与语言归一", () => {
  assert.equal(uiStrings("zh").prevDoc, "上一篇");
  assert.equal(uiStrings("en").prevDoc, "Previous");
  assert.equal(uiStrings("xx").searchPlaceholder, "搜索文档...");
  assert.equal(normalizeLocale("EN"), "en");
  assert.equal(normalizeLocale(null), "zh");
  assert.equal(htmlLang("zh"), "zh-CN");
  assert.equal(htmlLang("en"), "en");
  assert.equal(ogLocale("en"), "en_US");
});

test("英文文章摘要跳过作者行并按句截断，泛称标题可识别", () => {
  const result = summarize(`# About These Docs

Author blog address: https://example.com

This is a real introduction sentence with enough length to be used as the page summary. It explains what the reader will learn next.

## Getting Started
`);
  assert.ok(!result.summary.includes("Author blog address"), "作者行应被清洗");
  assert.ok(result.summary.includes("real introduction sentence"));
  assert.equal(GENERIC_TITLE_PATTERN.test("About These Docs"), true);
  assert.equal(GENERIC_TITLE_PATTERN.test("Getting Started"), true);
  assert.equal(GENERIC_TITLE_PATTERN.test("Traffic Management"), false);
});

test("旧布局原文地址单跳语言树，未知路径不跳", async () => {
  assert.equal(await resolveLegacyDocsRedirect(["istio", "3.try.md"]), "/docs/zh/istio/3.try.md");
  assert.equal(await resolveLegacyDocsRedirect(["home", "cat.svg"]), "/docs/zh/home/cat.svg");
  assert.equal(await resolveLegacyDocsRedirect(["zh", "istio", "3.try.md"]), null);
  assert.equal(await resolveLegacyDocsRedirect(["en", "istio"]), null);
  assert.equal(await resolveLegacyDocsRedirect(["not-a-module", "x.md"]), null);
});
