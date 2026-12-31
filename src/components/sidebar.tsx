"use client";
import { maomiStrings } from "@/lib/maomi-ui";

import Link from "next/link";
import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { SidebarNode } from "@/lib/docs";
import { ChevronRight, ListTree, Search, X } from "lucide-react";
import styles from "./component-navigation.module.css";
import { useUi } from "@/lib/i18n-context";

interface SidebarProps {
  items: SidebarNode[];
  currentPath: string;
  moduleTitle: string;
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
          aria-expanded={isExpanded}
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

function subscribe() {
  return () => {};
}

function readSessionValue(key: string) {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function saveSessionValue(key: string, value: string) {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // Navigation still works when browser storage is disabled.
  }
}

export function Sidebar({ items, currentPath, moduleTitle }: SidebarProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [toggles, setToggles] = useState<ExpandedState>({});
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const drawerRef = useRef<HTMLDialogElement>(null);
  const ui = useUi();

  const pathSegments = currentPath.split("/").filter(Boolean);
  const moduleRootPath = pathSegments.length >= 2 ? `/${pathSegments[0]}/${pathSegments[1]}` : undefined;
  const m = maomiStrings[pathSegments[0] === "en" ? "en" : "zh"];
  const catalog = pathSegments[1] === "nsh__maomiui";
  const filteredItems = useMemo(() => filterNodes(items, query, catalog), [items, query, catalog]);
  const scrollStorageKey = `sidebar-scroll:${moduleRootPath ?? "default"}`;
  const expandedStorageKey = `sidebar-expanded:${moduleRootPath ?? "default"}`;
  const expandedState = useMemo(() => {
    if (catalog) return {};
    const defaults = collectExpandedState(items, currentPath, "root", 0, "default");
    if (!mounted) return defaults;

    let saved: ExpandedState = {};
    try {
      saved = JSON.parse(readSessionValue(expandedStorageKey) ?? "{}");
    } catch {
      // Ignore invalid data from a previous visit.
    }
    const active = collectExpandedState(items, currentPath, "root", 0, "active");
    return { ...defaults, ...saved, ...active, ...toggles };
  }, [catalog, items, currentPath, mounted, expandedStorageKey, toggles]);

  useLayoutEffect(() => {
    if (mounted && !catalog) {
      saveSessionValue(expandedStorageKey, JSON.stringify(expandedState));
    }
  }, [mounted, catalog, expandedStorageKey, expandedState]);

  const handleToggleGroup = (itemKey: string) => {
    setToggles({ ...toggles, [itemKey]: !expandedState[itemKey] });
  };

  useLayoutEffect(() => {
    const drawer = drawerRef.current;
    if (!drawer || !open) return;
    drawer.showModal();
    const desktop = window.matchMedia("(min-width: 64rem)");
    const close = () => drawer.close();
    desktop.addEventListener("change", close);
    return () => desktop.removeEventListener("change", close);
  }, [open]);

  // Restore after rendering the expanded tree, before the new article is painted.
  useLayoutEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || !mounted) return;

    if (!catalog && !open) {
      const saved = readSessionValue(scrollStorageKey);
      if (saved !== null && Number.isFinite(Number(saved))) {
        container.scrollTop = Number(saved);
      }
      return;
    }

    const revealActive = () => {
      const active = container.querySelector<HTMLElement>('[aria-current="page"]');
      if (!active) return;
      const bounds = container.getBoundingClientRect();
      const visibleHeight = Math.min(bounds.bottom, window.innerHeight) - bounds.top;
      const top = active.getBoundingClientRect().top - bounds.top;
      if (visibleHeight > 0 && (top < 54 || top > visibleHeight - 64)) {
        container.scrollTop += top - visibleHeight / 3;
      }
    };

    revealActive();
    const animationFrameId = window.requestAnimationFrame(revealActive);
    return () => window.cancelAnimationFrame(animationFrameId);
  }, [scrollStorageKey, catalog, currentPath, open, mounted]);

  const saveScrollTop = () => {
    const container = scrollContainerRef.current;
    if (!catalog && container?.clientHeight) {
      saveSessionValue(scrollStorageKey, String(container.scrollTop));
    }
  };

  const navigation = (
    <div
      ref={scrollContainerRef}
      onScroll={saveScrollTop}
      onClickCapture={saveScrollTop}
      onClick={event => {
        if ((event.target as Element).closest("a")) drawerRef.current?.close();
      }}
      className={open ? styles.drawerScroll : catalog ? styles.scroll : styles.docScroll}
    >
      <div className={catalog ? "px-2" : "px-3 lg:px-5"}>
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

        <div className={catalog ? styles.filter : "relative mb-4 max-lg:sticky max-lg:top-0 max-lg:bg-[var(--bg-primary)] max-lg:py-1"}>
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)]" />
          <input
            type="text"
            aria-label={catalog ? m.filter : ui.searchPlaceholder}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if ((catalog || open) && scrollContainerRef.current) scrollContainerRef.current.scrollTop = 0;
            }}
            placeholder={catalog ? m.filter : ui.searchPlaceholder}
            className="w-full pl-9 pr-3 py-2.5 text-sm bg-[var(--bg-tertiary)] border border-[var(--border-default)] rounded-lg text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-600)] focus:ring-1 focus:ring-[var(--accent-600)] transition-all"
          />
        </div>

        <nav aria-label={m.contents}>
          {!filteredItems.length && <p className="px-4 py-3 text-sm">{m.noPages}</p>}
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
  );

  return (
    <aside className={catalog ? styles.sidebar : styles.docSidebar}>
      <div className={styles.toolbar}>
        <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
          <ListTree aria-hidden size={18} /> {m.contents}
        </button>
        {moduleRootPath && <Link href={moduleRootPath} className="truncate">{moduleTitle}</Link>}
      </div>
      {open ? (
        <dialog ref={drawerRef} className={styles.drawer} aria-label={m.contents}
          onClose={() => setOpen(false)}
          onClick={event => {
            if (event.target === event.currentTarget) event.currentTarget.close();
          }}>
          <div className="flex shrink-0 items-center justify-between border-b pl-5 pr-2 py-1 font-medium">
            {m.contents}
            <button type="button" aria-label={ui.closeMenu} className="grid size-11 place-items-center"
              onClick={() => drawerRef.current?.close()}>
              <X aria-hidden size={20} />
            </button>
          </div>
          {navigation}
        </dialog>
      ) : navigation}
    </aside>
  );
}
