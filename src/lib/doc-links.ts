import path from "path";

export interface DocLinks {
  siteUrl: string;
  moduleRoot: string;
  published: string[];
  aliases: Record<string, string>;
}

export function canonicalPath(sourcePath: string) {
  return sourcePath.replace(/\.md$/i, "").replace(/^(\/[^/]+\/[^/]+)\/readme$/i, "$1");
}

// 在渲染阶段处理文章链接。原文下载、附件、外部链接以及片段不属于页面别名。
export function resolveDocHref(href: string, directory: string, links: DocLinks): string | null {
  const original = href.trim();
  const local = links.siteUrl && original.startsWith(links.siteUrl + "/")
    ? original.slice(links.siteUrl.length) : original;
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#|\?)/i.test(local)) return original;
  const [, file, suffix] = /^([^?#]*)([\s\S]*)$/.exec(local)!;
  const relative = !file.startsWith("/");
  if (relative && !/\.md$/i.test(file)) return original;
  // Markdown 会把 ..\..\ 中的 \. 当转义点，得到 ....\。仅还原连续上级目录。
  const normalized = file.replace(/^((?:\.\.){2,})(?:\\|%5c)/i, (_, dots: string) =>
    "../".repeat(dots.length / 2)).replace(/\\|%5c/gi, "/");
  const resolved = relative ? path.posix.join(directory, normalized) : normalized;
  if (resolved === links.moduleRoot + "/llm.txt") return resolved + suffix;
  if (!resolved.startsWith("/" + directory.split("/")[1] + "/")) return original;
  let page: string;
  try {
    page = canonicalPath(decodeURI(resolved));
  } catch {
    return null;
  }
  const target = links.published.includes(page) ? page : links.aliases[page] ?? page;
  if (target.startsWith(links.moduleRoot + "/") && !links.published.includes(target)) return null;
  return target + suffix;
}
