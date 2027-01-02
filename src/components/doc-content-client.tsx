"use client";

import { useEffect, useRef, type ReactNode } from "react";

export function DocContentClient({ children }: { children: ReactNode }) {
  const articleRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = articleRef.current;
    if (!root?.querySelector("code[class*='language-']")) return;
    let cancelled = false;
    void import("./highlight-code").then(({ highlightCode }) => {
      if (!cancelled) highlightCode(root);
    }).catch((error) => console.warn("代码高亮加载失败", error));
    return () => { cancelled = true; };
  }, [children]);

  return <div ref={articleRef} className="docs-prose">{children}</div>;
}
