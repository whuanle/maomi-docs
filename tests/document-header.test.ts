import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, mock, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

let root: string;

async function writeMap(dir: string, map: unknown, files: string[] = []) {
  const path = join(root, "docs", dir);
  await fs.mkdir(path, { recursive: true });
  await fs.writeFile(join(path, "map.json"), JSON.stringify(map));
  for (const name of files) await fs.writeFile(join(path, name), "# Guide\n");
}

before(async () => {
  root = await fs.mkdtemp(join(tmpdir(), "maomi-doc-header-"));
  mock.method(process, "cwd", () => root);
  await writeMap("zh", [
    { directory: "book", title: "Book", hideHeader: true },
    { directory: "guide", title: "Guide" },
    { directory: "legacy", title: "Legacy", hideHeader: "true" },
    { directory: "nsh__maomiui", title: "Maomi UI" },
  ]);
  await writeMap("en", [{ directory: "book", title: "Book" }]);
  const intro = { file: "README.md", title: "Introduction" };
  const page = (name: string) => ({ file: name + ".md", title: name });
  await writeMap("zh/nsh__maomiui", [
    intro,
    { title: "开始使用", guide: "quick-start", children: [page("quick-start")] },
    { title: "应用框架", guide: "architecture", children: [page("architecture"), page("runtime")] },
    { title: "窗口与系统", guide: "desktop", children: [page("desktop")] },
    { title: "界面与主题", guide: "quick-start", children: [page("theme")] },
    { title: "测试与诊断", guide: "architecture", children: [page("testing")] },
    page("overview"),
    { title: "通用", children: [page("Button")] },
  ], ["README.md", "quick-start.md", "architecture.md", "runtime.md", "desktop.md",
      "theme.md", "testing.md", "overview.md", "Button.md"]);
  await writeMap("en/book", [intro], ["README.md"]);
  await writeMap("zh/legacy", [intro], ["README.md"]);
  await writeMap("zh/book", [
    intro,
    { file: "part", title: "Part" },
    { file: "appendix.md", title: "Appendix", hideHeader: false },
  ], ["README.md", "appendix.md"]);
  await writeMap("zh/book/part", [
    { file: "one.md", title: "One", hideHeader: "false" },
  ], ["one.md"]);
  await writeMap("zh/guide", {
    hideHeader: true,
    items: [
      intro,
      { file: "part", title: "Part" },
      { title: "Group", hideHeader: false, children: [
        { file: "two.md", title: "Two" },
        { file: "three.md", title: "Three", hideHeader: true },
      ] },
      { file: "four.md", title: "Four" },
    ],
  }, ["README.md", "two.md", "three.md", "four.md"]);
  await writeMap("zh/guide/part", {
    hideHeader: false, items: [{ file: "one.md", title: "One" }],
  }, ["one.md"]);
});

after(async () => {
  mock.restoreAll();
  await fs.rm(root, { recursive: true, force: true });
});

test("菜单的 hideHeader 仅作用于本语言、本模块，旧数组和非布尔值保留默认行为", async () => {
  const { loadDocPage } = await import("../src/lib/docs");
  assert.equal((await loadDocPage("zh", "book"))?.doc?.hideHeader, true);
  assert.equal((await loadDocPage("zh", "book", "part/one"))?.doc?.hideHeader, true);
  assert.equal((await loadDocPage("zh", "book", "appendix"))?.doc?.hideHeader, false);
  assert.equal((await loadDocPage("en", "book"))?.doc?.hideHeader, false);
  assert.equal((await loadDocPage("zh", "legacy"))?.doc?.hideHeader, false);
});

test("目录、子目录、分组和单页按就近配置覆盖，不影响相邻页面和导航顺序", async () => {
  const { getModuleContent } = await import("../src/lib/docs");
  const guide = await getModuleContent("guide", "zh");
  assert.deepEqual(guide?.docs.map(doc => [doc.urlPath, doc.hideHeader]), [
    ["/zh/guide", true],
    ["/zh/guide/part/one", false],
    ["/zh/guide/two", false],
    ["/zh/guide/three", true],
    ["/zh/guide/four", true],
  ]);
});

test("Maomi UI 的侧栏和翻页跟随顶部栏目，跨栏目链接仍能解析", async () => {
  const { loadDocPage, getDocNavigation } = await import("../src/lib/docs");
  const root = "/zh/nsh__maomiui/";
  for (const section of [
    ["quick-start", "theme"], ["architecture", "runtime", "testing"], ["desktop"], ["overview", "Button"],
  ]) {
    const paths = section.map(slug => root + slug);
    for (const [index, slug] of section.entries()) {
      const page = await loadDocPage("zh", "nsh__maomiui", slug);
      assert.ok(page?.doc);
      assert.ok(page.published.includes(root + "Button"));
      const { items, prev, next } = await getDocNavigation(page.doc);
      assert.deepEqual(items.flatMap(item => item.children ?? [item]).map(item => item.urlPath), paths);
      assert.equal(prev?.urlPath, paths[index - 1]);
      assert.equal(next?.urlPath, paths[index + 1]);
    }
  }
});

test("隐藏页头时服务端保留文档自己的导航，去掉全站页头及顶部占位", async () => {
  const { SitePage } = await import("../src/components/site-page");
  const { loadDocPage } = await import("../src/lib/docs");
  const page = await loadDocPage("zh", "book");
  const html = renderToStaticMarkup(await SitePage({
    locale: "zh", hideHeader: page?.doc?.hideHeader,
    children: createElement("nav", null, "自定义导航"),
  }));
  assert.match(html, /<nav>自定义导航<\/nav>/);
  assert.match(html, /--site-header-height:0px/);
  assert.doesNotMatch(html, /<header|h-\[var\(--site-header-height\)\]/);
});
