"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, Check, SquareCode } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { HeaderDropdownItem, HeaderItem } from "@/lib/header-navigation";
import type { SiteLink } from "@/lib/site-config";
import { isLocale } from "@/lib/i18n";
import { useUi } from "@/lib/i18n-context";
import { SiteLinkItem } from "./site-link-item";
import { ThemeToggle } from "./theme-toggle";
import { ThemeSettings } from "./theme-settings";
import { GlobalSearch } from "./global-search";
import { useHeaderTooltip } from "./header-tooltip";

interface SiteHeaderProps {
  locale: string;
  navigation: HeaderItem[];
  siteTitle: string;
  headerLinks: SiteLink[];
}

export function SiteHeader({
  locale,
  navigation,
  siteTitle,
  headerLinks,
}: SiteHeaderProps) {
  const pathname = usePathname() ?? `/${locale}`;
  const headerRef = useRef<HTMLElement | null>(null);
  const { describe, tooltip } = useHeaderTooltip();
  const ui = useUi();

  const homeHref = `/${locale}`;

  const activeId = pathname.split("/")[2];

  // 语言切换：保留当前路径，仅替换首段语言。目标语言未翻译的页面由 404 页兜底。
  const otherLocale = locale === "zh" ? "en" : "zh";
  const switchHref = isLocale(locale) && isLocale(otherLocale)
    ? pathname.replace(/^\/[^/]+/, `/${otherLocale}`)
    : `/${otherLocale}`;

  useEffect(() => {
    const headerElement = headerRef.current;
    if (!headerElement) {
      return;
    }

    const rootStyle = document.documentElement.style;
    const updateHeaderHeight = () => {
      rootStyle.setProperty("--site-header-height", `${headerElement.offsetHeight}px`);
    };

    updateHeaderHeight();

    const resizeObserver = new ResizeObserver(() => {
      updateHeaderHeight();
    });

    resizeObserver.observe(headerElement);
    window.addEventListener("resize", updateHeaderHeight);

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener("resize", updateHeaderHeight);
    };
  }, []);

  return (
    <>
      <header
        ref={headerRef}
        className="fixed top-0 left-0 right-0 z-50 border-b border-[var(--border-default)] bg-[var(--bg-primary)]"
      >
        <div className="w-full px-3 sm:px-4 lg:px-8">
          <div className="grid min-h-14 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 py-2 lg:min-h-[65px] lg:gap-x-4 lg:py-3">
            <Link
              href={homeHref}
              className="inline-flex min-w-0 items-center gap-2.5 whitespace-nowrap hover:opacity-80 transition-opacity"
              title={ui.backToHome}
            >
              <Image
                src="/logo.png"
                alt={`${siteTitle} logo`}
                width={36}
                height={36}
                priority
                className="size-8 rounded-lg object-contain lg:size-9"
              />
              <span className="hidden truncate font-semibold text-[var(--text-primary)] max-[370px]:hidden! sm:block">
                {siteTitle}
              </span>
            </Link>

            <MobileModules key={pathname} navigation={navigation} activeId={activeId} locale={locale} />
            <nav aria-label={ui.modules} className="hidden min-w-0 flex-wrap items-center justify-center gap-x-1 gap-y-2 px-2 lg:flex">
              {navigation.map((item) => {
                if ("children" in item) {
                  return (
                    <HeaderDropdown
                      key={`${pathname}:${item.children[0].id}`}
                      group={item}
                      describe={describe}
                      locale={locale}
                      activeId={activeId}
                    />
                  );
                }
                const isActive = activeId === item.id;
                return (
                  <Link
                    key={item.id}
                    href={`/${locale}/${item.id}`}
                    className={navItemClass(isActive)}
                    {...describe(item.title, item.description)}
                    aria-current={isActive ? "page" : undefined}
                  >
                    {item.title}
                  </Link>
                );
              })}
            </nav>

            <div className="flex items-center justify-end gap-1 whitespace-nowrap max-[360px]:gap-0">
              {headerLinks.length > 0 && (
                <div className="mr-1 hidden items-center gap-1 xl:flex">
                  {headerLinks.map((link) => (
                    <SiteLinkItem
                      key={`${link.label}-${link.href}`}
                      link={link}
                      className="inline-flex h-9 items-center rounded-md px-3 text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
                    />
                  ))}
                </div>
              )}
              <Link
                href={`/${locale}/api`}
                data-header-tool="api"
                aria-label={ui.apiLabel}
                aria-current={activeId === "api" ? "page" : undefined}
                className={navItemClass(activeId === "api")}
                {...describe(ui.apiLabel, ui.apiDesc)}
              >
                <SquareCode aria-hidden className="size-4" />
                <span className="hidden min-[420px]:inline">API</span>
              </Link>
              <GlobalSearch locale={locale} />
              <Link
                href={switchHref}
                aria-label={ui.switchLocaleTitle}
                title={ui.switchLocaleTitle}
                className={navItemClass(false)}
              >
                <span className="min-[420px]:hidden">{otherLocale === "en" ? "EN" : "中"}</span>
                <span className="hidden min-[420px]:inline">{ui.switchLocale}</span>
              </Link>
              <ThemeToggle />
              <ThemeSettings />
            </div>
            {tooltip}
          </div>
        </div>
      </header>

      <div className="h-[var(--site-header-height)]" />
    </>
  );
}

