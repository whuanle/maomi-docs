"use client";

import { useRef, useState, type ReactNode } from "react";
import { Check, Code2, Copy, ExternalLink, RotateCcw } from "lucide-react";

export function ComponentExample({ name, children }: { name: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const [showCode, setShowCode] = useState(false);
  const [copyLabel, setCopyLabel] = useState("复制代码");

  function toggleCode() {
    setShowCode(!showCode);
    const example = root.current;
    if (example?.closest(".nsh-gallery")) {
      // A card in the second column moves between rows as it spans both columns.
      requestAnimationFrame(() => example.scrollIntoView({ block: "start", behavior: "instant" }));
    }
  }

  function reset() {
    const frame = root.current?.querySelector("iframe");
    if (frame) frame.src = frame.src;
  }

  async function copy() {
    const code = root.current?.querySelector('[role="tabpanel"]:not([hidden], [inert]) pre code')
      ?? root.current?.querySelector("pre code");
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code.textContent ?? "");
      setCopyLabel("已复制");
    } catch {
      if (!showCode) toggleCode();
      setCopyLabel("请手动复制");
    }
    setTimeout(() => setCopyLabel("复制代码"), 2200);
  }

  return (
    <div ref={root} className="nsh-example" id={name} data-expanded={showCode}>
      {children}
      <div className="nsh-actions">
        <button type="button" onClick={toggleCode} aria-expanded={showCode}>
          <Code2 size={17} />
          {showCode ? "收起代码" : "查看代码"}
        </button>
        <button type="button" onClick={reset} aria-label="重置示例"><RotateCcw size={16} /></button>
        <a target="_blank" rel="noopener noreferrer" href={`/nsh__maomiui/${name}.html`} aria-label="独立打开">
          <ExternalLink size={16} />
        </a>
        <button type="button" onClick={copy} aria-label={copyLabel} data-feedback={copyLabel !== "复制代码"}>
          {copyLabel === "已复制" ? <Check size={16} /> : <Copy size={16} />}
          <span className="sr-only" role="status">{copyLabel}</span>
        </button>
      </div>
    </div>
  );
}
