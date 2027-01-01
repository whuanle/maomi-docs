import { maomiStrings, previewUrl } from "@/lib/maomi-ui";

import { Children, isValidElement, type ComponentPropsWithoutRef, type ReactNode } from "react";
import Link from "next/link";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkBreaks from "remark-breaks";
import remarkMath from "remark-math";
import rehypeSlug from "rehype-slug";
import rehypeRaw from "rehype-raw";
import rehypeKatex from "rehype-katex";
import { resolveDocHref, type DocLinks } from "@/lib/doc-links";
import { rehypeNormalizeRaw, rehypeSanitizeHtml } from "@/lib/rehype-sanitize-html";
import { GENERIC_TITLE_PATTERN } from "@/lib/i18n";
import { attributionLabels, type DocumentAttribution } from "@/lib/document-attribution";
import { DocContentClient } from "./doc-content-client";
import path from "path";
import { stripFrontmatter } from "@/lib/markdown";
import { ZoomableImage } from "./zoomable-image";
import { MermaidDiagram } from "./mermaid-diagram";
import { CodeTabs } from "./doc-tabs";
import { ComponentExample } from "./component-example";
import { ComponentIcons } from "./component-icons";
import { Github, MessageSquare } from "lucide-react";
import { remarkCodeTabs } from "@/lib/remark-code-tabs";
import type { Element, Root } from "hast";

// 在最终 HTML 树上处理 Markdown、Setext 和内嵌 HTML 标题。沿用原始锚点。
function rehypeArticleHeadings(title: string) {
  return (tree: Root) => {
    const first = tree.children.find((n) => n.type !== "text" || n.value.trim());
    const primary = first?.type === "element" && /^h[1-6]$/.test(first.tagName) ? first : null;
    const hadTitle = primary?.tagName === "h1";
    function adjust(node: Element | Root) {
      for (const child of node.children) {
        if (child.type !== "element") continue;
        if (child.tagName === "h1") child.tagName = "h2";
        adjust(child);
      }
    }
    adjust(tree);
    const text = { type: "text" as const, value: title };
    if (primary) {
      const label = primary.children.map((c) => c.type === "text" ? c.value : "").join("").trim();
      if (hadTitle || label === title || GENERIC_TITLE_PATTERN.test(label)) {
        primary.tagName = "h1";
        if (GENERIC_TITLE_PATTERN.test(label)) primary.children = [text];
        return;
      }
    }
    tree.children.unshift({ type: "element", tagName: "h1", properties: {}, children: [text] });
  };
}

interface DocContentProps {
  content: string;
  directory: string;
  currentPath: string;
  links: DocLinks;
  title: string;
  afterTitle?: ReactNode;
  attribution?: DocumentAttribution;
}

interface MarkdownNode {
  type: string;
  value?: string;
  children?: MarkdownNode[];
  position?: {
    start?: {
      line?: number;
    };
    end?: {
      line?: number;
    };
  };
}

const GAP_PRESERVING_PARENT_TYPES = new Set(["root", "blockquote", "listItem"]);

function createBreakNodes(count: number): MarkdownNode[] {
  if (count <= 0) {
    return [];
  }

  return Array.from({ length: count }, () => ({
    type: "html",
    value: "<br />",
  }));
}

function getExtraBlankLineCount(current: MarkdownNode, next: MarkdownNode): number {
  const endLine = current.position?.end?.line;
  const startLine = next.position?.start?.line;

  if (typeof endLine !== "number" || typeof startLine !== "number") {
    return 0;
  }

  return Math.max(0, startLine - endLine - 2);
}

