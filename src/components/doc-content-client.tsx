"use client";

import { useEffect, useRef, type ClipboardEvent, type ReactNode } from "react";
import { appendNotice, copyNotice, type DocumentAttribution } from "@/lib/document-attribution";

interface DocContentClientProps {
  children: ReactNode;
  language: string;
  attribution?: DocumentAttribution;
}

export function DocContentClient({ children, language, attribution }: DocContentClientProps) {
  const articleRef = useRef<HTMLDivElement>(null);

  function copySelection(event: ClipboardEvent<HTMLDivElement>) {
    if (!attribution?.copy || event.defaultPrevented) return;
    if (event.target instanceof HTMLElement && event.target.closest("input, textarea, [contenteditable]")) return;
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return;
    const range = selection.getRangeAt(0);
    const node = range.commonAncestorContainer;
    if (!event.currentTarget.contains(node)) return;
    const element = node instanceof Element ? node : node.parentElement;
    if (element?.closest("pre, code")) return;
    const selected = selection.toString();
    if (!selected.trim()) return;

    const notice = copyNotice(attribution, language, window.location.origin);
    const html = document.createElement("div");
    html.append(range.cloneContents(), document.createElement("hr"));
    const footer = document.createElement("div");
    footer.style.whiteSpace = "pre-line";
    footer.textContent = notice;
    html.append(footer);
    event.clipboardData.setData("text/plain", appendNotice(selected, notice));
    event.clipboardData.setData("text/html", html.innerHTML);
    event.preventDefault();
  }

  useEffect(() => {
    const root = articleRef.current;
    if (!root?.querySelector("code[class*='language-']")) return;
    let cancelled = false;
    void import("./highlight-code").then(({ highlightCode }) => {
      if (!cancelled) highlightCode(root);
    }).catch((error) => console.warn("代码高亮加载失败", error));
    return () => { cancelled = true; };
  }, [children]);

  return <div ref={articleRef} className="docs-prose" onCopy={copySelection}>{children}</div>;
}
