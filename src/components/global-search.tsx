"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { MAX_QUERY_LENGTH, type SearchPage, type SearchResultItem } from "@/contracts/docs";
import { searchTerms } from "@/lib/search-terms";
import { useUi } from "@/lib/i18n-context";

export function GlobalSearch({ locale, label }: { locale: string; label?: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ui = useUi();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setIsOpen(true);
      }
      if (e.key === "Escape") {
        setIsOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <div data-header-tool="search" className="relative shrink-0">
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="flex h-9 w-9 sm:w-auto sm:min-w-[112px] items-center justify-center sm:justify-between gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-secondary)] sm:px-3 text-sm text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-secondary)]"
        aria-label={ui.openSearch}
        title={ui.openSearch}
      >
        <span className="inline-flex items-center gap-2">
          <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <span className="hidden sm:inline">{label ?? ui.search}</span>
        </span>
        <kbd className="hidden lg:inline-flex items-center gap-0.5 px-1.5 py-0.5 text-xs bg-[var(--bg-tertiary)] border border-[var(--border-default)] rounded text-[var(--text-muted)]">
          ⌘K
        </kbd>
      </button>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh] px-4 whitespace-normal">
          <div className="absolute inset-0 bg-black/30" onClick={() => setIsOpen(false)} />
          <div className="relative w-full max-w-xl bg-[var(--bg-primary)] rounded-lg shadow-xl border border-[var(--border-default)] overflow-hidden">
            <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--border-default)]">
              <svg className="w-5 h-5 text-[var(--text-muted)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={ui.searchPlaceholder}
                maxLength={MAX_QUERY_LENGTH}
                className="min-w-0 flex-1 bg-transparent text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none"
                autoFocus
              />
              <button
                onClick={() => setIsOpen(false)}
                className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                ESC
              </button>
            </div>

            {query.trim() && (
              <SearchResults
                key={locale + "/" + query.trim()}
                query={query.trim()}
                locale={locale}
                ui={ui}
                onSelect={() => setIsOpen(false)}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function SearchResults({ query, locale, ui, onSelect }: {
  query: string;
  locale: string;
  ui: ReturnType<typeof useUi>;
  onSelect: () => void;
}) {
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: query, locale, offset: String(offset) });
        const response = await fetch(`/api/search?${params}`, { signal });
        if (!response.ok) {
          if (!signal.aborted) {
            setError(response.status === 429 ? ui.searchRateLimited : ui.searchUnavailable);
          }
          return;
        }
        const data: SearchPage = await response.json();
        if (signal.aborted) return;
        setResults((previous) => [...previous, ...data.results]);
        setTotal(data.total);
      } catch {
        if (!signal.aborted) setError(ui.searchFailed);
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }, offset ? 0 : 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, locale, offset, attempt, ui.searchFailed, ui.searchRateLimited, ui.searchUnavailable]);

  const pattern = searchTerms(query)
    .sort((a, b) => b.length - a.length)
    .map((term) => term.replace(/[.*+?^$()|[\]\\]/g, "\\$&"))
    .join("|");
  const highlight = new RegExp("(" + pattern + ")", "gi");

  return (
    <div className="max-h-[60vh] overflow-y-auto" aria-live="polite">
      {results.length > 0 && (
        <>
          <p className="px-4 pt-3 text-xs text-[var(--text-muted)]">{ui.resultCount(total)}</p>
          <ul className="py-2">
            {results.map((result) => (
              <li key={result.path}>
                <Link
                  href={result.path}
                  onClick={onSelect}
                  prefetch={false}
                  className="block px-4 py-3 hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-medium break-words min-w-0 text-[var(--text-primary)]">{result.title}</span>
                    <span className="shrink-0 text-xs text-[var(--text-muted)]">{result.module}</span>
                  </div>
                  <p className="mt-1 text-sm text-[var(--text-secondary)] [overflow-wrap:anywhere]">
                    {result.snippet.split(highlight).map((part, i) => i % 2 === 0 ? part : (
                      <mark key={i} className="bg-[var(--accent-100)] text-[var(--accent-700)]">{part}</mark>
                    ))}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      {loading || error || !results.length ? (
        <div className="p-6 text-center text-sm text-[var(--text-muted)]">
          {loading ? ui.searching : error || ui.noResults}
          {error && (
            <button
              type="button"
              className="ml-2 text-[var(--accent-700)]"
              onClick={() => {
                setError("");
                setLoading(true);
                setAttempt((n) => n + 1);
              }}
            >
              {ui.retry}
            </button>
          )}
        </div>
      ) : results.length < total && (
        <button
          type="button"
          className="w-full py-3 text-sm text-[var(--accent-700)] hover:bg-[var(--bg-hover)]"
          onClick={() => {
            setLoading(true);
            setOffset(results.length);
          }}
        >
          {ui.loadMore(results.length, total)}
        </button>
      )}
    </div>
  );
}
