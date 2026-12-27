"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { SidebarNode } from "@/lib/docs";
import { ChevronRight, Menu, Search, X } from "lucide-react";
import styles from "./component-navigation.module.css";
import { useUi } from "@/lib/i18n-context";

interface SidebarProps {
  items: SidebarNode[];
  currentPath: string;
}

type ExpandedState = Record<string, boolean>;

const sidebarIndentClasses = [
  "pl-3",
  "pl-7",
  "pl-11",
  "pl-[60px]",
  "pl-[76px]",
  "pl-[92px]",
  "pl-[108px]",
  "pl-[124px]",
] as const;

function getSidebarIndentClass(level: number) {
  return sidebarIndentClasses[Math.min(level, sidebarIndentClasses.length - 1)];
}

function hasActivePath(node: SidebarNode, currentPath: string): boolean {
  if (node.urlPath === currentPath) {
    return true;
  }

  return node.children?.some((child) => hasActivePath(child, currentPath)) ?? false;
}

function buildSidebarItemKey(item: SidebarNode, parentKey: string) {
  return `${parentKey}/${item.name}`;
}

function collectExpandedState(
  nodes: SidebarNode[],
  currentPath: string,
  parentKey: string,
  level: number,
  strategy: "default" | "active"
): ExpandedState {
  const expandedState: ExpandedState = {};

  for (const node of nodes) {
    if (node.type !== "group" || !node.children) {
      continue;
    }

    const nodeKey = buildSidebarItemKey(node, parentKey);
    const hasActiveChild = node.children.some((child) => hasActivePath(child, currentPath));

    if (strategy === "default") {
      expandedState[nodeKey] = level < 1 || hasActiveChild;
    } else if (hasActiveChild) {
      expandedState[nodeKey] = true;
    }

    Object.assign(
      expandedState,
      collectExpandedState(node.children, currentPath, nodeKey, level + 1, strategy)
    );
  }

  return expandedState;
}

