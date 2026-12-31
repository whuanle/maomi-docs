"use client";

import { maomiStrings, previewUrl } from "@/lib/maomi-ui";
import { useLocale } from "@/lib/i18n-context";

import { useRef, useState, type ReactNode } from "react";
import { Check, Code2, Copy, ExternalLink, RotateCcw } from "lucide-react";

export function ComponentExample({ name, children }: { name: string; children: ReactNode }) {
  const locale = useLocale();
  const m = maomiStrings[locale];
  const root = useRef<HTMLDivElement>(null);
  const [showCode, setShowCode] = useState(false);
  const [copyLabel, setCopyLabel] = useState<string>(m.copy);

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
      setCopyLabel(m.done);
    } catch {
      if (!showCode) toggleCode();
      setCopyLabel(m.manual);
    }
    setTimeout(() => setCopyLabel(m.copy), 2200);
  }

  return (
    <div ref={root} className="nsh-example" id={name} data-expanded={showCode}>
      {children}
      <div className="nsh-actions">
        <button type="button" onClick={toggleCode} aria-expanded={showCode}>
          <Code2 size={17} />
          {showCode ? m.hide : m.show}
        </button>
        <button type="button" onClick={reset} aria-label={m.reset}><RotateCcw size={16} /></button>
        <a target="_blank" rel="noopener noreferrer" href={previewUrl(name, locale)} aria-label={m.openExample}>
          <ExternalLink size={16} />
        </a>
        <button type="button" onClick={copy} aria-label={copyLabel} data-feedback={copyLabel !== m.copy}>
          {copyLabel === m.done ? <Check size={16} /> : <Copy size={16} />}
          <span className="sr-only" role="status">{copyLabel}</span>
        </button>
      </div>
    </div>
  );
}
