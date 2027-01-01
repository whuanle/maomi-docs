import { NextRequest, NextResponse } from "next/server";
import { getDocMetadata, readDocument, type DocRef, type ModuleMeta } from "@/lib/docs";
import { exportLabels, prepareExport } from "@/lib/llm-export";
import { stripFrontmatter } from "@/lib/doc-summary";
import {
  checkLlmRateLimit,
  createRateLimitHeaders,
  extractClientIp,
} from "@/lib/server-protection";

// 单文档正文截断上限，避免极长内容撑爆响应
const MAX_BODY_CHARS = 20_000;

/** llms.txt / llms-full.txt 是全量文档导出，共享限流桶，防止被廉价脚本拉垮。 */
function rateLimitGuard(request: NextRequest) {
  const rateLimit = checkLlmRateLimit(extractClientIp(request.headers));
  if (rateLimit.allowed) return { rateLimit, limited: null as NextResponse | null };
  return {
    rateLimit,
    limited: new NextResponse("Too Many Requests", {
      status: 429,
      headers: {
        ...createRateLimitHeaders(rateLimit),
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    }),
  };
}

async function renderModuleIndex(moduleMeta: ModuleMeta, docs: DocRef[], baseUrl: string, locale: string, notice: string) {
  const lines = [`# ${moduleMeta.title}`, ""];
  if (moduleMeta.description) lines.push(`> ${moduleMeta.description}`, "");
  if (notice) lines.push(notice, "");
  const sections = new Map<string, string[]>();
  for (const doc of docs) {
    const meta = await getDocMetadata(doc);
    if (!meta?.indexable) continue;
    const group = doc.sections.join(" / ") || (locale === "en" ? "Overview" : "概览");
    const entries = sections.get(group) ?? [];
    const title = meta.title.replace(/[[\]\\]/g, "\\$&");
    // 只取首段介绍，省略后续的示例操作和导航文字。
    const summary = meta.shortSummary.split(/(?<=[。！？])\s+/, 1)[0];
    entries.push(`- [${title}](${baseUrl}${doc.markdownPath}): ${summary}`);
    sections.set(group, entries);
  }
  for (const [section, entries] of sections) lines.push(`## ${section}`, "", ...entries, "");
  return lines.join("\n");
}

export async function handleLlmsIndex(request: NextRequest, locale: string, moduleId?: string) {
  const { rateLimit, limited } = rateLimitGuard(request);
  if (limited) return limited;

  const { baseUrl, siteTitle, siteDescription, siteConfig, notice, directories, headers, unchanged } =
    await prepareExport("index", request, locale, moduleId);
  if (moduleId !== undefined && !directories.length) {
    return new NextResponse("Not Found", { status: 404 });
  }
  const labels = exportLabels(locale);
  const responseHeaders = { ...headers, ...createRateLimitHeaders(rateLimit) };
  if (unchanged) return new NextResponse(null, { status: 304, headers: responseHeaders });

  if (moduleId !== undefined) {
    const { moduleMeta, docs } = directories[0];
    const body = await renderModuleIndex(moduleMeta, docs, baseUrl, locale, notice);
    return new NextResponse(body, {
      headers: { "Content-Type": "text/plain; charset=utf-8", ...responseHeaders },
    });
  }

  const lines: string[] = [];

  // 标题块（H1 + 描述引用）
  lines.push(`# ${siteTitle}`);
  lines.push("");
  lines.push(`> ${siteDescription}`);
  lines.push("");
  if (notice) lines.push(notice, "");

  if (baseUrl) {
    lines.push(labels.full(baseUrl));
    lines.push("");
  }

  // 按模块分组列出文档
  for (const { moduleMeta: module, docs } of directories) {
    if (!docs.length) continue;
    lines.push(`## ${module.title}`);
    if (module.description) {
      lines.push("");
      lines.push(`> ${module.description}`);
    }
    lines.push("");
    for (const doc of docs) {
      const meta = await getDocMetadata(doc);
      if (!meta?.indexable) continue;
      const title = meta.searchTitle.replace(/[\[\]\\]/g, "\\$&");
      const summary = meta.shortSummary;
      const url = baseUrl ? `${baseUrl}${doc.urlPath}` : doc.urlPath;
      const raw = baseUrl + doc.markdownPath;
      lines.push(`- [${title}](${encodeURI(url)}) — ${summary} [Markdown](${raw})`);
    }
    lines.push("");
  }

  if (siteConfig.headerLinks.length > 0) {
    lines.push(`## ${labels.related}`);
    for (const link of siteConfig.headerLinks) {
      lines.push(`- [${link.label}](${link.href})`);
    }
    lines.push("");
  }

  const body = `${lines.join("\n")}\n`;

  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      ...responseHeaders,
    },
  });
}

export async function handleLlmsFull(request: NextRequest, locale: string) {
  const { rateLimit, limited } = rateLimitGuard(request);
  if (limited) return limited;

  const { baseUrl, siteTitle, siteDescription, notice, directories, headers, unchanged } =
    await prepareExport("full", request, locale);
  const labels = exportLabels(locale);
  const responseHeaders = { ...headers, ...createRateLimitHeaders(rateLimit) };
  if (unchanged) return new NextResponse(null, { status: 304, headers: responseHeaders });

  async function* exportText() {
    yield `# ${siteTitle}\n\n> ${siteDescription}\n\n`;
    if (notice) yield notice + "\n\n";
    for (const { moduleMeta: module, docs } of directories) {
      if (!docs.length) continue;
      const description = module.description ? `\n\n${module.description}` : "";
      yield `================================\n\n# ${labels.module(module.title)}${description}\n\n`;
      for (const ref of docs) {
        if (request.signal.aborted) return;
        const doc = await readDocument(ref);
        if (!doc?.indexable) continue;
        const body = stripFrontmatter(doc.contentRaw);
        const trimmed = body.length > MAX_BODY_CHARS
          ? `${body.slice(0, MAX_BODY_CHARS)}\n\n${labels.truncated}`
          : body;
        yield `--------------------------------\n\n${labels.entry(doc.searchTitle, `${baseUrl}${doc.urlPath}`, baseUrl + doc.markdownPath)}\n\n${trimmed}\n\n`;
      }
    }
  }

  const chunks = exportText();
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const chunk = await chunks.next();
      if (chunk.done) controller.close();
      else controller.enqueue(encoder.encode(chunk.value));
    },
    async cancel() {
      await chunks.return();
    },
  });
  return new NextResponse(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      ...responseHeaders,
    },
  });
}