function preserveBlankLines(node: MarkdownNode) {
  if (!Array.isArray(node.children) || node.children.length === 0) {
    return;
  }

  const originalChildren = [...node.children];

  for (const child of originalChildren) {
    preserveBlankLines(child);
  }

  if (node.type === "list") {
    for (let index = 0; index < originalChildren.length - 1; index += 1) {
      const currentChild = originalChildren[index];
      const nextChild = originalChildren[index + 1];
      const extraBlankLines = getExtraBlankLineCount(currentChild, nextChild);

      if (extraBlankLines > 0 && Array.isArray(currentChild.children)) {
        currentChild.children = [
          ...currentChild.children,
          ...createBreakNodes(1),
        ];
      }
    }

    return;
  }

  if (!GAP_PRESERVING_PARENT_TYPES.has(node.type)) {
    return;
  }

  const nextChildren: MarkdownNode[] = [];

  for (let index = 0; index < originalChildren.length; index += 1) {
    const currentChild = originalChildren[index];
    const nextChild = originalChildren[index + 1];

    nextChildren.push(currentChild);

    if (!nextChild) {
      continue;
    }

    const extraBlankLines = getExtraBlankLineCount(currentChild, nextChild);

    if (extraBlankLines > 0) {
      nextChildren.push(...createBreakNodes(1));
    }
  }

  node.children = nextChildren;
}

function remarkPreserveBlankLines() {
  return (tree: MarkdownNode) => {
    preserveBlankLines(tree);
  };
}

// react-markdown 的语法树节点无需传给 DOM。
function domProps<T>(props: T & { node?: unknown }) {
  delete props.node;
  return props;
}

function resolveAssetSrc(src: string, docBaseDir: string): string {
  const trimmed = src.trim();

  // 绝对 URL、协议相对 URL、根路径和锚点不处理
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|\/|#)/i.test(trimmed)) {
    return trimmed;
  }

  const normalizedSrc = trimmed.replace(/\\/g, "/");
  return path.posix.join(docBaseDir, normalizedSrc);
}