function MobileModules({ navigation, activeId, locale }: Pick<SiteHeaderProps, "navigation" | "locale"> & { activeId?: string }) {
  const ui = useUi();
  const id = useId();
  return (
    <nav aria-label={ui.modules} className="lg:hidden">
      <button type="button" popoverTarget={id} className="flex h-10 items-center gap-1 px-1 text-sm font-medium">
        {ui.modules} <ChevronDown aria-hidden size={16} />
      </button>
      <div id={id} popover="auto"
        className="fixed inset-x-0 top-[var(--site-header-height)] bottom-auto m-0 max-h-[calc(100dvh-var(--site-header-height)-1rem)] w-full overflow-y-auto overscroll-contain border-b bg-[var(--bg-primary)] p-3 shadow-lg lg:hidden"
        onClick={event => {
          if ((event.target as Element).closest("a")) event.currentTarget.hidePopover();
        }}>
        {navigation.map(item => {
          const pages = "children" in item ? item.children : [item];
          return (
            <div key={pages[0].id} className="border-b last:border-0">
              {"children" in item && <div className="px-3 pt-3 text-xs text-[var(--text-secondary)]">{item.label}</div>}
              {pages.map(page => (
                <Link key={page.id} href={`/${locale}/${page.id}`}
                  aria-current={activeId === page.id ? "page" : undefined}
                  className="flex min-h-11 items-center justify-between rounded-md px-3 text-sm aria-[current=page]:bg-[var(--accent-50)] aria-[current=page]:text-[var(--accent-700)]">
                  {page.title}
                  {activeId === page.id && <Check aria-hidden size={16} />}
                </Link>
              ))}
            </div>
          );
        })}
      </div>
    </nav>
  );
}

function navItemClass(active: boolean) {
  return `inline-flex h-9 shrink-0 items-center gap-1 rounded-md px-2 text-sm whitespace-nowrap transition-colors ${
    active
      ? "bg-[var(--accent-50)] text-[var(--accent-700)] font-semibold"
      : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent-700)]"
  }`;
}

function HeaderDropdown({ group, locale, activeId, describe }: {
  group: HeaderDropdownItem;
  locale: string;
  activeId?: string;
  describe: ReturnType<typeof useHeaderTooltip>["describe"];
}) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const active = group.children.some((item) => item.id === activeId);

  useLayoutEffect(() => {
    if (!open) return;
    function positionPanel() {
      if (!trigger.current || !panel.current) return;
      const { left, width } = trigger.current.getBoundingClientRect();
      const panelWidth = panel.current.offsetWidth;
      const centered = left + (width - panelWidth) / 2;
      const rightLimit = document.documentElement.clientWidth - panelWidth - 12;
      panel.current.style.left = `${Math.max(12, Math.min(centered, rightLimit)) - left}px`;
    }
    function dismiss(event: Event) {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    }
    positionPanel();
    window.addEventListener("resize", positionPanel);
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      window.removeEventListener("resize", positionPanel);
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [open]);

  return (
    <div
      ref={container}
      className="relative"
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <button
        ref={trigger}
        type="button"
        className={navItemClass(active || open)}
        aria-expanded={open}
        aria-controls={panelId}
        {...describe(group.label, open ? undefined : group.description)}
        onClick={() => setOpen(!open)}
      >
        {group.label}
        <ChevronDown aria-hidden className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      <div
        ref={panel}
        id={panelId}
        hidden={!open}
        className="absolute top-full z-10 mt-2 max-h-[50dvh] w-max min-w-48 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-[var(--border-default)] bg-[var(--bg-primary)] p-1.5 shadow-lg"
      >
        {group.children.map((item) => (
          <Link
            key={item.id}
            href={`/${locale}/${item.id}`}
            aria-current={activeId === item.id ? "page" : undefined}
            className={`${navItemClass(activeId === item.id)} w-full justify-between`}
            {...describe(item.title, item.description, true)}
            onClick={() => setOpen(false)}
          >
            <span className="truncate">{item.title}</span>
            {activeId === item.id && <Check aria-hidden className="size-4" />}
          </Link>
        ))}
      </div>
    </div>
  );
}
