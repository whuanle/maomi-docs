import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DocContentClient } from "../src/components/doc-content-client";
import { canonicalPath, resolveDocHref } from "../src/lib/doc-links";
import { summarize, truncateSummary } from "../src/lib/doc-summary";
import { parseDocPath } from "../src/contracts/docs";

const links = {
  moduleRoot: "/zh/book", siteUrl: "https://example.org",
  published: ["/zh/book", "/zh/book/a/README", "/zh/book/a/page"],
  aliases: { "/zh/book/old": "/zh/book/a/page" },
};

function render(content: string, title = "章节") {
  return renderToStaticMarkup(createElement(DocContentClient, {
    content, title, links, directory: "book/a", currentPath: "/zh/book/a/page",
  }));
}

test("目录已包含语言时，章节链接只保留一层语言路径", () => {
  for (const locale of ["zh", "en"]) {
    const moduleRoot = `/${locale}/book`;
    const html = renderToStaticMarkup(createElement(DocContentClient, {
      content: "[OCR](../ocr.md#demo)", title: "章节",
      directory: `${locale}/book/appendix`, currentPath: `${moduleRoot}/appendix/page`,
      links: { ...links, moduleRoot, published: [`${moduleRoot}/ocr`] },
    }));
    assert.ok(html.includes(`href="${moduleRoot}/ocr#demo"`));
  }
});

test("文章链接只折叠模块根 README，保留锚点、查询、原文链接和外链", () => {
  const resolve = (href: string) => resolveDocHref(href, "/zh/book/a", links);
  assert.equal(resolve("README.md"), "/zh/book/a/README");
  assert.equal(resolve("../README.md?lang=zh#foo"), "/zh/book?lang=zh#foo");
  assert.equal(resolveDocHref("....%5Cbook%5Ca%5Cpage.md#ok", "/zh/book/a", links), "/zh/book/a/page#ok");
  assert.equal(resolve("../old.md"), "/zh/book/a/page");
  assert.equal(resolve("missing.md"), null);
  assert.equal(resolve("/zh/book/llm.txt"), "/zh/book/llm.txt");
  assert.equal(resolve("/zh/book/a/llm.txt"), null);
  assert.match(render('<a href="/zh/book/llm.txt" target="_blank">llm.txt</a>'),
    /<a href="\/zh\/book\/llm\.txt" target="_blank" rel="noopener noreferrer">llm\.txt<\/a>/);
  assert.equal(resolve("https://example.org/zh/book/README"), "/zh/book");
  for (const href of ["#foo", "https://external.org/file.md", "/docs/book/a/page.md", "logo.png"]) {
    assert.equal(resolve(href), href);
  }
  assert.equal(canonicalPath("/zh/book/intro.md"), "/zh/book/intro");
  assert.deepEqual(parseDocPath("/zh/book"), { locale: "zh", moduleId: "book", slug: [] });
  assert.equal(parseDocPath("/zh/book/../bad"), null);
});

test("SSR 保持一个主标题及原有锚点，跳过围栏内伪标题", () => {
  for (const sample of ["## 章节", "### 其他", "# 章节\n\n# 教程", "```\n# 示例\n```", "<h1>标题</h1>"]) {
    const html = render(sample);
    assert.equal(html.match(/<h1\b/g)?.length, 1, html);
  }
  assert.match(render("## 章节"), /<h1 id="章节">章节<\/h1>/);
  assert.match(render("# 文档说明", "测试文档"), /<h1 id="文档说明">测试文档/);
  assert.match(render("# 章节\n\n# 教程"), /<h2 id="教程">/);
});

test("HTML 特殊空格不会中断 SSR，代码块保持原样，危险属性仍被清洗", () => {
  const html = render('<p>\n<div\u00a0style="color: red;" onclick="bad()">内容</div>\n</p>\n\n```\n<div\u00a0style="a">\n```');
  assert.match(html, /内容/);
  assert.doesNotMatch(html, /onclick|bad\(\)/i);
  assert.match(html, /&lt;div\u00a0style/);
  assert.match(render("[查看](..\\old.md#topic)"), /href="\/zh\/book\/a\/page#topic"/);
  assert.doesNotMatch(render("[失效](unknown.md)"), /href=/);
});

test("摘要跳过代码、图片、作者信息、目录和占位内容", () => {
  const raw = ["---", "secret: true", "---", "# 正文", "作者博客地址：", "[TOC]", "[https://example.org](https://example.org)",
    "![foo](a.jpg)", "```ts", "const a = 1", "```", "用 [工具](url) 读取文件。", "再检查结果。"].join("\n");
  assert.equal(summarize(raw).summary, "用 工具 读取文件。 再检查结果。");
  assert.equal(summarize(raw, "作者指定摘要").summary, "作者指定摘要");
  assert.equal(summarize("# 仅标题\n**本章待写**").indexable, false);
  assert.equal(summarize("```\nx = 2\n```").indexable, true);
  assert.equal(truncateSummary("a🙂abc", 2), "a🙂…");
});
