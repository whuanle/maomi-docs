"use client";

import { useEffect, useState } from "react";
import { Check, FileText } from "lucide-react";
import { useUi } from "@/lib/i18n-context";

async function fetchMarkdown(path: string) {
  const response = await fetch("/api/markdown?" + new URLSearchParams({ path }), { cache: "no-store" });
  if (!response.ok || !response.headers.get("content-type")?.startsWith("text/markdown")) {
    throw new Error("Could not load Markdown");
  }
  return response.text();
}

export function CopyMarkdownUrlButton({ path }: { path: string }) {
  const [status, setStatus] = useState<"idle" | "loading" | "copied" | "failed">("idle");
  const copied = status === "copied";
  const ui = useUi();

  useEffect(() => {
    if (status !== "copied" && status !== "failed") return;
    const timer = setTimeout(() => setStatus("idle"), 2000);
    return () => clearTimeout(timer);
  }, [status]);

  async function handleCopy() {
    setStatus("loading");
    try {
      // Safari 要求在用户点击时调用 write，异步获取的正文通过 Promise 交给剪贴板。
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        const data = fetchMarkdown(path).then(text => new Blob([text], { type: "text/plain" }));
        await Promise.all([data, navigator.clipboard.write([new ClipboardItem({ "text/plain": data })])]);
      } else {
        await navigator.clipboard.writeText(await fetchMarkdown(path));
      }
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      disabled={status === "loading"}
      aria-busy={status === "loading"}
      aria-live="polite"
      className={`group flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md border transition-all duration-200 ${
        copied 
          ? "text-green-600 bg-green-50 border-green-200" 
          : "text-[var(--text-muted)] bg-[var(--bg-secondary)] border-[var(--border-default)] hover:text-[var(--text-primary)] hover:border-[var(--accent-400)]"
      }`}
      title={ui.copyMarkdownSource}
    >
      {copied ? (
        <>
          <Check className="w-3.5 h-3.5" />
          <span>{ui.copied}</span>
        </>
      ) : (
        <>
          <FileText className="w-3.5 h-3.5" />
          <span>{status === "failed" ? ui.copyFailed : status === "loading" ? ui.copying : ui.copyMarkdown}</span>
        </>
      )}
    </button>
  );
}
