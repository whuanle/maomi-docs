"use client";

import { maomiStrings, previewUrl } from "@/lib/maomi-ui";
import { useLocale } from "@/lib/i18n-context";

import {
  Children,
  isValidElement,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react";
import { Check, Copy, ExternalLink, Eye, RotateCcw } from "lucide-react";

interface TabPanelData {
  label: string;
  content: ReactNode;
}

interface CodeTabsProps {
  children?: ReactNode;
  compact?: boolean;
  preview?: string;
  previewHeight?: string;
}

/**
 * 代码块 Tab 切换组件。
 *
 * 由 src/lib/remark-code-tabs.ts 产出 `<div class="codetabs">` 结构，
 * 经 rehype-raw 解析后，react-markdown 的 `div` 组件在 className 含 "codetabs"
 * 时把内部 children 交给本组件渲染。
 *
 * 传入的 children 是若干 `<div class="codetab-item" data-label="C#" data-lang="csharp">`
 * 元素，每个内部包含一个 `<pre><code class="language-xxx">` 代码块。
 *
 * 渲染逻辑：
 * - 从每个 codetab-item 提取 data-label 作为 tab 标题，内部 pre 作为面板内容
 * - 默认选中第一个（或带 data-default 的）
 * - 所有面板常驻 DOM，Prism 首屏高亮全部代码，切换时复用同一个预览
 */
export function CodeTabs({ children, compact, preview, previewHeight }: CodeTabsProps) {
  const m = maomiStrings[useLocale()];
  const panels: TabPanelData[] = [];
  let defaultIndex = 0;

  Children.forEach(children, (child) => {
    if (!isValidElement(child)) {
      return;
    }
    const props = child.props as ComponentPropsWithoutRef<"div"> & {
      "data-label"?: string;
      "data-default"?: string;
    };
    // 只收集 codetab-item（跳过文本节点等）
    const className = typeof props.className === "string" ? props.className : "";
    if (!className.includes("codetab-item")) {
      return;
    }

    const label = props["data-label"] ?? "code";
    const isDefault = props["data-default"] === "true";

    if (isDefault && panels.length > 0 && defaultIndex === 0) {
      defaultIndex = panels.length;
    }
    panels.push({ label, content: props.children });
  });

  const id = useId();
  const activePanel = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(defaultIndex);
  const [copied, setCopied] = useState<number | null>(null);
  const current = activeIndex < panels.length ? activeIndex : defaultIndex;
  const demo = compact && preview && /^[A-Za-z][A-Za-z0-9]*$/.test(preview) ? preview : null;

  useEffect(() => {
    if (copied === null) return;
    const timeout = setTimeout(() => setCopied(null), 1800);
    return () => clearTimeout(timeout);
  }, [copied]);

  function select(index: number) {
    setActiveIndex(index);
    setCopied(null);
  }

  async function copyCode() {
    const code = activePanel.current?.querySelector("code");
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code.textContent ?? "");
      setCopied(current);
    } catch {
      const range = document.createRange();
      range.selectNodeContents(code);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      setCopied(-1);
    }
  }

  if (panels.length === 0) {
    return <div className="my-4">{children}</div>;
  }

  const source = (
    <>
      <div className={compact ? "nsh-code-header" : undefined}>
        <div
          role="tablist"
          aria-label={compact ? m.source : "Code"}
          className={compact ? "nsh-code-languages" : "flex gap-1 overflow-x-auto border-b border-[var(--border-default)]"}
          onKeyDown={event => {
            let next = current;
            switch (event.key) {
              case "ArrowLeft": next = (current + panels.length - 1) % panels.length; break;
              case "ArrowRight": next = (current + 1) % panels.length; break;
              case "Home": next = 0; break;
              case "End": next = panels.length - 1; break;
              default: return;
            }
            event.preventDefault();
            select(next);
            event.currentTarget.querySelectorAll("button")[next].focus();
          }}
        >
          {panels.map((panel, index) => {
            const isActive = index === current;
            return (
              <button
                key={`${panel.label}-${index}`}
                type="button"
                role="tab"
                id={`${id}-tab-${index}`}
                aria-selected={isActive}
                aria-controls={`${id}-panel-${index}`}
                tabIndex={isActive ? 0 : -1}
                onClick={() => select(index)}
                className={compact ? undefined : `-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? "border-[var(--accent-600)] text-[var(--accent-600)]"
                    : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {panel.label}
              </button>
            );
          })}
        </div>
        {compact && (
          <button
            type="button"
            className="nsh-code-copy"
            onClick={copyCode}
            title={m.copyLanguage(panels[current].label)}
            aria-label={m.copyLanguage(panels[current].label)}
          >
            {copied === current ? <Check size={15} /> : <Copy size={15} />}
            <span role="status">{copied === -1 ? m.manual : copied === current ? m.done : ""}</span>
          </button>
        )}
      </div>

      {/* 带预览的面板共用同一网格单元，保留隐藏面板的尺寸。 */}
      {panels.map((panel, index) => (
        <div
          key={`${panel.label}-${index}`}
          role="tabpanel"
          ref={index === current ? activePanel : null}
          id={`${id}-panel-${index}`}
          aria-labelledby={`${id}-tab-${index}`}
          hidden={!demo && index !== current}
          inert={!!demo && index !== current}
          className={compact ? "nsh-code-panel" : "mt-0"}
        >
          {panel.content}
        </div>
      ))}
    </>
  );

  return (
    <div className={compact ? "nsh-code-tabs" : "my-4"}>
      {demo ? (
        <div className="nsh-code-split">
          <div className="nsh-code-source">{source}</div>
          <CodePreview demo={demo} height={previewHeight} />
        </div>
      ) : source}
    </div>
  );
}

function CodePreview({ demo, height }: { demo: string; height?: string }) {
  const locale = useLocale();
  const m = maomiStrings[locale];
  const frame = useRef<HTMLIFrameElement>(null);
  const url = previewUrl(demo, locale);
  return (
    <section className="nsh-preview-pane" aria-label={m.preview}>
      <div className="nsh-preview-toolbar">
        <Eye size={16} aria-hidden />
        <span>{m.preview}</span>
        <button type="button" aria-label={m.restart} title={m.restart}
          onClick={() => { if (frame.current) frame.current.src = url; }}>
          <RotateCcw size={15} />
        </button>
        <a href={url} target="_blank" rel="noopener noreferrer" aria-label={m.openPreview} title={m.openPreview}>
          <ExternalLink size={15} />
        </a>
      </div>
      <div className="nsh-preview-stage">
        <iframe ref={frame} className="nsh-code-preview" loading="lazy" title={m.example(demo)} src={url}
          style={height && /^[1-9]\d{1,2}$/.test(height) ? { height: Number(height), width: "100%" } : undefined} />
      </div>
    </section>
  );
}
