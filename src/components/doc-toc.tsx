"use client";

import { useEffect, useState } from "react";
import { CopyMarkdownUrlButton } from "./copy-markdown-url-button";
import type { ReactNode } from "react";
import { useUi } from "@/lib/i18n-context";
import styles from "./component-navigation.module.css";

interface TocItem {
  id: string;
  text: string;
  level: 1 | 2 | 3 | 4 | 5 | 6;
}

interface DocTocProps {
  catalog?: boolean;
  containerId: string;
  markdownContent?: string;
  articleStats?: ReactNode;
}

const DEFAULT_HEADER_OFFSET = 65;

function getHeaderOffset(element: Element) {
  const rawValue = window
    .getComputedStyle(element)
    .getPropertyValue("--site-header-height")
    .trim();
  const parsedValue = Number.parseFloat(rawValue);

  return Number.isFinite(parsedValue) ? parsedValue : DEFAULT_HEADER_OFFSET;
}

export function DocToc({ containerId, markdownContent, articleStats, catalog }: DocTocProps) {
  const [items, setItems] = useState<TocItem[]>([]);
  const [activeId, setActiveId] = useState<string>("");
  const ui = useUi();

  useEffect(() => {
    let animationFrameId = 0;
    let observer: IntersectionObserver | null = null;
    let stopTracking: (() => void) | undefined;

    animationFrameId = window.requestAnimationFrame(() => {
      const root = document.getElementById(containerId);
      if (!root) {
        setItems([]);
        return;
      }

      const headings = Array.from(
        root.querySelectorAll<HTMLHeadingElement>(catalog ? "h2, h3, h4" : "h1, h2, h3, h4, h5, h6")
      );
      const tocItems: TocItem[] = headings.map((heading, index) => {
        const text = heading.textContent?.trim() ?? "";
        let id = heading.id?.trim();
        if (!id) {
          id = `heading-${index}`;
          heading.id = id;
        }
        return {
          id,
          text,
          level: Number(heading.tagName.replace("H", "")) as TocItem["level"],
        };
      });

      setItems(tocItems);

      const headerOffset = getHeaderOffset(root);

      if (catalog) {
        const targets = headings.map(heading => heading.closest(".nsh-example") ?? heading);
        const track = () => {
          const hash = window.location.hash.slice(1);
          let active = "";
          let lastTop = -Infinity;
          for (const [index, target] of targets.entries()) {
            const top = target.getBoundingClientRect().top;
            if (top > headerOffset + 32) continue;
            const id = headings[index].id;
            if (top > lastTop || (top === lastTop && encodeURIComponent(id) === hash)) {
              lastTop = top;
              active = id;
            }
          }
          setActiveId(active);
        };
        const locateExample = () => {
          const hash = window.location.hash.slice(1);
          const heading = headings.find(item => encodeURIComponent(item.id) === hash);
          heading?.closest(".nsh-example")?.scrollIntoView({ block: "start", behavior: "instant" });
          track();
        };
        locateExample();
        window.addEventListener("scroll", track, { passive: true });
        window.addEventListener("hashchange", locateExample);
        stopTracking = () => {
          window.removeEventListener("scroll", track);
          window.removeEventListener("hashchange", locateExample);
        };
        return;
      }

      observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              setActiveId(entry.target.id);
            }
          });
        },
        { rootMargin: `-${headerOffset}px 0px -60% 0px` }
      );

      headings.forEach((h) => observer?.observe(h));
    });

    return () => {
      window.cancelAnimationFrame(animationFrameId);
      observer?.disconnect();
      stopTracking?.();
    };
  }, [containerId, catalog]);

  const hasTocItems = items.length > 0;

  if (!hasTocItems && !markdownContent && !articleStats && !catalog) return null;

  return (
    <aside className={catalog ? styles.toc : "hidden xl:block w-[300px] shrink-0"}>
      <div className={catalog ? styles.anchors : "sticky top-[calc(var(--site-header-height)+16px)] max-h-[calc(100dvh-var(--site-header-height)-16px)] overflow-y-auto py-4"}>
        {markdownContent ? (
          <div className="mb-5 px-3">
            <CopyMarkdownUrlButton markdownContent={markdownContent} />
          </div>
        ) : null}

        {articleStats && <div className="mb-5">{articleStats}</div>}

        {hasTocItems ? (
          <>
            {!catalog && <h3 className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wide mb-3 px-3">
              {ui.tocTitle}
            </h3>}
            <ul className={catalog ? undefined : "space-y-1"}>
              {items.map((item) => (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    title={item.text}
                    aria-current={activeId === item.id ? "location" : undefined}
                    onClick={(e) => {
                      e.preventDefault();
                      const el = document.getElementById(item.id);
                      if (el) {
                        if (catalog) {
                          history.replaceState(history.state, "", "#" + encodeURIComponent(item.id));
                          setActiveId(item.id);
                        }
                        const headerOffset = getHeaderOffset(el);
                        const target = el.closest(".nsh-example") ?? el;
                        window.scrollTo({
                          top: window.scrollY + target.getBoundingClientRect().top - headerOffset - 12,
                          behavior: "smooth",
                        });
                      }
                    }}
                    className={`block px-3 py-1 text-sm transition-colors ${
                      activeId === item.id
                        ? "text-[var(--accent-600)] font-medium"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                    style={{ paddingLeft: `${catalog ? 14 + (item.level - 2) * 14 : 12 + (item.level - 1) * 12}px` }}
                  >
                    {item.text}
                  </a>
                </li>
              ))}
            </ul>

            <button
              onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
              className="flex items-center gap-1.5 mt-6 px-3 py-1.5 text-sm text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M5 10l7-7m0 0l7 7m-7-7v18" />
              </svg>
              {ui.backToTop}
            </button>
          </>
        ) : null}
      </div>
    </aside>
  );
}
