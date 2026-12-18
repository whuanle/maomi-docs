"use client";

import Link from "next/link";
import { DocContent } from "./doc-content";
import { DocToc } from "./doc-toc";
import { Sidebar } from "./sidebar";
import type { ReactNode } from "react";
import type { SidebarNode } from "@/lib/docs";
import type { DocLinks } from "@/lib/doc-links";
import { useUi } from "@/lib/i18n-context";

interface DocItem {
  moduleId: string;
  locale: string;
  title: string;
  moduleTitle: string;
  links: DocLinks;
  contentRaw: string;
  frontmatter: {
    title?: string;
    updatedAt?: string;
  };
  directory: string;
}

interface NavigationLink {
  title: string;
  urlPath: string;
}

interface DocLayoutProps {
  currentPath: string;
  sidebarItems: SidebarNode[];
  doc: DocItem;
  prev?: NavigationLink | null;
  next?: NavigationLink | null;
  articleStats: ReactNode;
}

export function DocLayout({ currentPath, sidebarItems, doc, prev, next, articleStats }: DocLayoutProps) {
  const title = doc.title;
  const moduleRootPath = `/${doc.locale}/${doc.moduleId}`;
  const moduleTitle = doc.moduleTitle;
  const updatedAt = doc.frontmatter.updatedAt;
  const articleContainerId = "doc-article-content";
  const ui = useUi();
  return (
    <div className="flex w-full">
      <Sidebar items={sidebarItems} currentPath={currentPath} />

      <main className="flex-1 min-w-0">
        <div className="max-w-[1100px] mx-auto px-6 sm:px-8 lg:px-12 py-8 lg:py-10">
          {/* Breadcrumb */}
          <nav className="flex items-center gap-2 text-sm text-[var(--text-tertiary)] mb-5">
            <Link href={moduleRootPath} className="hover:text-[var(--accent-600)]">
              {moduleTitle}
            </Link>
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5l7 7-7 7" />
            </svg>
            <span className="text-[var(--text-primary)]">{title}</span>
          </nav>

          {updatedAt && <div className="mb-4 text-xs text-[var(--text-muted)]">{ui.updatedOn} {updatedAt}</div>}
          <article id={articleContainerId}>
            <DocContent content={doc.contentRaw} directory={doc.directory} currentPath={currentPath}
              links={doc.links} title={title} />
          </article>

          {/* Prev/Next Navigation */}
          <div className="mt-16 pt-8 border-t border-[var(--border-default)]">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {prev ? (
                <Link
                  href={prev.urlPath}
                  className="group flex flex-col p-4 rounded-lg border border-[var(--border-default)] hover:border-[var(--accent-600)]"
                >
                  <span className="text-xs text-[var(--text-muted)] mb-1 flex items-center gap-1">
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 19l-7-7 7-7" />
                    </svg>
                    {ui.prevDoc}
                  </span>
                  <span className="text-sm font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-600)]">
                    {prev.title}
                  </span>
                </Link>
              ) : (
                <div />
              )}

              {next ? (
                <Link
                  href={next.urlPath}
                  className="group flex flex-col items-end text-right p-4 rounded-lg border border-[var(--border-default)] hover:border-[var(--accent-600)]"
                >
                  <span className="text-xs text-[var(--text-muted)] mb-1 flex items-center gap-1">
                    {ui.nextDoc}
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5l7 7-7 7" />
                    </svg>
                  </span>
                  <span className="text-sm font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-600)]">
                    {next.title}
                  </span>
                </Link>
              ) : (
                <div />
              )}
            </div>
          </div>
        </div>
      </main>

      <DocToc
        containerId={articleContainerId}
        markdownContent={doc.contentRaw}
        articleStats={articleStats}
      />
    </div>
  );
}
