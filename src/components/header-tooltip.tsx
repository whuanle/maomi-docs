"use client";

import { BookOpen } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type PointerEvent } from "react";

interface HeaderHint {
  anchor: HTMLElement;
  title: string;
  description: string;
  nested: boolean;
}

// 统一在导航层渲染，避免下拉菜单的滚动容器裁剪介绍。
export function useHeaderTooltip() {
  const [hint, setHint] = useState<HeaderHint | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const cancelTimer = useCallback(() => {
    window.clearTimeout(timer.current);
  }, []);

  const hide = useCallback(() => {
    cancelTimer();
    setHint(null);
  }, [cancelTimer]);

  function leave() {
    cancelTimer();
    timer.current = window.setTimeout(hide, 120);
  }

  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") hide();
    }
    document.addEventListener("keydown", escape);
    document.addEventListener("pointerdown", hide);
    window.addEventListener("resize", hide);
    window.addEventListener("scroll", hide, true);
    return () => {
      cancelTimer();
      document.removeEventListener("keydown", escape);
      document.removeEventListener("pointerdown", hide);
      window.removeEventListener("resize", hide);
      window.removeEventListener("scroll", hide, true);
    };
  }, [cancelTimer, hide]);

  function describe(title: string, text?: string, nested = false) {
    const description = typeof text === "string" ? text.trim() : "";
    if (!description) return {};

    return {
      "aria-description": description,
      onPointerEnter(event: PointerEvent<HTMLElement>) {
        if (event.pointerType !== "mouse") return;
        const anchor = event.currentTarget;
        hide();
        timer.current = window.setTimeout(() => {
          if (anchor.isConnected && anchor.matches(":hover")) {
            setHint({ anchor, title, description, nested });
          }
        }, 200);
      },
      onPointerLeave: leave,
      onFocus(event: FocusEvent<HTMLElement>) {
        const anchor = event.currentTarget;
        if (anchor.matches(":focus-visible")) {
          cancelTimer();
          setHint({ anchor, title, description, nested });
        }
      },
      onBlur: hide,
      onKeyDown(event: React.KeyboardEvent) {
        if (event.key === "Enter" || event.key === " ") hide();
      },
    };
  }

  return {
    describe,
    tooltip: hint && (
      <HeaderTooltip hint={hint} onEnter={cancelTimer} onLeave={leave} />
    ),
  };
}

function HeaderTooltip({ hint, onEnter, onLeave }: {
  hint: HeaderHint;
  onEnter: () => void;
  onLeave: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const card = ref.current;
    if (!card) return;
    const anchor = hint.anchor.getBoundingClientRect();
    const parent = hint.nested ? hint.anchor.parentElement : hint.anchor.closest("nav");
    const container = parent?.getBoundingClientRect() ?? anchor;
    const { width, height } = card.getBoundingClientRect();
    const { clientWidth, clientHeight } = document.documentElement;
    const margin = 12;
    let left = anchor.left + (anchor.width - width) / 2;
    let top = container.bottom + 8;

    // 子项优先在菜单侧面展示。空间不足时放到菜单下方。
    if (hint.nested) {
      const right = container.right + 8;
      const before = container.left - width - 8;
      if (right + width <= clientWidth - margin || before >= margin) {
        left = right + width <= clientWidth - margin ? right : before;
        top = anchor.top;
      }
    }
    card.style.left = `${Math.max(margin, Math.min(left, clientWidth - width - margin))}px`;
    card.style.top = `${Math.max(margin, Math.min(top, clientHeight - height - margin))}px`;
  }, [hint]);

  return (
    <div
      ref={ref}
      role="tooltip"
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
      className="fixed z-20 w-max max-w-[min(20rem,calc(100vw-1.5rem))] rounded-xl border border-[var(--border-default)] bg-[var(--bg-primary)] px-4 py-3 text-left text-sm shadow-lg"
    >
      <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
        <BookOpen aria-hidden className="size-4 shrink-0 text-[var(--accent-700)]" />
        {hint.title}
      </div>
      <p className="mt-1.5 leading-relaxed text-[var(--text-secondary)] [overflow-wrap:anywhere]">
        {hint.description}
      </p>
    </div>
  );
}