// 非 md 的相对链接指向文档库里的附属文件（如 docker-compose.yml），
// 重写到 /docs 静态路由（由 next.config rewrites 转发到 /api/docs）供下载
function resolveDocAssetHref(href: string, docBaseDir: string): string | null {
  const trimmed = href.trim();

  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|\/|#)/i.test(trimmed)) {
    return null;
  }

  const match = trimmed.replace(/\\/g, "/").match(/^([^?#]*)(\?[^#]*)?(#.*)?$/);
  const relativePath = match?.[1] ?? trimmed;
  if (!relativePath || /\.mdx?$/i.test(relativePath)) {
    return null;
  }

  return path.posix.normalize(path.posix.join(docBaseDir, relativePath));
}

export function DocContent({ content, directory, currentPath, links, title, afterTitle, attribution }: DocContentProps) {
  const language = currentPath.startsWith("/en/") ? "en" : "zh";
  const m = maomiStrings[language];
  const componentDocs = links.moduleRoot === `/${language}/nsh__maomiui`;
  const labels = attributionLabels(language);
  const license = attribution?.license;

  // 预处理 content
  let processedContent = content;

  // 1. 移除 frontmatter
  processedContent = stripFrontmatter(processedContent);

  const docBaseDir = `/docs/${directory}`;

  // 2. 处理图片/视频路径
  // markdown 视频语法 ![alt](demo.mp4) 转为 <video> 播放器
  processedContent = processedContent.replace(
    /!\[([^\]]*)\]\(([^)]+\.(?:mp4|m4v|webm|mov|ogv))\)/gi,
    (match, alt, src) => {
      return `<video controls preload="metadata" src="${resolveAssetSrc(src, docBaseDir)}"></video>`;
    }
  );

  // 处理 markdown 图片路径 ![alt](src)
  processedContent = processedContent.replace(
    /!\[([^\]]*)\]\((?!http|\/)([^)]+)\)/g,
    (match, alt, src) => {
      return `![${alt}](${resolveAssetSrc(src, docBaseDir)})`;
    }
  );

  // 处理 HTML img 标签的 src
  processedContent = processedContent.replace(
    /<img\s+([^\u003e]*)src=["'](?!http|\/)([^"']+)["']([^\u003e]*)\u003e/g,
    (match, before, src, after) => {
      return `<img ${before}src="${resolveAssetSrc(src, docBaseDir)}"${after}>`;
    }
  );

  // 处理 HTML video / source 标签的 src
  processedContent = processedContent.replace(
    /(<video\b[^\u003e]*?\bsrc=["'])(?!http|\/)([^"']+)(["'])/gi,
    (match, prefix, src, quote) => `${prefix}${resolveAssetSrc(src, docBaseDir)}${quote}`
  );

  processedContent = processedContent.replace(
    /(<source\b[^\u003e]*?\bsrc=["'])(?!http|\/)([^"']+)(["'])/gi,
    (match, prefix, src, quote) => `${prefix}${resolveAssetSrc(src, docBaseDir)}${quote}`
  );

  const locale = currentPath.split("/")[1];
  const docRouteBasePath = directory.startsWith(`${locale}/`) ? `/${directory}` : `/${locale}/${directory}`;

  const markdownComponents = {
    h1({ children, ...props }: ComponentPropsWithoutRef<"h1">) {
      return <><h1 {...domProps(props)}>{children}</h1>{afterTitle}</>;
    },
    // div 拦截：把 remark-code-tabs 产出的 <div class="codetabs"> 交给 CodeTabs 渲染
    div({ className, children, ...props }: ComponentPropsWithoutRef<"div">) {
      if (componentDocs && className === "nsh-icon-library") return <ComponentIcons />;
      if (componentDocs && className === "nsh-import") {
        return (
          <div className="nsh-import">
            <span>{m.usage}</span>
            {children}
            <span>{m.docs}</span>
            <span>{m.resources}</span>
            <div>
              <a href="https://github.com/whuanle/nsh_maomiui" target="_blank" rel="noopener noreferrer">
                <Github size={14} />{m.repository}
              </a>
              <a href="https://github.com/whuanle/nsh_maomiui/issues" target="_blank" rel="noopener noreferrer">
                <MessageSquare size={14} />{m.issues}
              </a>
            </div>
          </div>
        );
      }
      if (componentDocs && className === "nsh-example" &&
          props.id && /^[A-Za-z][A-Za-z0-9]*$/.test(props.id)) {
        return <ComponentExample key={props.id} name={props.id}>{children}</ComponentExample>;
      }
      if (typeof className === "string" && className.includes("codetabs")) {
        const attrs = props as { "data-preview"?: string; "data-preview-height"?: string };
        return (
          <CodeTabs compact={componentDocs} preview={attrs["data-preview"]} previewHeight={attrs["data-preview-height"]}>
            {children}
          </CodeTabs>
        );
      }
      return (
        <div className={className} {...domProps(props)}>
          {children}
        </div>
      );
    },
    table({ children, ...props }: ComponentPropsWithoutRef<"table">) {
      const table = <table {...domProps(props)}>{children}</table>;
      return <div className={componentDocs ? "nsh-table" : "docs-table"}>{table}</div>;
    },
    // 自定义 pre 标签（代码块容器）
    pre({ children }: ComponentPropsWithoutRef<"pre">) {
      const firstChild = Children.count(children) > 0 ? Children.toArray(children)[0] : null;

      if (
        isValidElement<{ className?: string }>(firstChild) &&
        typeof firstChild.props.className === "string" &&
        firstChild.props.className.includes("language-mermaid")
      ) {
        return <>{children}</>;
      }

      return (
        <pre tabIndex={0} className="bg-[var(--code-bg)] border border-[var(--code-border)] rounded-md p-4 my-4 overflow-x-auto">
          {children}
        </pre>
      );
    },
    // 自定义 code 标签
    code({ className, children, ...props }: ComponentPropsWithoutRef<"code">) {
      const match = /language-(\w+)/.exec(className || "");
      const language = match ? match[1] : "";

      if (language.toLowerCase() === "mermaid") {
        const chart = String(children).trim();
        return <MermaidDiagram chart={chart} />;
      }

      // 如果是代码块（有 className），只返回 code 标签，因为 pre 已经由上面的组件处理了
      if (className) {
        return (
          <code className={language ? `language-${language}` : ""} {...domProps(props)}>
            {children}
          </code>
        );
      }

      // 行内代码
      return (
        <code className="px-1.5 py-0.5 bg-[var(--code-bg)] text-[var(--accent-600)] rounded text-sm font-mono">
          {children}
        </code>
      );
    },
    iframe({ src, ...props }: ComponentPropsWithoutRef<"iframe"> & { node?: unknown }) {
      const demo = componentDocs && typeof src === "string" && /^\/nsh__maomiui\/([A-Za-z][A-Za-z0-9]*)\.html(?:\?lang=(?:zh|en))?$/.exec(src);
      return demo
        ? <iframe loading="lazy" {...domProps(props)} src={previewUrl(demo[1], language)} />
        : <iframe {...domProps(props)} src={src} />;
    },
    // 自定义图片
    img({ src, alt, ...props }: ComponentPropsWithoutRef<"img"> & { node?: unknown }) {
      const imageSrc = typeof src === "string" ? src : undefined;

      return (
        <ZoomableImage
          src={imageSrc}
          alt={alt}
          className="block max-w-full mx-auto rounded-md my-6 cursor-zoom-in border border-[var(--border-default)]"
          {...domProps(props)}
        />
      );
    },
    // 自定义视频：统一宽度样式，默认可控制播放
    video({ className, children, ...props }: ComponentPropsWithoutRef<"video"> & { node?: unknown }) {
      return (
        <video
          className={className ?? "block max-w-full mx-auto rounded-md my-6 border border-[var(--border-default)]"}
          {...domProps(props)}
          controls
          preload="metadata"
        >
          {children}
        </video>
      );
    },
    a({ href, children, ...props }: ComponentPropsWithoutRef<"a"> & { node?: unknown }) {
      const resolvedHref = href ? resolveDocHref(href, docRouteBasePath, links) : href;

      // 附属文件链接：走 /docs 静态路由并以下载方式打开，避免浏览器当成页面路由 404
      if (resolvedHref === null) {
        if (typeof window === "undefined") console.warn("[docs] 未发布的文档链接", currentPath, href);
        return <span>{children}</span>;
      }
      const assetHref = resolvedHref ? resolveDocAssetHref(resolvedHref, docBaseDir) : null;
      if (assetHref) {
        return (
          <a href={assetHref} download {...domProps(props)}>
            {children}
          </a>
        );
      }

      if (componentDocs && resolvedHref?.startsWith("/nsh__maomiui/language-packs/")) {
        const download = /\.json(?:[?#]|$)/.test(resolvedHref);
        return <a href={resolvedHref} download={download || undefined} {...domProps(props)}>{children}</a>;
      }

      // 纯文本索引直接交给浏览器，避免 Next.js 预取或当成页面跳转。
      if (resolvedHref && /\/llm\.txt(?:[?#]|$)/.test(resolvedHref)) {
        return <a href={resolvedHref} {...domProps(props)}>{children}</a>;
      }
      if (resolvedHref && resolvedHref.startsWith("/")) {
        return (
          <Link href={resolvedHref} {...domProps(props)}>
            {children}
          </Link>
        );
      }

      return (
        <a href={resolvedHref} {...domProps(props)}>
          {children}
        </a>
      );
    },
  } as Components;

  return (
    <>
      <DocContentClient attribution={attribution} language={language}>
        <ReactMarkdown
          remarkPlugins={[remarkGfm, remarkBreaks, remarkMath, remarkCodeTabs, remarkPreserveBlankLines]}
          rehypePlugins={[rehypeNormalizeRaw, rehypeRaw, rehypeSanitizeHtml, rehypeSlug, [rehypeArticleHeadings, title], rehypeKatex]}
          components={markdownComponents}
        >
          {processedContent}
        </ReactMarkdown>
      </DocContentClient>
      {license && (
        <footer className="mt-8 border-t border-[var(--border-default)] pt-4 text-sm text-[var(--text-secondary)]">
          {labels.author}{attribution.author} · {labels.license}
          {license.url ? <a href={license.url} rel="license" className="underline">{license.name}</a> : license.name}
        </footer>
      )}
    </>
  );
}