function SidebarItem({ 
  catalog,
  item, 
  currentPath, 
  level = 0,
  parentKey,
  expandedState,
  onToggle,
}: { 
  catalog: boolean;
  item: SidebarNode;
  currentPath: string; 
  level?: number;
  parentKey: string;
  expandedState: ExpandedState;
  onToggle: (itemKey: string) => void;
}) {
  const isActive = item.urlPath === currentPath;
  const itemKey = buildSidebarItemKey(item, parentKey);
  const hasActiveChild = item.children?.some((child) => hasActivePath(child, currentPath));
  const isExpanded = catalog || (expandedState[itemKey] ?? hasActiveChild ?? level < 1);
  const indentClass = getSidebarIndentClass(level);

  if (item.type === "group" && item.children) {
    return (
      <li className="mt-1">
        {catalog ? (
          <div className={styles.group}>
            {item.displayName}
          </div>
        ) : <button
          onClick={() => onToggle(itemKey)}
          className={`w-full flex items-center justify-between ${indentClass} pr-3 py-1.5 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded-md transition-colors`}
        >
          <span>{item.displayName}</span>
          <ChevronRight 
            className={`w-4 h-4 text-[var(--text-muted)] transition-transform ${isExpanded ? "rotate-90" : ""}`} 
          />
        </button>}
        {isExpanded && (
          <ul className="mt-0.5">
            {item.children.map((child, idx) => (
              <SidebarItem 
                key={idx} 
                item={child} 
                currentPath={currentPath} 
                level={catalog ? level : level + 1}
                catalog={catalog}
                parentKey={itemKey}
                expandedState={expandedState}
                onToggle={onToggle}
              />
            ))}
          </ul>
        )}
      </li>
    );
  }

  if (item.type === "doc" && item.urlPath) {
    const [name, label] = item.displayName.split(" ");
    const activeStyle = isActive ? "bg-[var(--accent-50)]" : "hover:bg-[var(--bg-hover)]";
    return (
      <li className="mt-0.5">
        <Link
          href={item.urlPath}
          prefetch={catalog ? false : undefined}
          className={`block ${indentClass} pr-3 py-1.5 text-sm transition-colors ${catalog ? "rounded-md " + activeStyle : ""} ${
            isActive
              ? "text-[var(--accent-700)] font-medium"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
          aria-current={isActive ? "page" : undefined}
        >
          {catalog && level > 0 && label ? <><span className={isActive ? "" : "text-[var(--text-primary)]"}>{name}</span>
            <span className="ml-2 text-xs">{label}</span></> : item.displayName}
        </Link>
      </li>
    );
  }

  return null;
}

function filterNodes(nodes: SidebarNode[], keyword: string, catalog: boolean): SidebarNode[] {
  const normalizedKeyword = keyword.trim().toLowerCase();
  if (!normalizedKeyword) return nodes;

  const matches = (node: SidebarNode) => node.displayName.toLowerCase().includes(normalizedKeyword);
  if (!catalog) return nodes.filter(node => matches(node) || node.children?.some(matches));

  return nodes.flatMap((node) => {
    if (matches(node)) return [node];
    const children = node.children?.filter(matches);
    return children?.length ? [{ ...node, children }] : [];
  });
}

export function Sidebar({ items, currentPath }: SidebarProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [expandedState, setExpandedState] = useState<ExpandedState>({});
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const ui = useUi();

  const pathSegments = currentPath.split("/").filter(Boolean);
  const moduleRootPath = pathSegments.length >= 2 ? `/${pathSegments[0]}/${pathSegments[1]}` : undefined;
  const catalog = pathSegments[1] === "nsh__maomiui";
  const filteredItems = useMemo(() => filterNodes(
    catalog ? items.filter(item => item.urlPath !== moduleRootPath) : items, query, catalog
  ), [items, query, catalog, moduleRootPath]);
  const scrollStorageKey = `sidebar-scroll:${moduleRootPath ?? "default"}`;
  const expandedStorageKey = `sidebar-expanded:${moduleRootPath ?? "default"}`;
  const defaultExpandedState = useMemo(
    () => collectExpandedState(items, currentPath, "root", 0, "default"),
    [items, currentPath]
  );
  const activeExpandedState = useMemo(
    () => collectExpandedState(items, currentPath, "root", 0, "active"),
    [items, currentPath]
  );

  useEffect(() => {
    let savedExpandedState: ExpandedState = {};
    let animationFrameId = 0;

    try {
      const rawSavedExpandedState = window.sessionStorage.getItem(expandedStorageKey);
      if (rawSavedExpandedState) {
        savedExpandedState = JSON.parse(rawSavedExpandedState) as ExpandedState;
      }
    } catch {
      savedExpandedState = {};
    }

    animationFrameId = window.requestAnimationFrame(() => {
      setExpandedState({
        ...defaultExpandedState,
        ...savedExpandedState,
        ...activeExpandedState,
      });
    });

    return () => {
      window.cancelAnimationFrame(animationFrameId);
    };
  }, [expandedStorageKey, defaultExpandedState, activeExpandedState]);

  const handleToggleGroup = (itemKey: string) => {
    setExpandedState((previousState) => {
      const nextState = {
        ...previousState,
        [itemKey]: !(previousState[itemKey] ?? false),
      };

      window.sessionStorage.setItem(expandedStorageKey, JSON.stringify(nextState));
      return nextState;
    });
  };

  useEffect(() => {
    const scrollContainer = scrollContainerRef.current;
    if (!scrollContainer) {
      return;
    }

    const restoreScrollTop = () => {
      if (catalog) {
        const active = scrollContainer.querySelector<HTMLElement>('[aria-current="page"]');
        if (active) {
          const bounds = scrollContainer.getBoundingClientRect();
          const visibleHeight = Math.min(bounds.bottom, window.innerHeight) - bounds.top;
          const top = active.getBoundingClientRect().top - bounds.top;
          if (visibleHeight > 0 && (top < 54 || top > visibleHeight - 64)) {
            scrollContainer.scrollTop += top - visibleHeight / 3;
          }
        }
        return;
      }
      const savedScrollTop = window.sessionStorage.getItem(scrollStorageKey);
      if (!savedScrollTop) {
        return;
      }

      const parsedScrollTop = Number(savedScrollTop);
      if (!Number.isFinite(parsedScrollTop)) {
        return;
      }

      scrollContainer.scrollTop = parsedScrollTop;
    };

    restoreScrollTop();
    const animationFrameId = window.requestAnimationFrame(restoreScrollTop);

    const handleScroll = () => {
      window.sessionStorage.setItem(scrollStorageKey, String(scrollContainer.scrollTop));
    };

    scrollContainer.addEventListener("scroll", handleScroll, { passive: true });

    return () => {
      window.cancelAnimationFrame(animationFrameId);
      window.sessionStorage.setItem(scrollStorageKey, String(scrollContainer.scrollTop));
      scrollContainer.removeEventListener("scroll", handleScroll);
    };
  }, [scrollStorageKey, catalog, currentPath, open]);

  return (
    <aside className={catalog ? styles.sidebar : "hidden lg:block shrink-0 border-r border-[var(--border-default)] w-[300px] bg-[var(--bg-secondary)]"}
      onKeyDown={event => { if (catalog && event.key === "Escape") setOpen(false); }}>
      {catalog && (
        <button className={styles.toggle} type="button" aria-expanded={open}
          aria-controls="component-nav" onClick={() => setOpen(!open)}>
          {open ? <X size={16} /> : <Menu size={16} />} 组件目录
        </button>
      )}
      <div
        ref={scrollContainerRef}
        id={catalog ? "component-nav" : undefined}
        data-open={catalog ? open : undefined}
        className={catalog ? styles.scroll : "sticky top-[var(--site-header-height)] h-[calc(100vh-var(--site-header-height))] overflow-y-auto py-6"}
      >
        <div className={catalog ? "px-2" : "px-5"}>
          {moduleRootPath && !catalog && (
            <Link
              href={moduleRootPath}
              className="flex items-center gap-2 px-3 py-2 mb-4 text-sm text-[var(--accent-600)] hover:bg-[var(--bg-hover)] rounded-md transition-colors"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
              </svg>
              {ui.backToModuleHome}
            </Link>
          )}

          <div className={catalog ? styles.filter : "relative mb-4"}>
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)]" />
            <input
              type="text"
              aria-label={catalog ? "筛选目录" : ui.searchPlaceholder}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (catalog && scrollContainerRef.current) scrollContainerRef.current.scrollTop = 0;
              }}
              placeholder={catalog ? "筛选目录" : ui.searchPlaceholder}
              className="w-full pl-9 pr-3 py-2.5 text-sm bg-[var(--bg-tertiary)] border border-[var(--border-default)] rounded-lg text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-600)] focus:ring-1 focus:ring-[var(--accent-600)] transition-all"
            />
          </div>

          <nav onClick={event => {
            if (catalog && (event.target as Element).closest("a")) setOpen(false);
          }}>
            {catalog && !filteredItems.length && <p className="px-4 py-3 text-sm">没有匹配的文档</p>}
            <ul className="space-y-0.5">
              {filteredItems.map((item, idx) => (
                <SidebarItem 
                  key={idx} 
                  item={item} 
                  currentPath={currentPath} 
                  parentKey="root"
                  catalog={catalog}
                  expandedState={expandedState}
                  onToggle={handleToggleGroup}
                />
              ))}
            </ul>
          </nav>
        </div>
      </div>
    </aside>
  );
}
